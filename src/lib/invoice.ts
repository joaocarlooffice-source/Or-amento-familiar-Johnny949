// ── Fatura do cartão (fase 3) ────────────────────────────────────────────
// Helpers puros (sem React): meses dos chips, total da fatura por mês e
// cartão, parcelas restantes de um grupo e rótulos legíveis dos endpoints
// de transferência. Testados de forma isolada em /tmp (fase 3).

import { MONTHS_SHORT } from '../types';
import type { AppState, Transaction, TransferEndpoint } from '../types';

export interface MonthChip {
  year: number;
  month: number; // 1..12
  /** Rótulo curto: "Dez" no mês inicial; "Jan 27" quando muda o ano. */
  label: string;
}

/**
 * Próximos `count` meses a partir de (year, month), inclusive.
 * O ano (2 dígitos) só aparece quando difere do ano do mês inicial:
 * a partir de dez/2026 → Dez, Jan 27, Fev 27, Mar 27, Abr 27, Mai 27.
 */
export function nextMonths(year: number, month: number, count = 6): MonthChip[] {
  const chips: MonthChip[] = [];
  for (let i = 0; i < count; i++) {
    const total = (month - 1) + i;
    const y = year + Math.floor(total / 12);
    const m = (total % 12) + 1;
    const label =
      y === year
        ? MONTHS_SHORT[m - 1]
        : `${MONTHS_SHORT[m - 1]} ${String(y).slice(-2)}`;
    chips.push({ year: y, month: m, label });
  }
  return chips;
}

/** Primeiro dia do mês exibido, em ISO (YYYY-MM-01). */
export function monthStartISO(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, '0')}-01`;
}

/**
 * Mês de VENCIMENTO da fatura a que uma despesa no cartão pertence.
 * Regra: compra até o dia de fechamento cai na fatura que vence no
 * mesmo mês; depois do fechamento, cai na fatura do mês seguinte.
 * (A fatura exibida em Cartões/Dashboard usa o mês de competência da
 * despesa; aqui o critério é o vencimento, usado pelo agrupamento
 * por fatura nas Despesas.)
 */
export function invoiceDueMonth(
  tx: { date: string },
  card: { closingDay: number; dueDay: number },
): { year: number; month: number; dueDay: number } {
  const [y, m, d] = tx.date.split('-').map(Number);
  if (d <= card.closingDay) return { year: y, month: m, dueDay: card.dueDay };
  if (m === 12) return { year: y + 1, month: 1, dueDay: card.dueDay };
  return { year: y, month: m + 1, dueDay: card.dueDay };
}

/**
 * Total da fatura de um mês: soma só despesas com cartão naquele mês,
 * ignorando lançamentos marcados como ignorados. Sem `cardId`, soma
 * todos os cartões. Transferências nunca são despesa e ficam de fora.
 */
export function invoiceTotal(
  state: AppState,
  year: number,
  month: number,
  cardId?: string | null,
): number {
  return state.transactions
    .filter((t) => {
      if (t.type !== 'despesa' || t.ignored || !t.cardId) return false;
      if (cardId && t.cardId !== cardId) return false;
      const [y, m] = t.date.split('-').map(Number);
      return y === year && m === month;
    })
    .reduce((s, t) => s + t.amount, 0);
}

/**
 * Parcelas restantes de UM grupo de compra: mesmo groupId, status
 * diferente de pago e data maior ou igual ao início do mês exibido.
 * As já pagas ficam intactas; outros grupos não são tocados.
 */
export function remainingOfGroup(
  txs: Transaction[],
  groupId: string,
  monthStart: string,
): Transaction[] {
  return txs.filter(
    (t) =>
      t.recurring?.groupId === groupId &&
      t.status !== 'pago' &&
      t.date >= monthStart,
  );
}

/**
 * Alvos da antecipação de um cartão no mês exibido: grupos de compra
 * que têm ao menos uma parcela na fatura do mês; de cada grupo, as
 * parcelas restantes (não pagas, com data >= início do mês).
 */
export function anticipationTargets(
  state: AppState,
  cardId: string,
  year: number,
  month: number,
): Transaction[] {
  const monthStart = monthStartISO(year, month);
  const cardTxs = state.transactions.filter((t) => t.cardId === cardId);
  const groupsInMonth = new Set(
    cardTxs
      .filter((t) => {
        const [y, m] = t.date.split('-').map(Number);
        return y === year && m === month && !!t.recurring?.groupId;
      })
      .map((t) => t.recurring!.groupId as string),
  );
  const out: Transaction[] = [];
  for (const groupId of groupsInMonth) {
    out.push(...remainingOfGroup(cardTxs, groupId, monthStart));
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

/** Agrupa transações por data (mais recente primeiro). */
export function groupByDate(txs: Transaction[]): [string, Transaction[]][] {
  const map = new Map<string, Transaction[]>();
  for (const tx of txs) {
    const list = map.get(tx.date) ?? [];
    list.push(tx);
    map.set(tx.date, list);
  }
  return [...map.entries()].sort((a, b) => b[0].localeCompare(a[0]));
}

/**
 * Nome legível de um endpoint de transferência: Dinheiro, Conta
 * corrente, Pix, nome do cartão ou nome da meta.
 */
export function endpointLabel(state: AppState, endpoint: TransferEndpoint | undefined): string {
  if (!endpoint) return '—';
  if (endpoint === 'dinheiro') return 'Dinheiro';
  if (endpoint === 'conta-corrente') return 'Conta corrente';
  if (endpoint === 'pix') return 'Pix';
  if (endpoint.startsWith('cartao:')) {
    const id = endpoint.slice('cartao:'.length);
    return state.cards.find((c) => c.id === id)?.name ?? 'Cartão';
  }
  if (endpoint.startsWith('meta:')) {
    const id = endpoint.slice('meta:'.length);
    return state.goals.find((g) => g.id === id)?.name ?? 'Reserva';
  }
  return endpoint;
}
