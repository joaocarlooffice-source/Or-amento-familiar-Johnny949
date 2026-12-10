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

function keyToYearMonth(key: number): { year: number; month: number } {
  return { year: Math.floor(key / 12), month: (key % 12) + 1 };
}

function lastDayISO(year: number, month: number): string {
  const d = new Date(year, month, 0); // dia 0 do mês seguinte = último dia
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * Série mensal do gráfico do Resumo: do mês atual 3 meses para trás até
 * o último mês com lançamentos (parcelas projetadas incluídas), no
 * máximo 12 meses no total. Transferências e ignorados ficam fora, como
 * no resto do app. O acumulado parte do saldo inicial e soma todos os
 * lançamentos até o fim de cada mês — é o saldo acumulado real, não só
 * o do período.
 */
export function buildResumoSeries(
  state: AppState,
  opts?: { includeIgnored?: boolean },
): ResumoMonthPoint[] {
  const now = new Date();
  const curYear = now.getFullYear();
  const curMonth = now.getMonth() + 1;
  const curKey = monthKey(curYear, curMonth);
  const valid = state.transactions.filter(
    (t) => t.type !== 'transferencia' && (opts?.includeIgnored || !t.ignored),
  );
  // Último mês com lançamentos (nunca antes do mês atual).
  let lastKey = curKey;
  for (const t of valid) {
    const tm = txMonth(t);
    const k = monthKey(tm.year, tm.month);
    if (k > lastKey) lastKey = k;
  }
  let startKey = curKey - 3;
  if (lastKey - startKey + 1 > 12) startKey = lastKey - 11;
  const sorted = [...valid].sort((a, b) => a.date.localeCompare(b.date));
  const points: ResumoMonthPoint[] = [];
  for (let k = startKey; k <= lastKey; k++) {
    const { year, month } = keyToYearMonth(k);
    let receitasRealizado = 0;
    let receitasPrevisto = 0;
    let despesasRealizado = 0;
    let despesasPrevisto = 0;
    let acumulado = state.openingBalance;
    const end = lastDayISO(year, month);
    for (const t of sorted) {
      if (t.date > end) break;
      acumulado += t.type === 'receita' ? t.amount : -t.amount;
      const tm = txMonth(t);
      if (tm.year !== year || tm.month !== month) continue;
      const realizado = t.status === 'pago';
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
