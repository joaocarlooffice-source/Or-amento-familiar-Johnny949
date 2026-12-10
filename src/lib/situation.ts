import type { Transaction } from '../types/index.js';

/**
 * Discriminação por situação (seção "Discriminação" de Receitas/Despesas).
 *
 * Definições — documentadas aqui e usadas também pelo filtro da lista:
 * - efetivada: status pago, qualquer data (o que já entrou/saiu de fato).
 * - vencida: status pendente ou atrasado E data < hoje.
 * - próximo do vencimento: status pendente ou atrasado E data entre hoje
 *   e hoje + 7 dias (inclusive).
 * - distante do vencimento: status pendente ou atrasado E data depois de
 *   hoje + 7 dias.
 *
 * "Hoje" é a data local no formato ISO (YYYY-MM-DD); como as datas dos
 * lançamentos também são ISO, a comparação é lexicográfica. O parâmetro
 * `todayISO` existe para os testes fixarem o "hoje".
 *
 * Funções puras, testáveis sem React
 * (ver src/lib/__tests__/situation.test.ts).
 */

export type SituationKey = 'efetivada' | 'proximo' | 'vencida' | 'distante';

export const SITUATION_LABEL: Record<SituationKey, string> = {
  efetivada: 'Efetivadas',
  proximo: 'Próximo do vencimento',
  vencida: 'Vencidas',
  distante: 'Distante do vencimento',
};

export const SITUATION_ORDER: SituationKey[] = ['efetivada', 'proximo', 'vencida', 'distante'];

/** Data ISO de hoje + `days` dias. */
export function addDaysISO(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(y, m - 1, d + days);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function todayISO(date: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function classifySituation(tx: Transaction, today: string): SituationKey {
  if (tx.status === 'pago') return 'efetivada';
  if (tx.date < today) return 'vencida';
  if (tx.date <= addDaysISO(today, 7)) return 'proximo';
  return 'distante';
}

export interface SituationRow {
  key: SituationKey;
  label: string;
  count: number;
  total: number;
  /** % do valor total da lista (0 quando o total é 0). */
  pct: number;
}

export interface SituationBreakdown {
  rows: SituationRow[];
  totalCount: number;
  total: number;
}

export function situationBreakdown(txs: Transaction[], today: string): SituationBreakdown {
  const rows: SituationRow[] = SITUATION_ORDER.map((key) => ({
    key,
    label: SITUATION_LABEL[key],
    count: 0,
    total: 0,
    pct: 0,
  }));
  const byKey = new Map(rows.map((r) => [r.key, r]));
  let total = 0;
  for (const t of txs) {
    const row = byKey.get(classifySituation(t, today));
    if (!row) continue;
    row.count += 1;
    row.total += t.amount;
    total += t.amount;
  }
  for (const r of rows) r.pct = total > 0 ? (r.total / total) * 100 : 0;
  return { rows, totalCount: txs.length, total };
}
