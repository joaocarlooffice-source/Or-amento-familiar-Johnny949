// ── Cálculos puros da página Gráficos ─────────────────────────────────────
// Funções sem React, testáveis isoladas com Node (ver scripts/test-graficos.mjs).
//
// Decisões documentadas:
// - "Efetivadas" = lançamentos com status 'pago'. Pendentes e atrasados
//   ficam fora quando o filtro de situação é 'efetivadas'.
// - Transferências e lançamentos com `ignored: true` ficam fora de TODOS
//   os cálculos (gráficos e tabela de relatórios), igual ao resto do app.
//   Por isso o filtro de tipo oferece só receita/despesa: transferência
//   nunca entra em nenhum total — não há opção para incluí-la.
// - "Por categoria", "Por subcategoria" e "Por conta" agregam DESPESAS do
//   período (gastos): é a composição que o usuário acompanha; receitas por
//   categoria/conta não são mostradas aqui.
// - "Evolução acumulada" = saldo inicial + todos os lançamentos filtrados
//   até o fim de cada mês (não só os do período): é o saldo acumulado real.
// - "Evolução por conta" (patrimônio): o app não guarda saldo inicial por
//   conta — só um saldo inicial global. O acumulado por conta parte de
//   zero e soma os lançamentos daquela conta até cada mês; serve para
//   comparar a trajetória das contas, não como saldo absoluto.
// - A evolução da reserva (metas) ao longo dos meses NÃO é calculável:
//   as metas só guardam o valor atual, sem histórico.
// - Tipo × métrica: Rosca/Pizza só fazem sentido para composição (por
//   categoria, por subcategoria, por conta); Linha/Área só para evolução
//   no tempo. Qualquer combinação inválida cai para Barras — ver
//   resolveChartType().
// - XLSX fica fora: a exportação é CSV (mesmo padrão ';' + pt-BR da
//   exportação de lançamentos do app). Ver reportsToCSV().

import type { AppState, Owner, Transaction, TxAccount, TxStatus } from '../types';
import { MONTHS_SHORT } from '../types';
import { totalReserva } from './calc';
import { txMonth } from './format';

export type ChartType = 'barras' | 'linha' | 'area' | 'rosca' | 'pizza';
export type Metric =
  | 'receitas'
  | 'despesas'
  | 'saldo'
  | 'fluxo'
  | 'categoria'
  | 'subcategoria'
  | 'conta'
  | 'acumulado'
  | 'patrimonio';
/** 'todos' = todos os titulares; demais valores = filtro por titular. */
export type OwnerFilter = 'todos' | Owner;
/** 'todas' = todos; 'efetivadas' = só status 'pago'. */
export type StatusFilter = 'todas' | 'efetivadas' | 'pendente' | 'atrasado';
/** Tipo de lançamento que entra nos totais (transferência sempre fora). */
export type TxTypeFilter = 'todos' | 'receita' | 'despesa';
/** Conta/cartão que entra nos totais ('todas' = sem filtro por conta). */
export type AccountFilter = 'todas' | TxAccount | 'sem-conta' | `cartao:${string}`;

export interface GraficosFilters {
  owner: OwnerFilter;
  /** 'todas' ou o id da categoria. */
  categoryId: string;
  status: StatusFilter;
  txType: TxTypeFilter;
  account: AccountFilter;
  /** 'todas' ou a tag exata. */
  tag: string;
}

export const ALL_CATEGORIES = 'todas';
export const ALL_TAGS = 'todas';
/** Status que conta como "efetivado" no filtro de situação. */
export const STATUS_EFETIVADO: TxStatus = 'pago';

export function isCompositionMetric(metric: Metric): boolean {
  return metric === 'categoria' || metric === 'subcategoria' || metric === 'conta';
}

/**
 * Resolve a combinação tipo × métrica para um tipo válido.
 * - Rosca/Pizza com métrica de evolução (receitas, despesas, saldo, fluxo,
 *   evolução acumulada, evolução por conta) não fazem sentido: cai para Barras.
 * - Linha/Área com métrica de composição (por categoria, por subcategoria,
 *   por conta) também não fazem sentido: cai para Barras.
 * Retorna `fallback: true` (com o motivo) quando houve a troca, para a
 * página avisar o usuário em vez de trocar o gráfico em silêncio.
 */
export function resolveChartType(
  chartType: ChartType,
  metric: Metric,
): { effective: ChartType; fallback: boolean; reason?: string } {
  if ((chartType === 'rosca' || chartType === 'pizza') && !isCompositionMetric(metric)) {
    return {
      effective: 'barras',
      fallback: true,
      reason: 'Rosca e Pizza só fazem sentido para composição (por categoria, por subcategoria ou por conta).',
    };
  }
  if ((chartType === 'linha' || chartType === 'area') && isCompositionMetric(metric)) {
    return {
      effective: 'barras',
      fallback: true,
      reason: 'Linha e Área mostram evolução no tempo; para composição, use Barras, Rosca ou Pizza.',
    };
  }
  return { effective: chartType, fallback: false };
}

/** Um balde da série temporal: um mês ou um dia, com início/fim em ISO. */
export interface SeriesBucket {
  /** 'YYYY-MM' (mês) ou 'YYYY-MM-DD' (dia); prefixo da data do lançamento. */
  key: string;
  label: string;
  year: number;
  month: number;
  /** Primeiro dia do balde (ISO). */
  start: string;
  /** Último dia do balde (ISO). */
  end: string;
}

export interface PeriodMonth extends SeriesBucket {}

function lastDayOfMonth(year: number, month: number): string {
  const d = new Date(year, month, 0); // dia 0 do mês seguinte = último dia
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function isoDate(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** Meses do período, em ordem cronológica, terminando no mês atual. */
export function periodMonths(period: 3 | 6 | 12, ref: Date = new Date()): PeriodMonth[] {
  const months: PeriodMonth[] = [];
  for (let i = period - 1; i >= 0; i--) {
    const d = new Date(ref.getFullYear(), ref.getMonth() - i, 1);
    const month = d.getMonth() + 1;
    months.push({
      year: d.getFullYear(),
      month,
      label: MONTHS_SHORT[d.getMonth()],
      key: `${d.getFullYear()}-${String(month).padStart(2, '0')}`,
      start: isoDate(d.getFullYear(), month, 1),
      end: lastDayOfMonth(d.getFullYear(), month),
    });
  }
  return months;
}

/** Últimos N dias, em ordem cronológica, terminando hoje. */
export function dayBuckets(days = 30, ref: Date = new Date()): SeriesBucket[] {
  const out: SeriesBucket[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate() - i);
    const year = d.getFullYear();
    const month = d.getMonth() + 1;
    const day = d.getDate();
    out.push({
      year,
      month,
      label: `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}`,
      key: isoDate(year, month, day),
      start: isoDate(year, month, day),
      end: isoDate(year, month, day),
    });
  }
  return out;
}

/** Intervalo ISO (início..fim) coberto por uma lista de baldes. */
export function bucketRange(buckets: SeriesBucket[]): { start: string; end: string } {
  return { start: buckets[0]?.start ?? '', end: buckets[buckets.length - 1]?.end ?? '' };
}

function monthKeyOf(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, '0')}`;
}

/** Chave da conta de um lançamento: cartão, conta, ou 'sem-conta'. */
export function accountKeyOf(tx: Pick<Transaction, 'cardId' | 'account'>): string {
  if (tx.cardId) return `cartao:${tx.cardId}`;
  return tx.account ?? 'sem-conta';
}

const ACCOUNT_LABELS: Record<string, string> = {
  dinheiro: 'Dinheiro',
  'conta-corrente': 'Conta corrente',
  pix: 'Pix',
  'sem-conta': 'Sem conta',
};

/** Nome de exibição de uma chave de conta (cartão usa o nome cadastrado). */
export function accountLabel(state: AppState, key: string): string {
  if (key.startsWith('cartao:')) {
    const card = state.cards.find((c) => c.id === key.slice('cartao:'.length));
    return card?.name ?? 'Cartão';
  }
  return ACCOUNT_LABELS[key] ?? key;
}

/**
 * Lançamentos que entram nos gráficos, já com os filtros aplicados.
 * Transferências e `ignored: true` nunca entram. Os filtros combinam (E).
 */
export function filterTransactions(state: AppState, filters: GraficosFilters): Transaction[] {
  return state.transactions.filter((t) => {
    if (t.type === 'transferencia' || t.ignored) return false;
    if (filters.owner !== 'todos' && t.owner !== filters.owner) return false;
    if (filters.categoryId !== ALL_CATEGORIES && t.categoryId !== filters.categoryId) return false;
    if (filters.txType !== 'todos' && t.type !== filters.txType) return false;
    if (filters.account !== 'todas' && accountKeyOf(t) !== filters.account) return false;
    if (filters.tag !== ALL_TAGS && !(t.tags ?? []).includes(filters.tag)) return false;
    if (filters.status === 'efetivadas' && t.status !== STATUS_EFETIVADO) return false;
    if ((filters.status === 'pendente' || filters.status === 'atrasado') && t.status !== filters.status) return false;
    return true;
  });
}

export interface SeriesPoint {
  key: string;
  label: string;
  year: number;
  month: number;
  receitas: number;
  despesas: number;
  saldo: number;
  /** Saldo acumulado ao fim do balde (saldo inicial + filtrados até aqui). */
  acumulado: number;
}

/** Nome antigo do ponto da série mensal (mantido por compatibilidade). */
export type MonthlyPoint = SeriesPoint;

/**
 * Série temporal genérica sobre baldes (meses ou dias): receitas, despesas,
 * saldo do balde e saldo acumulado. O acumulado parte do saldo inicial e
 * soma TODOS os lançamentos filtrados até o fim de cada balde — inclusive
 * os de antes do período — para ser o saldo acumulado real, não só o do
 * período.
 */
export function buildSeries(
  state: AppState,
  buckets: SeriesBucket[],
  filters: GraficosFilters,
): SeriesPoint[] {
  const txs = filterTransactions(state, filters);
  const byKey = new Map<string, { receitas: number; despesas: number }>();
  for (const t of txs) {
    const key = buckets.length > 0 && buckets[0].key.length === 10 ? t.date : monthKeyOf(txMonth(t).year, txMonth(t).month);
    const cur = byKey.get(key) ?? { receitas: 0, despesas: 0 };
    if (t.type === 'receita') cur.receitas += t.amount;
    else cur.despesas += t.amount;
    byKey.set(key, cur);
  }
  const sorted = [...txs].sort((a, b) => a.date.localeCompare(b.date));
  return buckets.map(({ key, label, year, month, end }) => {
    const m = byKey.get(key) ?? { receitas: 0, despesas: 0 };
    let acumulado = state.openingBalance;
    for (const t of sorted) {
      if (t.date <= end) acumulado += t.type === 'receita' ? t.amount : -t.amount;
    }
    return {
      key,
      label,
      year,
      month,
      receitas: m.receitas,
      despesas: m.despesas,
      saldo: m.receitas - m.despesas,
      acumulado,
    };
  });
}

/** Série mensal do período (atalho de buildSeries com periodMonths). */
export function monthlySeries(
  state: AppState,
  months: PeriodMonth[],
  filters: GraficosFilters,
): SeriesPoint[] {
  return buildSeries(state, months, filters);
}

/** Série diária dos últimos N dias (atalho de buildSeries com dayBuckets). */
export function dailySeries(
  state: AppState,
  days: SeriesBucket[],
  filters: GraficosFilters,
): SeriesPoint[] {
  return buildSeries(state, days, filters);
}

export interface CompositionSlice {
  id: string;
  name: string;
  color: string;
  total: number;
}

function inRange(tx: Transaction, range: { start: string; end: string }): boolean {
  return tx.date >= range.start && tx.date <= range.end;
}

/**
 * Despesas do período agrupadas por categoria (métrica "Por categoria").
 * Só despesas entram; ordenado do maior para o menor gasto.
 */
export function byCategorySeries(
  state: AppState,
  range: { start: string; end: string },
  filters: GraficosFilters,
): CompositionSlice[] {
  const totals = new Map<string, number>();
  for (const t of filterTransactions(state, filters)) {
    if (t.type !== 'despesa' || !inRange(t, range)) continue;
    totals.set(t.categoryId, (totals.get(t.categoryId) ?? 0) + t.amount);
  }
  return [...totals.entries()]
    .map(([categoryId, total]) => {
      const cat = state.categories.find((c) => c.id === categoryId);
      return {
        id: categoryId,
        name: cat?.name ?? 'Sem categoria',
        color: cat?.color ?? '#94a3b8',
        total,
      };
    })
    .sort((a, b) => b.total - a.total);
}

/**
 * Despesas do período agrupadas por subcategoria (métrica "Por subcategoria").
 * O nome é "Categoria › Subcategoria"; sem subcategoria, só o nome da
 * categoria com o marcador "(geral)". Só despesas entram.
 */
export function bySubcategorySeries(
  state: AppState,
  range: { start: string; end: string },
  filters: GraficosFilters,
): CompositionSlice[] {
  const totals = new Map<string, { name: string; color: string; total: number }>();
  for (const t of filterTransactions(state, filters)) {
    if (t.type !== 'despesa' || !inRange(t, range)) continue;
    const cat = state.categories.find((c) => c.id === t.categoryId);
    const id = t.subcategory ? `${t.categoryId}::${t.subcategory}` : `${t.categoryId}::(geral)`;
    const name = t.subcategory
      ? `${cat?.name ?? 'Sem categoria'} › ${t.subcategory}`
      : `${cat?.name ?? 'Sem categoria'} (geral)`;
    const cur = totals.get(id) ?? { name, color: cat?.color ?? '#94a3b8', total: 0 };
    cur.total += t.amount;
    totals.set(id, cur);
  }
  return [...totals.entries()]
    .map(([id, v]) => ({ id, name: v.name, color: v.color, total: v.total }))
    .sort((a, b) => b.total - a.total);
}

/**
 * Despesas do período agrupadas por conta/cartão (métrica "Por conta").
 * A conta é o cartão (cardId) quando houver, senão o campo `account`
 * (dinheiro, conta-corrente ou Pix); sem nenhum dos dois, "Sem conta".
 * A cor é a do cartão; contas sem cartão usam a cor de destaque do tema.
 */
export function byAccountSeries(
  state: AppState,
  range: { start: string; end: string },
  filters: GraficosFilters,
): CompositionSlice[] {
  const totals = new Map<string, number>();
  for (const t of filterTransactions(state, filters)) {
    if (t.type !== 'despesa' || !inRange(t, range)) continue;
    const id = accountKeyOf(t);
    totals.set(id, (totals.get(id) ?? 0) + t.amount);
  }
  return [...totals.entries()]
    .map(([id, total]) => {
      if (id.startsWith('cartao:')) {
        const card = state.cards.find((c) => c.id === id.slice('cartao:'.length));
        return { id, name: card?.name ?? 'Cartão', color: card?.color ?? '#94a3b8', total };
      }
      return { id, name: ACCOUNT_LABELS[id] ?? id, color: 'var(--accent)', total };
    })
    .sort((a, b) => b.total - a.total);
}

export interface AccountLine {
  id: string;
  name: string;
  color: string;
  /** Traço da linha (para distinguir contas sem cor própria). */
  dash?: string;
}

/**
 * Evolução por conta (patrimônio): para cada conta/cartão, o acumulado dos
 * seus lançamentos filtrados até cada mês — partindo de zero, pois o app
 * não guarda saldo inicial por conta. Contas sem cartão usam a cor de
 * destaque com traços diferentes para se distinguirem.
 */
export function accountEvolutionSeries(
  state: AppState,
  months: PeriodMonth[],
  filters: GraficosFilters,
): { rows: Record<string, number | string>[]; accounts: AccountLine[] } {
  const txs = filterTransactions(state, filters);
  const keys = [...new Set(txs.map((t) => accountKeyOf(t)))].sort();
  const dashes = [undefined, '6 4', '2 4', '8 4 2 4'];
  const accounts: AccountLine[] = keys.map((key, i) => {
    if (key.startsWith('cartao:')) {
      const card = state.cards.find((c) => c.id === key.slice('cartao:'.length));
      return { id: key, name: card?.name ?? 'Cartão', color: card?.color ?? '#94a3b8' };
    }
    return { id: key, name: ACCOUNT_LABELS[key] ?? key, color: 'var(--accent)', dash: dashes[i % dashes.length] };
  });
  const sorted = [...txs].sort((a, b) => a.date.localeCompare(b.date));
  const rows = months.map(({ label, end }) => {
    const row: Record<string, number | string> = { label };
    for (const key of keys) {
      let acc = 0;
      for (const t of sorted) {
        if (t.date > end) break;
        if (accountKeyOf(t) !== key) continue;
        acc += t.type === 'receita' ? t.amount : -t.amount;
      }
      row[key] = acc;
    }
    return row;
  });
  return { rows, accounts };
}

/** Totais do período (para os cartões de resumo e o rodapé da tabela). */
export function periodTotals(series: SeriesPoint[]): {
  receitas: number;
  despesas: number;
  saldo: number;
} {
  const receitas = series.reduce((s, p) => s + p.receitas, 0);
  const despesas = series.reduce((s, p) => s + p.despesas, 0);
  return { receitas, despesas, saldo: receitas - despesas };
}

export interface PeriodComparison {
  receitasA: number;
  despesasA: number;
  saldoA: number;
  receitasB: number;
  despesasB: number;
  saldoB: number;
  /** Variação A − B em R$ (null quando B é zero e A também é zero). */
  variacaoReceitas: number;
  variacaoDespesas: number;
  variacaoSaldo: number;
  /** Variação em % sobre |B| (null quando B é zero). */
  pctReceitas: number | null;
  pctDespesas: number | null;
  pctSaldo: number | null;
}

function pctVariation(a: number, b: number): number | null {
  if (b === 0) return null;
  return ((a - b) / Math.abs(b)) * 100;
}

/**
 * Comparativo entre dois períodos: A = meses informados; B = os mesmos N
 * meses imediatamente anteriores a A, com os mesmos filtros. Mostra os
 * dois lados e a variação (R$ e %).
 */
export function comparePeriods(
  state: AppState,
  monthsA: PeriodMonth[],
  filters: GraficosFilters,
): PeriodComparison {
  const n = monthsA.length;
  const firstA = monthsA[0];
  const monthsB: PeriodMonth[] = [];
  for (let i = n; i >= 1; i--) {
    const d = new Date(firstA.year, firstA.month - 1 - i, 1);
    const month = d.getMonth() + 1;
    monthsB.push({
      year: d.getFullYear(),
      month,
      label: MONTHS_SHORT[d.getMonth()],
      key: monthKeyOf(d.getFullYear(), month),
      start: isoDate(d.getFullYear(), month, 1),
      end: lastDayOfMonth(d.getFullYear(), month),
    });
  }
  const a = periodTotals(monthlySeries(state, monthsA, filters));
  const b = periodTotals(monthlySeries(state, monthsB, filters));
  return {
    receitasA: a.receitas,
    despesasA: a.despesas,
    saldoA: a.saldo,
    receitasB: b.receitas,
    despesasB: b.despesas,
    saldoB: b.saldo,
    variacaoReceitas: a.receitas - b.receitas,
    variacaoDespesas: a.despesas - b.despesas,
    variacaoSaldo: a.saldo - b.saldo,
    pctReceitas: pctVariation(a.receitas, b.receitas),
    pctDespesas: pctVariation(a.despesas, b.despesas),
    pctSaldo: pctVariation(a.saldo, b.saldo),
  };
}

// ── Saúde Financeira ──────────────────────────────────────────────────────
// Pontuação 0–100, média simples dos pilares que têm dados no período.
// Regras transparentes (nada inventado — só lançamentos, metas e tetos):
// - Renda comprometida: despesas / receitas. ≤70% → 100; ≤90% → 70;
//   ≤100% → 40; >100% → 0. Sem receitas no período → sem dados.
// - Reserva: total em metas / despesa média mensal. ≥6 meses → 100;
//   ≥3 → 75; ≥1 → 50; >0 → 25; 0 → 0. Sem despesas → sem dados.
// - Dentro do teto: média, nas categorias com teto mensal, de
//   min(1, planejado / realizado). Sem categoria com teto → sem dados.
// - Meses no azul: % dos meses do período com saldo ≥ 0.

export interface HealthPillar {
  id: string;
  label: string;
  /** Nota 0–100 do pilar, ou null quando não há dados para calculá-lo. */
  value: number | null;
  /** Texto curto explicando o cálculo (exibido na página). */
  detail: string;
}

export interface FinancialHealth {
  /** Nota 0–100 (média dos pilares com dados) ou null sem nenhum pilar. */
  score: number | null;
  pillars: HealthPillar[];
}

export function financialHealth(
  state: AppState,
  months: PeriodMonth[],
  filters: GraficosFilters,
): FinancialHealth {
  const series = monthlySeries(state, months, filters);
  const totals = periodTotals(series);
  const pillars: HealthPillar[] = [];

  // 1. Renda comprometida
  if (totals.receitas > 0) {
    const ratio = totals.despesas / totals.receitas;
    const value = ratio <= 0.7 ? 100 : ratio <= 0.9 ? 70 : ratio <= 1 ? 40 : 0;
    pillars.push({
      id: 'comprometimento',
      label: 'Renda comprometida',
      value,
      detail: `Despesas = ${Math.round(ratio * 100)}% das receitas no período.`,
    });
  } else {
    pillars.push({
      id: 'comprometimento',
      label: 'Renda comprometida',
      value: null,
      detail: 'Sem receitas no período.',
    });
  }

  // 2. Reserva em meses de despesa
  const avgDespesas = months.length > 0 ? totals.despesas / months.length : 0;
  if (avgDespesas > 0) {
    const reserva = totalReserva(state);
    const meses = reserva / avgDespesas;
    const value = meses >= 6 ? 100 : meses >= 3 ? 75 : meses >= 1 ? 50 : meses > 0 ? 25 : 0;
    pillars.push({
      id: 'reserva',
      label: 'Reserva',
      value,
      detail: `Reserva cobre ${meses.toFixed(1)} ${meses === 1 ? 'mês' : 'meses'} de despesa média.`,
    });
  } else {
    pillars.push({
      id: 'reserva',
      label: 'Reserva',
      value: null,
      detail: 'Sem despesas no período.',
    });
  }

  // 3. Dentro do teto (categorias com teto mensal definido)
  const withBudget = state.categories.filter((c) => (c.budgetMonthly ?? 0) > 0);
  if (withBudget.length > 0) {
    let adherenceSum = 0;
    let within = 0;
    for (const cat of withBudget) {
      const planned = (cat.budgetMonthly ?? 0) * months.length;
      const realized = filterTransactions(state, filters)
        .filter((t) => t.type === 'despesa' && t.categoryId === cat.id)
        .filter((t) => {
          const tm = txMonth(t);
          return months.some((m) => m.year === tm.year && m.month === tm.month);
        })
        .reduce((s, t) => s + t.amount, 0);
      const adherence = planned > 0 ? Math.min(1, planned / Math.max(realized, 1)) : realized === 0 ? 1 : 0;
      adherenceSum += adherence;
      if (realized <= planned) within++;
    }
    pillars.push({
      id: 'teto',
      label: 'Dentro do teto',
      value: Math.round((adherenceSum / withBudget.length) * 100),
      detail: `${within} de ${withBudget.length} ${withBudget.length === 1 ? 'categoria com teto' : 'categorias com teto'} dentro do planejado.`,
    });
  } else {
    pillars.push({
      id: 'teto',
      label: 'Dentro do teto',
      value: null,
      detail: 'Nenhuma categoria com teto mensal definido.',
    });
  }

  // 4. Meses no azul
  const blue = series.filter((p) => p.saldo >= 0).length;
  pillars.push({
    id: 'meses-azuis',
    label: 'Meses no azul',
    value: series.length > 0 ? Math.round((blue / series.length) * 100) : null,
    detail: `${blue} de ${series.length} ${series.length === 1 ? 'mês' : 'meses'} com saldo positivo.`,
  });

  const withValue = pillars.filter((p) => p.value !== null);
  const score =
    withValue.length > 0
      ? Math.round(withValue.reduce((s, p) => s + (p.value ?? 0), 0) / withValue.length)
      : null;
  return { score, pillars };
}

// ── Exportação CSV da tabela de relatórios ────────────────────────────────
// Mesmo padrão da exportação de lançamentos do app (transactionsToCSV):
// separador ';', decimais com vírgula, sem XLSX.

export function reportsToCSV(series: SeriesPoint[], totals: { receitas: number; despesas: number; saldo: number }): string {
  const brl = (v: number) => v.toFixed(2).replace('.', ',');
  const header = 'Mês;Receitas (R$);Despesas (R$);Saldo (R$);Saldo acumulado (R$)\n';
  const rows = series.map((p) =>
    [`${p.label} ${p.year}`, brl(p.receitas), brl(p.despesas), brl(p.saldo), brl(p.acumulado)].join(';'),
  );
  const lastAcumulado = series[series.length - 1]?.acumulado ?? 0;
  const footer = ['Total', brl(totals.receitas), brl(totals.despesas), brl(totals.saldo), brl(lastAcumulado)].join(';');
  return header + [...rows, footer].join('\n');
}
