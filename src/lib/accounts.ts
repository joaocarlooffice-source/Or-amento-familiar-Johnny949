// ── Saldos por conta / cartão / reserva ───────────────────────────────────
// Funções puras (sem React): calculam tudo a partir do AppState existente,
// sem mudar o formato dos dados.
//
// Regras:
// - Dinheiro / Conta corrente / Pix: receitas − despesas com `account`
//   igual. Lançamento sem `account` e sem `cardId` conta como Dinheiro.
// - Transferências entram como saída na origem e entrada no destino
//   (endpoints transferFrom/transferTo) e NÃO entram em receitas/despesas.
// - `ignored: true` fica fora de tudo (saldos, totais e extratos).
// - Cartão: o saldo é o total pendente (despesas não pagas, de todos os
//   meses); a fatura do mês de referência vem em `monthInvoice`.
// - Reserva: soma dos `current` das metas (totalReserva). Os campos
//   income/expense da reserva são só as transferências para/de metas;
//   aportes diretos (botão Aportar) não são lançamentos e não aparecem.
// - O saldo inicial (openingBalance) NÃO é atribuído a nenhuma conta:
//   ele não é guardado por conta no AppState, então os saldos aqui
//   refletem só os movimentos registrados em lançamentos. A página
//   Contas o exibe separado, somado ao movimento: total em contas =
//   saldo inicial + movimento (igual ao saldo acumulado do app).

import type { AppState, Transaction, TxAccount } from '../types';
import { totalReserva } from './calc';
import { invoiceTotal } from './invoice';

export type AccountKind = 'conta' | 'cartao' | 'reserva';

export interface AccountBalance {
  key: string;
  label: string;
  kind: AccountKind;
  /** Conta: receitas − despesas + transferências (entrada − saída). Cartão: total pendente. Reserva: soma dos `current` das metas. */
  balance: number;
  /** Conta: receitas (sem transferências). Cartão: 0. Reserva: transferências para metas. */
  income: number;
  /** Conta: despesas (sem transferências). Cartão: total pendente. Reserva: transferências de metas. */
  expense: number;
  /** Lançamentos no extrato (accountTransactions). */
  txCount: number;
  /** Cartão: fatura do mês de referência (invoiceYear/invoiceMonth). */
  monthInvoice?: number;
  /** Cartão: total não pago em todos os meses (igual a `balance`). */
  pendingTotal?: number;
  /** Cartão: id do cartão. */
  cardId?: string;
  invoiceYear?: number;
  invoiceMonth?: number;
}

export const ACCOUNT_DEFS: { key: TxAccount; label: string }[] = [
  { key: 'dinheiro', label: 'Dinheiro' },
  { key: 'conta-corrente', label: 'Conta corrente' },
  { key: 'pix', label: 'Pix' },
];

function isMetaEndpoint(endpoint: string | undefined): boolean {
  return !!endpoint && endpoint.startsWith('meta:');
}

/**
 * Conta de um lançamento de receita/despesa: a `account` salva, ou
 * Dinheiro quando não há `account` nem `cardId`. Despesa com `cardId`
 * pertence ao cartão, não a uma conta (null). Transferência: null.
 */
function txAccountOf(tx: Transaction): TxAccount | null {
  if (tx.type === 'transferencia') return null;
  if (tx.cardId) return null;
  return tx.account ?? 'dinheiro';
}

/**
 * Saldos de todas as contas, cartões e da reserva. O mês de referência
 * (year/month) só afeta a fatura do cartão; o saldo das contas é
 * acumulado, sem filtro de mês. Sem argumentos, usa o mês atual.
 */
export function accountBalances(state: AppState, year?: number, month?: number): AccountBalance[] {
  const now = new Date();
  const refYear = year ?? now.getFullYear();
  const refMonth = month ?? now.getMonth() + 1;
  const out: AccountBalance[] = [];

  // ── Contas (Dinheiro / Conta corrente / Pix) ──────────────────────────
  for (const def of ACCOUNT_DEFS) {
    let income = 0;
    let expense = 0;
    let transferIn = 0;
    let transferOut = 0;
    let txCount = 0;
    for (const t of state.transactions) {
      if (t.ignored) continue;
      if (t.type === 'transferencia') {
        if (t.transferFrom === def.key) {
          transferOut += t.amount;
          txCount++;
        } else if (t.transferTo === def.key) {
          transferIn += t.amount;
          txCount++;
        }
        continue;
      }
      if (txAccountOf(t) !== def.key) continue;
      txCount++;
      if (t.type === 'receita') income += t.amount;
      else expense += t.amount;
    }
    out.push({
      key: def.key,
      label: def.label,
      kind: 'conta',
      balance: income - expense + transferIn - transferOut,
      income,
      expense,
      txCount,
    });
  }

  // ── Cartões ───────────────────────────────────────────────────────────
  for (const card of state.cards) {
    const monthInvoice = invoiceTotal(state, refYear, refMonth, card.id);
    let pendingTotal = 0;
    let txCount = 0;
    for (const t of state.transactions) {
      if (t.ignored) continue;
      if (t.type === 'despesa' && t.cardId === card.id) {
        txCount++;
        if (t.status !== 'pago') pendingTotal += t.amount;
      } else if (
        t.type === 'transferencia' &&
        (t.transferFrom === `cartao:${card.id}` || t.transferTo === `cartao:${card.id}`)
      ) {
        // Transferência envolvendo o cartão (ex.: pagamento da fatura):
        // aparece no extrato, mas não abate a fatura — a fatura só cai
        // quando as parcelas são marcadas como pagas.
        txCount++;
      }
    }
    out.push({
      key: `cartao:${card.id}`,
      label: card.name,
      kind: 'cartao',
      balance: pendingTotal,
      income: 0,
      expense: pendingTotal,
      txCount,
      monthInvoice,
      pendingTotal,
      cardId: card.id,
      invoiceYear: refYear,
      invoiceMonth: refMonth,
    });
  }

  // ── Reserva (metas) ───────────────────────────────────────────────────
  let reserveIn = 0;
  let reserveOut = 0;
  let reserveTxCount = 0;
  for (const t of state.transactions) {
    if (t.ignored || t.type !== 'transferencia') continue;
    if (isMetaEndpoint(t.transferTo)) {
      reserveIn += t.amount;
      reserveTxCount++;
    } else if (isMetaEndpoint(t.transferFrom)) {
      reserveOut += t.amount;
      reserveTxCount++;
    }
  }
  out.push({
    key: 'reserva',
    label: 'Reserva (metas)',
    kind: 'reserva',
    balance: totalReserva(state),
    income: reserveIn,
    expense: reserveOut,
    txCount: reserveTxCount,
  });

  return out;
}

/**
 * Extrato de uma conta: lançamentos que pertencem a ela, do mais recente
 * para o mais antigo. `key` é 'dinheiro' | 'conta-corrente' | 'pix',
 * `cartao:<id>` ou 'reserva'. Ignorados ficam fora.
 */
export function accountTransactions(state: AppState, key: string): Transaction[] {
  const txs = state.transactions.filter((t) => {
    if (t.ignored) return false;
    if (key === 'reserva') {
      return (
        t.type === 'transferencia' &&
        (isMetaEndpoint(t.transferFrom) || isMetaEndpoint(t.transferTo))
      );
    }
    if (key.startsWith('cartao:')) {
      const id = key.slice('cartao:'.length);
      if (t.type === 'despesa' && t.cardId === id) return true;
      return (
        t.type === 'transferencia' &&
        (t.transferFrom === key || t.transferTo === key)
      );
    }
    if (ACCOUNT_DEFS.some((a) => a.key === key)) {
      if (t.type === 'transferencia') return t.transferFrom === key || t.transferTo === key;
      return txAccountOf(t) === key;
    }
    return false;
  });
  return [...txs].sort(
    (a, b) => b.date.localeCompare(a.date) || b.description.localeCompare(a.description),
  );
}

/**
 * Sinal de um lançamento no extrato da conta `key`: +1 entrada, −1
 * saída, 0 neutro (não pertence à conta). Transferência para o cartão
 * conta como entrada no cartão (pagamento/abate); da meta, como saída
 * da reserva.
 */
export function accountTxSign(tx: Transaction, key: string): 1 | -1 | 0 {
  if (tx.type === 'transferencia') {
    if (key === 'reserva') {
      if (isMetaEndpoint(tx.transferTo)) return 1;
      if (isMetaEndpoint(tx.transferFrom)) return -1;
      return 0;
    }
    if (tx.transferTo === key) return 1;
    if (tx.transferFrom === key) return -1;
    return 0;
  }
  if (key === 'reserva') return 0;
  if (key.startsWith('cartao:')) {
    return tx.type === 'despesa' && tx.cardId === key.slice('cartao:'.length) ? -1 : 0;
  }
  return tx.type === 'receita' ? 1 : -1;
}

export interface AccountMonthMovement {
  /** Entradas no mês (sinal +). */
  income: number;
  /** Saídas no mês (sinal −, valor positivo aqui = total das saídas). */
  expense: number;
  /** Entradas − saídas no mês. */
  balance: number;
  /** Nº de lançamentos da conta no mês. */
  count: number;
}

/**
 * Movimento de uma conta num mês (vencimento/competência, como o resto
 * do app): entradas, saídas e nº de lançamentos. O mês é o de referência
 * da página (só muda a fatura nos cartões — aqui serve para o detalhe).
 * Usa o extrato da conta (accountTransactions) com o sinal de cada
 * lançamento, então transferências entram com o sinal certo.
 */
export function accountMonthMovement(
  state: AppState,
  key: string,
  year: number,
  month: number,
): AccountMonthMovement {
  let income = 0;
  let expense = 0;
  let count = 0;
  for (const t of accountTransactions(state, key)) {
    const [y, m] = t.date.split('-').map(Number);
    if (y !== year || m !== month) continue;
    const sign = accountTxSign(t, key);
    if (sign === 0) continue;
    count++;
    if (sign > 0) income += t.amount;
    else expense += t.amount;
  }
  return { income, expense, balance: income - expense, count };
}
