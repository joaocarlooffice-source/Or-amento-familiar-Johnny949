import type { AppState, Transaction } from '../types/index.js';
import { txMonth } from './format.js';

export interface MonthSummary {
  year: number;
  month: number;
  receitas: number;
  despesasFixas: number;
  cartoes: number;
  eventuais: number;
  despesas: number;
  saldoMes: number;
}

export function categoryKind(state: AppState, categoryId: string): string | undefined {
  return state.categories.find((c) => c.id === categoryId)?.kind;
}

export function monthTransactions(state: AppState, year: number, month: number): Transaction[] {
  return state.transactions.filter((t) => {
    const tm = txMonth(t);
    return tm.year === year && tm.month === month;
  });
}

export function summarizeMonth(
  state: AppState,
  year: number,
  month: number,
  opts?: { includeIgnored?: boolean },
): MonthSummary {
  const txs = monthTransactions(state, year, month);
  let receitas = 0;
  let fixas = 0;
  let cartoes = 0;
  let eventuais = 0;
  for (const t of txs) {
    // Transferências não entram em nenhum total. Lançamentos ignorados
    // ficam de fora, salvo quando a opção includeIgnored está ligada
    // (Resumo configurável do Dashboard).
    if (t.type === 'transferencia' || (!opts?.includeIgnored && t.ignored)) continue;
    const kind = categoryKind(state, t.categoryId);
    if (t.type === 'receita') receitas += t.amount;
    else if (kind === 'cartao' || t.cardId) cartoes += t.amount;
    else if (kind === 'fixa') fixas += t.amount;
    else eventuais += t.amount;
  }
  const despesas = fixas + cartoes + eventuais;
  return { year, month, receitas, despesasFixas: fixas, cartoes, eventuais, despesas, saldoMes: receitas - despesas };
}

export interface MonthSplit extends MonthSummary {
  /** Só status 'pago' (efetivado) no mês. */
  receitasRealizado: number;
  despesasRealizado: number;
  /** Pendente + atrasado no mês (entram no total, mas ainda não foram efetivados). */
  receitasPrevisto: number;
  despesasPrevisto: number;
  /** Saldo do mês só com o realizado (receitas pagas − despesas pagas). */
  saldoRealizado: number;
}

/**
 * Resumo do mês com o realizado/previsto separados — é a base da previsão
 * do Dashboard: o cartão mostra o total, mas deixa claro quanto já foi
 * pago e quanto ainda está pendente. Mesma regra de totais do
 * summarizeMonth (transferências e ignorados fora, salvo includeIgnored).
 */
export function summarizeMonthSplit(
  state: AppState,
  year: number,
  month: number,
  opts?: { includeIgnored?: boolean },
): MonthSplit {
  const base = summarizeMonth(state, year, month, opts);
  const txs = monthTransactions(state, year, month);
  let receitasRealizado = 0;
  let receitasPrevisto = 0;
  let despesasRealizado = 0;
  let despesasPrevisto = 0;
  for (const t of txs) {
    if (t.type === 'transferencia' || (!opts?.includeIgnored && t.ignored)) continue;
    const realizado = t.status === 'pago';
    if (t.type === 'receita') {
      if (realizado) receitasRealizado += t.amount;
      else receitasPrevisto += t.amount;
    } else {
      if (realizado) despesasRealizado += t.amount;
      else despesasPrevisto += t.amount;
    }
  }
  return {
    ...base,
    receitasRealizado,
    receitasPrevisto,
    despesasRealizado,
    despesasPrevisto,
    saldoRealizado: receitasRealizado - despesasRealizado,
  };
}

/** Saldo acumulado até o fim de (year, month), partindo do saldo inicial. */
export function accumulatedBalance(
  state: AppState,
  year: number,
  month: number,
  opts?: { includeIgnored?: boolean },
): number {
  let acc = state.openingBalance;
  const sorted = [...state.transactions].sort((a, b) => a.date.localeCompare(b.date));
  for (const t of sorted) {
    // Transferências não entram no saldo. Ignorados ficam de fora, salvo
    // com includeIgnored (Resumo configurável do Dashboard).
    if (t.type === 'transferencia' || (!opts?.includeIgnored && t.ignored)) continue;
    const tm = txMonth(t);
    if (tm.year < year || (tm.year === year && tm.month <= month)) {
      acc += t.type === 'receita' ? t.amount : -t.amount;
    }
  }
  return acc;
}

export function yearSummaries(
  state: AppState,
  year: number,
  opts?: { includeIgnored?: boolean },
): MonthSummary[] {
  return Array.from({ length: 12 }, (_, i) => summarizeMonth(state, year, i + 1, opts));
}

export function totalReserva(state: AppState): number {
  return state.goals.reduce((s, g) => s + g.current, 0);
}

export function spentByCategory(state: AppState, year: number, month: number): { categoryId: string; name: string; color: string; total: number }[] {
  // Só despesas entram: transferências nunca têm type 'despesa' e os
  // lançamentos ignorados ficam de fora dos totais por categoria.
  const txs = monthTransactions(state, year, month).filter((t) => t.type === 'despesa' && !t.ignored);
  const map = new Map<string, number>();
  for (const t of txs) map.set(t.categoryId, (map.get(t.categoryId) ?? 0) + t.amount);
  return [...map.entries()]
    .map(([categoryId, total]) => {
      const cat = state.categories.find((c) => c.id === categoryId);
      return { categoryId, name: cat?.name ?? 'Sem categoria', color: cat?.color ?? '#94a3b8', total };
    })
    .sort((a, b) => b.total - a.total);
}

export function plannedAmount(state: AppState, categoryId: string, year: number, month: number): number {
  return state.planned.find((p) => p.categoryId === categoryId && p.year === year && p.month === month)?.amount ?? 0;
}

/** Previsão de conclusão de uma meta com base no aporte mensal. */
export function goalForecast(goal: { target: number; current: number; monthlyContribution?: number }): { monthsLeft: number | null; done: boolean } {
  const remaining = goal.target - goal.current;
  if (remaining <= 0) return { monthsLeft: 0, done: true };
  if (!goal.monthlyContribution || goal.monthlyContribution <= 0) return { monthsLeft: null, done: false };
  return { monthsLeft: Math.ceil(remaining / goal.monthlyContribution), done: false };
}
