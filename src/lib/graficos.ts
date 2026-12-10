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
// - Data de referência (ReferenceDate): define por qual data os valores
//   são agrupados. O modelo tem `date` (vencimento/competência) e
//   `createdAt` (lançamento); NÃO existe data de efetivação no modelo.
//   Decisão: 'lancamento' usa createdAt; 'vencimento' usa date (padrão);
//   'efetivacao' usa date mas SÓ para lançamentos com status 'pago'
//   (não pagos ficam fora dessa visão). A efetivação real (data em que o
//   dinheiro de fato saiu/entrou) não é registrada — quando o modelo
//   ganhar esse campo, trocar txReferenceDate() para usá-lo.
// - Evolução semanal: semanas fixas do mês (01–06, 07–13, 14–20, 21–27,
//   28–último dia), com a linha de comparação das mesmas semanas do mês
//   anterior. A frase compara a semana atual com a anterior; se a semana
//   atual for a primeira, compara o mês com o anterior.
// - "Fixas x Parceladas": rosca de despesas — parcelada =
//   recurring.installmentsTotal > 1; fixa = categoria kind 'fixa' e não
//   parcelada; o resto das despesas (eventuais/cartão à vista) aparece
//   como "Outras" para a rosca fechar 100% — não é omitido em silêncio.
// - Categorias do gráfico (modal): excludedCategoryIds exclui categorias
//   dos cálculos; a seleção vive só na sessão (estado local da página).
// - Conciliação e calculadora de conta ficaram FORA (Contas): não há
//   dados de extrato bancário para conciliar nem demanda registrada.

import type { AppState, Owner, Transaction, TxAccount, TxStatus } from '../types';
import { MONTHS_SHORT } from '../types';
import { totalReserva } from './calc';
import { formatBRL } from './format';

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
  | 'patrimonio'
  | 'fixasParceladas';
/** Por qual data os valores são agrupados nos gráficos. */
export type ReferenceDate = 'lancamento' | 'vencimento' | 'efetivacao';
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
  /** Por qual data agrupar (padrão: 'vencimento'). */
  referenceDate?: ReferenceDate;
  /** Ids de categorias excluídas pelo modal "Categorias do gráfico". */
  excludedCategoryIds?: string[];
}

export const ALL_CATEGORIES = 'todas';
export const ALL_TAGS = 'todas';
/** Status que conta como "efetivado" no filtro de situação. */
export const STATUS_EFETIVADO: TxStatus = 'pago';

export function isCompositionMetric(metric: Metric): boolean {
  return (
    metric === 'categoria' ||
    metric === 'subcategoria' ||
    metric === 'conta' ||
    metric === 'fixasParceladas'
  );
}

/**
 * Data (ISO YYYY-MM-DD) pela qual um lançamento entra nos gráficos,
 * conforme a data de referência escolhida.
 * - 'vencimento': `date` (vencimento/competência) — padrão.
 * - 'lancamento': `createdAt` (quando o lançamento foi registrado).
 * - 'efetivacao': `date`, mas só vale para lançamentos com status 'pago'
 *   (ver filterTransactions: não pagos ficam fora dessa visão). O modelo
 *   não tem data de efetivação — quando tiver, usar o campo aqui.
 * createdAt ausente (dados antigos) cai para `date`.
 */
export function txReferenceDate(tx: Transaction, ref: ReferenceDate = 'vencimento'): string {
  if (ref === 'lancamento') return tx.createdAt ? tx.createdAt.slice(0, 10) : tx.date;
  return tx.date;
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

/** Um balde da série temporal: um mês, um dia ou uma semana, com início/fim em ISO. */
export interface SeriesBucket {
  /** 'YYYY-MM' (mês) ou 'YYYY-MM-DD' (dia/semana); prefixo da data do lançamento. */
  key: string;
  label: string;
  year: number;
  month: number;
  /** Primeiro dia do balde (ISO). */
  start: string;
  /** Último dia do balde (ISO). */
  end: string;
  /** Granularidade do balde (mês/dia/semana). */
  kind?: 'mes' | 'dia' | 'semana';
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
      kind: 'mes',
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
      kind: 'dia',
    });
  }
  return out;
}

/** Intervalo ISO (início..fim) coberto por uma lista de baldes. */
export function bucketRange(buckets: SeriesBucket[]): { start: string; end: string } {
  return { start: buckets[0]?.start ?? '', end: buckets[buckets.length - 1]?.end ?? '' };
}

/**
 * Semanas fixas de um mês: 01–06, 07–13, 14–20, 21–27 e 28–último dia
 * (a última semana encurta em fevereiro). A chave é o ISO do primeiro
 * dia da semana; o rótulo é "01 a 06" etc. `ref` só serve para o padrão
 * (mês atual quando year/month não são informados).
 */
export function weekBuckets(year?: number, month?: number, ref: Date = new Date()): SeriesBucket[] {
  const y = year ?? ref.getFullYear();
  const m = month ?? ref.getMonth() + 1;
  const lastDay = Number(lastDayOfMonth(y, m).slice(-2));
  // Semanas fixas: 01–06, 07–13, 14–20, 21–27 e 28–último dia.
  const starts = [1, 7, 14, 21, 28];
  const ends = [6, 13, 20, 27, lastDay];
  const out: SeriesBucket[] = [];
  for (let i = 0; i < starts.length; i++) {
    const startDay = starts[i] as number;
    if (startDay > lastDay) break;
    const endDay = Math.min(ends[i] as number, lastDay);
    out.push({
      year: y,
      month: m,
      label: `${String(startDay).padStart(2, '0')} a ${String(endDay).padStart(2, '0')}`,
      key: isoDate(y, m, startDay),
      start: isoDate(y, m, startDay),
      end: isoDate(y, m, endDay),
      kind: 'semana',
    });
  }
  return out;
}

/** Índice da semana que contém `ref` (null quando fora do mês dos baldes). */
export function currentWeekIndex(buckets: SeriesBucket[], ref: Date = new Date()): number | null {
  const iso = isoDate(ref.getFullYear(), ref.getMonth() + 1, ref.getDate());
  const idx = buckets.findIndex((b) => iso >= b.start && iso <= b.end);
  return idx >= 0 ? idx : null;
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
  const ref = filters.referenceDate ?? 'vencimento';
  return state.transactions.filter((t) => {
    if (t.type === 'transferencia' || t.ignored) return false;
    if (filters.owner !== 'todos' && t.owner !== filters.owner) return false;
    if (filters.categoryId !== ALL_CATEGORIES && t.categoryId !== filters.categoryId) return false;
    if (filters.excludedCategoryIds && filters.excludedCategoryIds.includes(t.categoryId)) return false;
    if (filters.txType !== 'todos' && t.type !== filters.txType) return false;
    if (filters.account !== 'todas' && accountKeyOf(t) !== filters.account) return false;
    if (filters.tag !== ALL_TAGS && !(t.tags ?? []).includes(filters.tag)) return false;
    if (filters.status === 'efetivadas' && t.status !== STATUS_EFETIVADO) return false;
    if ((filters.status === 'pendente' || filters.status === 'atrasado') && t.status !== filters.status) return false;
    // Data de referência "Efetivação": só lançamentos pagos entram — o
    // modelo não tem data de efetivação, então não pagos ficam fora.
    if (ref === 'efetivacao' && t.status !== STATUS_EFETIVADO) return false;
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
  const ref = filters.referenceDate ?? 'vencimento';
  const txs = filterTransactions(state, filters);
  const byKey = new Map<string, { receitas: number; despesas: number }>();
  const bucketKeyFor = (iso: string): string | null => {
    if (buckets.length === 0) return null;
    if (buckets[0].kind === 'semana') {
      // Semana: a chave é a do balde que contém a data (não o dia exato).
      return buckets.find((b) => iso >= b.start && iso <= b.end)?.key ?? null;
    }
    if (buckets[0].key.length === 10) return iso; // balde diário
    const [y, m] = iso.split('-').map(Number);
    return monthKeyOf(y, m);
  };
  for (const t of txs) {
    const key = bucketKeyFor(txReferenceDate(t, ref));
    if (key === null) continue;
    const cur = byKey.get(key) ?? { receitas: 0, despesas: 0 };
    if (t.type === 'receita') cur.receitas += t.amount;
    else cur.despesas += t.amount;
    byKey.set(key, cur);
  }
  const sorted = [...txs].sort((a, b) =>
    txReferenceDate(a, ref).localeCompare(txReferenceDate(b, ref)),
  );
  return buckets.map(({ key, label, year, month, end }) => {
    const m = byKey.get(key) ?? { receitas: 0, despesas: 0 };
    let acumulado = state.openingBalance;
    for (const t of sorted) {
      if (txReferenceDate(t, ref) <= end) acumulado += t.type === 'receita' ? t.amount : -t.amount;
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

/** Série semanal do mês (atalho de buildSeries com weekBuckets). */
export function weeklySeries(
  state: AppState,
  weeks: SeriesBucket[],
  filters: GraficosFilters,
): SeriesPoint[] {
  return buildSeries(state, weeks, filters);
}

export interface WeeklyComparisonRow {
  label: string;
  start: string;
  end: string;
  /** Despesas da semana no mês atual. */
  atual: number;
  /** Despesas da mesma semana no mês anterior. */
  anterior: number;
}

export interface WeeklyComparison {
  weeks: WeeklyComparisonRow[];
  /** Índice da semana atual (a que contém hoje), ou null fora do mês. */
  currentWeekIndex: number | null;
  /** Despesas da semana atual (null sem semana atual). */
  currentWeekTotal: number | null;
  /** Despesas da semana anterior à atual (null na 1ª semana ou sem semana atual). */
  previousWeekTotal: number | null;
  /** Despesas do mês atual (todas as semanas). */
  currentMonthTotal: number;
  /** Despesas do mês anterior (todas as semanas). */
  previousMonthTotal: number;
  /**
   * Frase pronta para a página: compara a semana atual com a anterior;
   * quando a semana atual é a primeira, compara o mês com o anterior.
   * `diff` é o valor absoluto da diferença; `direction` diz o sentido;
   * `scope` diz o que foi comparado ('semana' ou 'mes'). A página monta
   * a frase com o componente Money (respeita o modo privacidade) — o
   * `text` aqui é só a versão em texto puro, usada nos testes.
   */
  phrase: { text: string; diff: number; direction: 'mais' | 'menos' | 'igual'; scope: 'semana' | 'mes' };
}

/**
 * Evolução semanal do mês com comparação ao mês anterior.
 * A comparação é de DESPESAS (o que o usuário "gastou"): cada semana do
 * mês atual contra a mesma semana do mês anterior. A frase compara a
 * semana atual com a anterior; se a semana atual for a primeira do mês,
 * compara o mês atual com o mês anterior.
 */
export function weeklyComparison(
  state: AppState,
  year: number,
  month: number,
  filters: GraficosFilters,
  ref: Date = new Date(),
): WeeklyComparison {
  const weeks = weekBuckets(year, month);
  const prev = new Date(year, month - 2, 1); // mês anterior
  const prevWeeks = weekBuckets(prev.getFullYear(), prev.getMonth() + 1);
  const cur = weeklySeries(state, weeks, filters);
  const prv = weeklySeries(state, prevWeeks, filters);
  const rows: WeeklyComparisonRow[] = weeks.map((w, i) => ({
    label: w.label,
    start: w.start,
    end: w.end,
    atual: cur[i]?.despesas ?? 0,
    anterior: prv[i]?.despesas ?? 0,
  }));
  const idx = currentWeekIndex(weeks, ref);
  const currentWeekTotal = idx !== null ? rows[idx]?.atual ?? 0 : null;
  const previousWeekTotal = idx !== null && idx > 0 ? rows[idx - 1]?.atual ?? 0 : null;
  const currentMonthTotal = rows.reduce((s, r) => s + r.atual, 0);
  const previousMonthTotal = rows.reduce((s, r) => s + r.anterior, 0);

  let diff: number;
  let direction: 'mais' | 'menos' | 'igual';
  let scope: 'semana' | 'mes';
  if (idx !== null && idx > 0 && currentWeekTotal !== null && previousWeekTotal !== null) {
    diff = currentWeekTotal - previousWeekTotal;
    scope = 'semana';
  } else {
    diff = currentMonthTotal - previousMonthTotal;
    scope = 'mes';
  }
  direction = diff > 0 ? 'mais' : diff < 0 ? 'menos' : 'igual';
  const abs = Math.abs(diff);
  const text =
    direction === 'igual'
      ? scope === 'semana'
        ? 'Você gastou o mesmo que na semana anterior.'
        : 'Você gastou o mesmo que no mês anterior.'
      : `Você gastou ${formatBRL(abs)} a ${direction} que ${scope === 'semana' ? 'na semana anterior' : 'no mês anterior'}.`;
  return {
    weeks: rows,
    currentWeekIndex: idx,
    currentWeekTotal,
    previousWeekTotal,
    currentMonthTotal,
    previousMonthTotal,
    phrase: { text, diff: abs, direction, scope },
  };
}

export interface FixedVsInstallments {
  /** Despesas fixas (kind 'fixa') que não são parceladas. */
  fixas: number;
  /** Despesas parceladas (recurring.installmentsTotal > 1), qualquer categoria. */
  parceladas: number;
  /** Demais despesas (eventuais/cartão à vista) — fora das duas acima. */
  outras: number;
  total: number;
}

/**
 * Rosca "Fixas x Parceladas": despesas do período divididas em fixas,
 * parceladas e outras. Parcelada = recurring.installmentsTotal > 1 (vale
 * para qualquer categoria, inclusive fixa — a parcela ganha da categoria).
 * Só despesas entram; transferências e ignorados já ficam fora no filtro.
 */
export function fixedVsInstallments(
  state: AppState,
  range: { start: string; end: string },
  filters: GraficosFilters,
): FixedVsInstallments {
  const ref = filters.referenceDate ?? 'vencimento';
  let fixas = 0;
  let parceladas = 0;
  let outras = 0;
  for (const t of filterTransactions(state, filters)) {
    if (t.type !== 'despesa') continue;
    const d = txReferenceDate(t, ref);
    if (d < range.start || d > range.end) continue;
    if ((t.recurring?.installmentsTotal ?? 0) > 1) {
      parceladas += t.amount;
    } else if (state.categories.find((c) => c.id === t.categoryId)?.kind === 'fixa') {
      fixas += t.amount;
    } else {
      outras += t.amount;
    }
  }
  return { fixas, parceladas, outras, total: fixas + parceladas + outras };
}

export interface CompositionSlice {
  id: string;
  name: string;
  color: string;
  total: number;
}

function inRange(tx: Transaction, range: { start: string; end: string }, ref: ReferenceDate = 'vencimento'): boolean {
  const d = txReferenceDate(tx, ref);
  return d >= range.start && d <= range.end;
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
    if (t.type !== 'despesa' || !inRange(t, range, filters.referenceDate ?? 'vencimento')) continue;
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
    if (t.type !== 'despesa' || !inRange(t, range, filters.referenceDate ?? 'vencimento')) continue;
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
    if (t.type !== 'despesa' || !inRange(t, range, filters.referenceDate ?? 'vencimento')) continue;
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
  const ref = filters.referenceDate ?? 'vencimento';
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
  const sorted = [...txs].sort((a, b) => txReferenceDate(a, ref).localeCompare(txReferenceDate(b, ref)));
  const rows = months.map(({ label, end }) => {
    const row: Record<string, number | string> = { label };
    for (const key of keys) {
      let acc = 0;
      for (const t of sorted) {
        if (txReferenceDate(t, ref) > end) break;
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
      kind: 'mes',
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
      const ref = filters.referenceDate ?? 'vencimento';
      const realized = filterTransactions(state, filters)
        .filter((t) => t.type === 'despesa' && t.categoryId === cat.id)
        .filter((t) => {
          const [y, m] = txReferenceDate(t, ref).split('-').map(Number);
          return months.some((mo) => mo.year === y && mo.month === m);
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
