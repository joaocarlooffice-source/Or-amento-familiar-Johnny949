// ── Gráfico do Resumo (Dashboard) ─────────────────────────────────────────
// Tipos de gráfico, cores (tema x neon) e a série mensal com o
// realizado/previsto separados. Tudo local (localStorage), por aparelho —
// não entra no data/financas.json nem na sincronização.
//
// Previsão: "realizado" = lançamentos com status 'pago'; "previsto" =
// pendente + atrasado (ainda não efetivados, mas já lançados — inclusive
// as parcelas futuras projetadas). Meses futuros são só previsão: tudo
// neles é previsto e o realizado é zero.

import type { AppState } from '../types/index.js';
import { MONTHS_SHORT } from '../types/index.js';
import { txMonth } from './format.js';
import { ACCENTS, type AccentId } from './theme.js';

/** Tipos de gráfico do Resumo — todos os da referência enviada pelo João. */
export type ResumoChartType =
  | 'area'
  | 'linha'
  | 'colunas'
  | 'barras-horizontais'
  | 'agrupadas'
  | 'empilhadas'
  | 'combinado'
  | 'rosca';

export const RESUMO_CHART_TYPES: { id: ResumoChartType; label: string }[] = [
  { id: 'area', label: 'Área' },
  { id: 'linha', label: 'Linha' },
  { id: 'colunas', label: 'Colunas' },
  { id: 'barras-horizontais', label: 'Barras' },
  { id: 'agrupadas', label: 'Agrupadas' },
  { id: 'empilhadas', label: 'Empilhadas' },
  { id: 'combinado', label: 'Combinado' },
  { id: 'rosca', label: 'Rosca' },
];

/** Cores do gráfico do Resumo: seguir o tema vigente ou neon fixo. */
export type ResumoChartColors = 'tema' | 'neon';

export const RESUMO_CHART_TYPE_KEY = 'orcamento-familiar:resumo-chart-type';
export const RESUMO_CHART_COLORS_KEY = 'orcamento-familiar:resumo-chart-colors';

/** Padrão: gráfico de área (o principal, pedido pelo João). */
export const DEFAULT_RESUMO_CHART_TYPE: ResumoChartType = 'area';
export const DEFAULT_RESUMO_CHART_COLORS: ResumoChartColors = 'tema';

function isResumoChartType(value: unknown): value is ResumoChartType {
  return typeof value === 'string' && RESUMO_CHART_TYPES.some((t) => t.id === value);
}

export function loadResumoChartType(): ResumoChartType {
  try {
    const raw = localStorage.getItem(RESUMO_CHART_TYPE_KEY);
    if (isResumoChartType(raw)) return raw;
  } catch {
    // armazenamento indisponível — segue com o padrão
  }
  return DEFAULT_RESUMO_CHART_TYPE;
}

export function saveResumoChartType(type: ResumoChartType): void {
  try {
    localStorage.setItem(RESUMO_CHART_TYPE_KEY, type);
  } catch {
    // armazenamento indisponível — segue sem salvar
  }
}

/**
 * Período do gráfico do Resumo: os próximos N meses a partir do mês
 * atual, tudo (do primeiro ao último mês com lançamentos), ou um
 * intervalo personalizado escolhido em "Período de:" (de um mês a outro).
 */
export type ResumoChartPeriod = '6' | '12' | '24' | 'tudo' | 'personalizado';

export const RESUMO_CHART_PERIODS: { id: ResumoChartPeriod; label: string }[] = [
  { id: '6', label: '6 meses' },
  { id: '12', label: '12 meses' },
  { id: '24', label: '24 meses' },
  { id: 'tudo', label: 'Tudo' },
];

export const RESUMO_CHART_PERIOD_KEY = 'orcamento-familiar:resumo-chart-period';

/** Padrão: 24 meses — mostra tudo o que o João tem hoje, sem corte. */
export const DEFAULT_RESUMO_CHART_PERIOD: ResumoChartPeriod = '24';

function isResumoChartPeriod(value: unknown): value is ResumoChartPeriod {
  return (
    value === 'personalizado' ||
    (typeof value === 'string' && RESUMO_CHART_PERIODS.some((p) => p.id === value))
  );
}

export function loadResumoChartPeriod(): ResumoChartPeriod {
  try {
    const raw = localStorage.getItem(RESUMO_CHART_PERIOD_KEY);
    if (isResumoChartPeriod(raw)) return raw;
  } catch {
    // armazenamento indisponível — segue com o padrão
  }
  return DEFAULT_RESUMO_CHART_PERIOD;
}

export function saveResumoChartPeriod(period: ResumoChartPeriod): void {
  try {
    localStorage.setItem(RESUMO_CHART_PERIOD_KEY, period);
  } catch {
    // armazenamento indisponível — segue sem salvar
  }
}

/** Intervalo personalizado do gráfico ("Período de:"): meses inicial e final em "YYYY-MM". */
export interface ResumoChartCustomRange {
  from: string;
  to: string;
}

export const RESUMO_CHART_CUSTOM_RANGE_KEY = 'orcamento-familiar:resumo-chart-custom-range';

function isMonthISO(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}

/** Chave de mês (year*12 + month-1) a partir de "YYYY-MM". */
export function monthKeyFromISO(iso: string): number {
  const [y, m] = iso.split('-').map(Number);
  return monthKey(y, m);
}

/** "YYYY-MM" a partir de uma chave de mês. */
export function monthKeyToISO(key: number): string {
  const { year, month } = keyToYearMonth(key);
  return `${year}-${String(month).padStart(2, '0')}`;
}

export function loadResumoChartCustomRange(): ResumoChartCustomRange | null {
  try {
    const raw = localStorage.getItem(RESUMO_CHART_CUSTOM_RANGE_KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        const p = parsed as Partial<ResumoChartCustomRange>;
        if (
          isMonthISO(p.from) &&
          isMonthISO(p.to) &&
          monthKeyFromISO(p.from) <= monthKeyFromISO(p.to)
        ) {
          return { from: p.from, to: p.to };
        }
      }
    }
  } catch {
    // armazenamento indisponível — segue sem intervalo guardado
  }
  return null;
}

export function saveResumoChartCustomRange(range: ResumoChartCustomRange): void {
  try {
    localStorage.setItem(RESUMO_CHART_CUSTOM_RANGE_KEY, JSON.stringify(range));
  } catch {
    // armazenamento indisponível — segue sem salvar
  }
}

/** "set/2026 a fev/2027" a partir de um intervalo personalizado. */
export function formatResumoCustomRange(range: ResumoChartCustomRange): string {
  const fmt = (iso: string) => {
    const [y, m] = iso.split('-').map(Number);
    return `${MONTHS_SHORT[m - 1].toLowerCase()}/${y}`;
  };
  return `${fmt(range.from)} a ${fmt(range.to)}`;
}

/** Séries visíveis no gráfico do Resumo. */
export interface ResumoChartShow {
  receitas: boolean;
  despesas: boolean;
  saldo: boolean;
}

export const DEFAULT_RESUMO_CHART_SHOW: ResumoChartShow = { receitas: true, despesas: true, saldo: true };

export const RESUMO_CHART_SHOW_KEY = 'orcamento-familiar:resumo-chart-show';

export function loadResumoChartShow(): ResumoChartShow {
  try {
    const raw = localStorage.getItem(RESUMO_CHART_SHOW_KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        const p = parsed as Partial<ResumoChartShow>;
        return {
          receitas: p.receitas !== false,
          despesas: p.despesas !== false,
          saldo: p.saldo !== false,
        };
      }
    }
  } catch {
    // armazenamento indisponível — segue com o padrão
  }
  return DEFAULT_RESUMO_CHART_SHOW;
}

export function saveResumoChartShow(show: ResumoChartShow): void {
  try {
    localStorage.setItem(RESUMO_CHART_SHOW_KEY, JSON.stringify(show));
  } catch {
    // armazenamento indisponível — segue sem salvar
  }
}

function loadStoredBoolean(key: string, fallback: boolean): boolean {
  try {
    const raw = localStorage.getItem(key);
    if (raw === '0') return false;
    if (raw === '1') return true;
  } catch {
    // armazenamento indisponível — segue com o padrão
  }
  return fallback;
}

function saveStoredBoolean(key: string, value: boolean): void {
  try {
    localStorage.setItem(key, value ? '1' : '0');
  } catch {
    // armazenamento indisponível — segue sem salvar
  }
}

/** Incluir meses futuros (previsto) no gráfico. Padrão: ligado. */
export const RESUMO_CHART_FUTURE_KEY = 'orcamento-familiar:resumo-chart-future';
export const DEFAULT_RESUMO_CHART_FUTURE = true;

export function loadResumoChartFuture(): boolean {
  return loadStoredBoolean(RESUMO_CHART_FUTURE_KEY, DEFAULT_RESUMO_CHART_FUTURE);
}

export function saveResumoChartFuture(value: boolean): void {
  saveStoredBoolean(RESUMO_CHART_FUTURE_KEY, value);
}

/** Mostrar rótulos de valor nos pontos/barras. Padrão: desligado. */
export const RESUMO_CHART_VALUES_KEY = 'orcamento-familiar:resumo-chart-values';
export const DEFAULT_RESUMO_CHART_VALUES = false;

export function loadResumoChartValues(): boolean {
  return loadStoredBoolean(RESUMO_CHART_VALUES_KEY, DEFAULT_RESUMO_CHART_VALUES);
}

export function saveResumoChartValues(value: boolean): void {
  saveStoredBoolean(RESUMO_CHART_VALUES_KEY, value);
}

/** Mostrar linha tracejada com a média mensal do período visível. Padrão: desligado. */
export const RESUMO_CHART_AVERAGE_KEY = 'orcamento-familiar:resumo-chart-average';
export const DEFAULT_RESUMO_CHART_AVERAGE = false;

export function loadResumoChartAverage(): boolean {
  return loadStoredBoolean(RESUMO_CHART_AVERAGE_KEY, DEFAULT_RESUMO_CHART_AVERAGE);
}

export function saveResumoChartAverage(value: boolean): void {
  saveStoredBoolean(RESUMO_CHART_AVERAGE_KEY, value);
}

function isResumoChartColors(value: unknown): value is ResumoChartColors {
  return value === 'tema' || value === 'neon';
}

export function loadResumoChartColors(): ResumoChartColors {
  try {
    const raw = localStorage.getItem(RESUMO_CHART_COLORS_KEY);
    if (isResumoChartColors(raw)) return raw;
  } catch {
    // armazenamento indisponível — segue com o padrão
  }
  return DEFAULT_RESUMO_CHART_COLORS;
}

export function saveResumoChartColors(colors: ResumoChartColors): void {
  try {
    localStorage.setItem(RESUMO_CHART_COLORS_KEY, colors);
  } catch {
    // armazenamento indisponível — segue sem salvar
  }
}

export interface ResumoChartPalette {
  receitas: string;
  /** Tom claro da receita — a parte prevista. */
  receitasPrevisto: string;
  despesas: string;
  /** Tom claro da despesa — a parte prevista. */
  despesasPrevisto: string;
  /** Linha do saldo (combinado): cor de destaque no tema, ciano no neon. */
  saldo: string;
}

/**
 * Paleta do gráfico do Resumo.
 * - 'tema': acompanha o tema e a cor de destaque vigentes — receitas
 *   verdes e despesas rosas, como o gráfico de evolução atual do app;
 *   o saldo usa a cor de destaque.
 * - 'neon': cores fixas, independentes do tema — despesas em vermelho
 *   vivo e receitas em verde vivo; o saldo em ciano neon.
 */
export function resumoChartPalette(colors: ResumoChartColors, accent: AccentId): ResumoChartPalette {
  if (colors === 'neon') {
    return {
      receitas: '#00e676',
      receitasPrevisto: '#69f0ae',
      despesas: '#ff1744',
      despesasPrevisto: '#ff8a80',
      saldo: '#00e5ff',
    };
  }
  return {
    receitas: '#10b981',
    receitasPrevisto: '#6ee7b7',
    despesas: '#f472b6',
    despesasPrevisto: '#f9a8d4',
    saldo: ACCENTS.find((a) => a.id === accent)?.main ?? '#10b981',
  };
}

export interface ResumoMonthPoint {
  /** 'YYYY-MM'. */
  key: string;
  /** 'Fev' (mesmo ano) ou 'Fev/27' (outro ano). */
  label: string;
  year: number;
  month: number;
  receitas: number;
  receitasRealizado: number;
  receitasPrevisto: number;
  despesas: number;
  despesasRealizado: number;
  despesasPrevisto: number;
  /** Receitas − despesas do mês (realizado + previsto). */
  saldo: number;
  /** Saldo acumulado ao fim do mês (saldo inicial + tudo até aqui). */
  acumulado: number;
  /** Mês depois do atual: tudo nele é previsto. */
  isFuture: boolean;
}

function monthKey(year: number, month: number): number {
  return year * 12 + (month - 1);
}

export function keyToYearMonth(key: number): { year: number; month: number } {
  return { year: Math.floor(key / 12), month: (key % 12) + 1 };
}

/**
 * Limites do seletor de período personalizado: do primeiro mês com
 * lançamentos (ou jan/2026, sem lançamentos) até o último mês com
 * lançamentos (ou o mês atual). Transferências e ignorados ficam fora,
 * como no resto do gráfico.
 */
export function resumoChartDataBounds(state: AppState): { firstKey: number; lastKey: number } {
  const now = new Date();
  const curKey = monthKey(now.getFullYear(), now.getMonth() + 1);
  let firstKey = Number.POSITIVE_INFINITY;
  let lastKey = Number.NEGATIVE_INFINITY;
  for (const t of state.transactions) {
    if (t.type === 'transferencia' || t.ignored) continue;
    const tm = txMonth(t);
    const k = monthKey(tm.year, tm.month);
    if (k < firstKey) firstKey = k;
    if (k > lastKey) lastKey = k;
  }
  if (!Number.isFinite(firstKey)) firstKey = monthKey(2026, 1);
  if (!Number.isFinite(lastKey)) lastKey = curKey;
  return { firstKey, lastKey };
}

function lastDayISO(year: number, month: number): string {
  const d = new Date(year, month, 0); // dia 0 do mês seguinte = último dia
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * Série mensal do gráfico do Resumo. A janela começa sempre NO MÊS
 * ATUAL e vai para frente: 6 meses = atual + 5, 12 = atual + 11,
 * 24 = atual + 23, limitada ao último mês com lançamentos (parcelas
 * projetadas incluídas). Em "Tudo", do primeiro ao último mês com
 * lançamentos. No período personalizado ("Período de:"), a janela é
 * exatamente o intervalo escolhido, de um mês a outro.
 * Com includeFuture desligado, a série vai só até o mês atual e conta
 * só o realizado (pendente/atrasado fica fora, inclusive do acumulado).
 * Transferências e ignorados ficam fora, como no resto do app. O
 * acumulado parte do saldo inicial e soma todos os lançamentos até o
 * fim de cada mês — é o saldo acumulado real, não só o do período.
 */
export function buildResumoSeries(
  state: AppState,
  opts?: {
    includeIgnored?: boolean;
    period?: ResumoChartPeriod;
    includeFuture?: boolean;
    customRange?: ResumoChartCustomRange;
  },
): ResumoMonthPoint[] {
  const now = new Date();
  const curYear = now.getFullYear();
  const curMonth = now.getMonth() + 1;
  const curKey = monthKey(curYear, curMonth);
  const valid = state.transactions.filter(
    (t) => t.type !== 'transferencia' && (opts?.includeIgnored || !t.ignored),
  );
  const includeFuture = opts?.includeFuture ?? true;
  // Último mês com lançamentos (nunca antes do mês atual). Sem os meses
  // futuros, a série termina no mês atual.
  let lastKey = curKey;
  if (includeFuture) {
    for (const t of valid) {
      const tm = txMonth(t);
      const k = monthKey(tm.year, tm.month);
      if (k > lastKey) lastKey = k;
    }
  }
  const period = opts?.period ?? DEFAULT_RESUMO_CHART_PERIOD;
  const customRange = opts?.customRange;
  // Janela do gráfico: no período personalizado, exatamente o intervalo
  // escolhido ("De" a "Até"); nos períodos fixos, começa NO MÊS ATUAL
  // e vai para frente (6 = atual + 5, 12 = atual + 11, 24 = atual + 23),
  // limitada ao último mês com lançamentos; em "Tudo", do primeiro ao
  // último mês com lançamentos.
  let startKey: number;
  let endKey: number;
  if (period === 'personalizado' && customRange) {
    startKey = monthKeyFromISO(customRange.from);
    endKey = monthKeyFromISO(customRange.to);
    if (startKey > endKey) [startKey, endKey] = [endKey, startKey];
    // Sem os meses futuros, a série termina no mês atual.
    if (!includeFuture) endKey = Math.min(endKey, curKey);
    if (startKey > endKey) startKey = endKey;
  } else if (period === 'tudo') {
    // Primeiro mês com lançamentos (ou o mês atual, sem lançamentos).
    let firstKey = curKey;
    for (const t of valid) {
      const tm = txMonth(t);
      const k = monthKey(tm.year, tm.month);
      if (k < firstKey) firstKey = k;
    }
    startKey = firstKey;
    endKey = lastKey;
  } else {
    const fixed: ResumoChartPeriod =
      period === 'personalizado' ? DEFAULT_RESUMO_CHART_PERIOD : period;
    startKey = curKey;
    endKey = Math.min(curKey + Number(fixed) - 1, lastKey);
  }
  const sorted = [...valid].sort((a, b) => a.date.localeCompare(b.date));
  const points: ResumoMonthPoint[] = [];
  for (let k = startKey; k <= endKey; k++) {
    const { year, month } = keyToYearMonth(k);
    let receitasRealizado = 0;
    let receitasPrevisto = 0;
    let despesasRealizado = 0;
    let despesasPrevisto = 0;
    let acumulado = state.openingBalance;
    const end = lastDayISO(year, month);
    for (const t of sorted) {
      if (t.date > end) break;
      const realizado = t.status === 'pago';
      // Sem os meses futuros, só o realizado conta (nem no acumulado).
      if (!includeFuture && !realizado) continue;
      acumulado += t.type === 'receita' ? t.amount : -t.amount;
      const tm = txMonth(t);
      if (tm.year !== year || tm.month !== month) continue;
      if (t.type === 'receita') {
        if (realizado) receitasRealizado += t.amount;
        else receitasPrevisto += t.amount;
      } else {
        if (realizado) despesasRealizado += t.amount;
        else despesasPrevisto += t.amount;
      }
    }
    const receitas = receitasRealizado + receitasPrevisto;
    const despesas = despesasRealizado + despesasPrevisto;
    points.push({
      key: `${year}-${String(month).padStart(2, '0')}`,
      label:
        year === curYear ? MONTHS_SHORT[month - 1] : `${MONTHS_SHORT[month - 1]}/${String(year).slice(2)}`,
      year,
      month,
      receitas,
      receitasRealizado,
      receitasPrevisto,
      despesas,
      despesasRealizado,
      despesasPrevisto,
      saldo: receitas - despesas,
      acumulado,
      isFuture: k > curKey,
    });
  }
  return points;
}

/** Rótulo "Período de: mmm/aaaa a mmm/aaaa" da janela visível do gráfico. */
export function formatResumoPeriodRange(points: ResumoMonthPoint[]): string {
  if (points.length === 0) return 'Período de: —';
  const first = points[0];
  const last = points[points.length - 1];
  const fmt = (p: ResumoMonthPoint) => `${MONTHS_SHORT[p.month - 1].toLowerCase()}/${p.year}`;
  return `Período de: ${fmt(first)} a ${fmt(last)}`;
}
