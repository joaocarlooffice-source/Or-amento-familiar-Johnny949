import { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  LineChart,
  Pie,
  PieChart,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowRight,
  ChartPie,
  Download,
  GitCompare,
  HeartPulse,
  Info,
  ListChecks,
  Receipt,
  Table as TableIcon,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { useApp } from '../store/AppContext';
import { MONTHS_PT } from '../types';
import { formatBRL, formatBRLShort } from '../lib/format';
import {
  ALL_CATEGORIES,
  ALL_TAGS,
  accountEvolutionSeries,
  accountLabel,
  bucketRange,
  buildSeries,
  byAccountSeries,
  byCategorySeries,
  bySubcategorySeries,
  comparePeriods,
  dayBuckets,
  financialHealth,
  fixedVsInstallments,
  periodMonths,
  periodTotals,
  reportsToCSV,
  resolveChartType,
  weeklyComparison,
  type AccountFilter,
  type ChartType,
  type Metric,
  type OwnerFilter,
  type ReferenceDate,
  type SeriesPoint,
  type StatusFilter,
  type TxTypeFilter,
} from '../lib/graficos';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { Modal } from '../components/ui/Modal';
import { Money } from '../components/ui/Money';
import { AppSelect } from '../components/ui/Select';

// Cores semânticas já usadas no Dashboard: verde = receita, rosa = despesa.
// Saldo e saldo acumulado usam a cor de destaque do tema (var(--accent)).
const RECEITA_COLOR = '#10b981';
const DESPESA_COLOR = '#f472b6';
const ACCENT_COLOR = 'var(--accent)';
const COMPARISON_PREV_COLOR = '#94a3b8';

const CHART_TYPE_LABEL: Record<ChartType, string> = {
  barras: 'Barras',
  linha: 'Linha',
  area: 'Área',
  rosca: 'Rosca',
  pizza: 'Pizza',
};

const METRIC_LABEL: Record<Metric, string> = {
  receitas: 'Receitas',
  despesas: 'Despesas',
  saldo: 'Saldo',
  fluxo: 'Fluxo de caixa',
  categoria: 'Por categoria',
  subcategoria: 'Por subcategoria',
  conta: 'Por conta',
  acumulado: 'Evolução acumulada',
  patrimonio: 'Evolução por conta',
  fixasParceladas: 'Fixas x Parceladas',
};

/** O que cada métrica mostra (exibido abaixo do título do gráfico). */
const METRIC_DESCRIPTION: Record<Metric, string> = {
  receitas: 'Receitas por mês no período.',
  despesas: 'Despesas por mês no período.',
  saldo: 'Receitas menos despesas em cada mês do período.',
  fluxo: 'Entradas, saídas e saldo em cada mês — o fluxo de caixa do período.',
  categoria: 'Despesas do período agrupadas por categoria (concentração dos gastos).',
  subcategoria: 'Despesas do período agrupadas por subcategoria (concentração dos gastos).',
  conta: 'Despesas do período agrupadas por conta ou cartão.',
  acumulado: 'Saldo acumulado ao fim de cada mês (saldo inicial + lançamentos até ali).',
  patrimonio:
    'Saldo acumulado por conta/cartão ao longo dos meses. Parte de zero por conta — o app não guarda saldo inicial por conta.',
  fixasParceladas:
    'Despesas do período divididas em fixas, parceladas e outras (eventuais/cartão à vista).',
};

const OWNER_LABEL: Record<OwnerFilter, string> = {
  todos: 'Todos os titulares',
  eu: 'Eu',
  conjuge: 'Cônjuge',
  casal: 'Casal',
};

const PERIOD_OPTIONS = [3, 6, 12] as const;
type Period = (typeof PERIOD_OPTIONS)[number];
type Granularity = 'mensal' | 'diaria';

const HEALTH_TONE: { min: number; label: string; className: string }[] = [
  { min: 80, label: 'Ótima', className: 'text-emerald-600 dark:text-emerald-400' },
  { min: 60, label: 'Boa', className: 'text-emerald-600 dark:text-emerald-400' },
  { min: 40, label: 'Atenção', className: 'text-amber-600 dark:text-amber-400' },
  { min: 0, label: 'Crítica', className: 'text-rose-600 dark:text-rose-400' },
];

function downloadCSV(filename: string, content: string) {
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function Graficos() {
  const { state, setPage } = useApp();
  const [chartType, setChartType] = useState<ChartType>('barras');
  const [metric, setMetric] = useState<Metric>('despesas');
  const [period, setPeriod] = useState<Period>(6);
  const [granularity, setGranularity] = useState<Granularity>('mensal');
  const [owner, setOwner] = useState<OwnerFilter>('todos');
  const [categoryId, setCategoryId] = useState<string>(ALL_CATEGORIES);
  const [txType, setTxType] = useState<TxTypeFilter>('todos');
  const [status, setStatus] = useState<StatusFilter>('todas');
  const [account, setAccount] = useState<AccountFilter>('todas');
  const [tag, setTag] = useState<string>(ALL_TAGS);
  const [compare, setCompare] = useState(false);
  // Data de referência: define por qual data os valores são agrupados
  // (Lançamento = createdAt, Vencimento = date, Efetivação = date só dos
  // pagos — o modelo não tem data de efetivação; ver lib/graficos.ts).
  // Vale SÓ para os Gráficos — Receitas/Despesas são de outra frente.
  const [referenceDate, setReferenceDate] = useState<ReferenceDate>('vencimento');
  // Categorias excluídas do gráfico (modal "Categorias do gráfico"):
  // vivem só nesta sessão — estado local da página, sem persistência.
  const [excludedCategories, setExcludedCategories] = useState<string[]>([]);
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [draftExcluded, setDraftExcluded] = useState<string[]>([]);

  // Filtros combináveis (E): titular, categoria, tipo, situação, conta e tag.
  const filters = useMemo(
    () => ({
      owner,
      categoryId,
      status,
      txType,
      account,
      tag,
      referenceDate,
      excludedCategoryIds: excludedCategories,
    }),
    [owner, categoryId, status, txType, account, tag, referenceDate, excludedCategories],
  );

  const months = useMemo(() => periodMonths(period), [period]);
  // Granularidade diária: últimos 30 dias (a evolução diária é o zoom do
  // mês atual; o período em meses só vale para a granularidade mensal).
  const buckets = useMemo(
    () => (granularity === 'mensal' ? months : dayBuckets(30)),
    [granularity, months],
  );
  const range = useMemo(() => bucketRange(buckets), [buckets]);
  const series = useMemo(() => buildSeries(state, buckets, filters), [state, buckets, filters]);
  const byCategory = useMemo(() => byCategorySeries(state, range, filters), [state, range, filters]);
  const bySubcategory = useMemo(
    () => bySubcategorySeries(state, range, filters),
    [state, range, filters],
  );
  const byAccount = useMemo(() => byAccountSeries(state, range, filters), [state, range, filters]);
  const totals = useMemo(() => periodTotals(series), [series]);
  const evolution = useMemo(
    () => (metric === 'patrimonio' ? accountEvolutionSeries(state, months, filters) : null),
    [metric, state, months, filters],
  );

  // Evolução semanal do mês atual (sempre o mês corrente, independente do
  // período em meses): área do mês atual + linha do mês anterior.
  const now = useMemo(() => new Date(), []);
  const weekly = useMemo(
    () => weeklyComparison(state, now.getFullYear(), now.getMonth() + 1, filters, now),
    [state, filters, now],
  );
  // Rosca "Fixas x Parceladas" (só calculada quando a métrica está ativa).
  const fixasParceladas = useMemo(
    () => (metric === 'fixasParceladas' ? fixedVsInstallments(state, range, filters) : null),
    [metric, state, range, filters],
  );

  // ── Tipo × métrica ──────────────────────────────────────────────────
  // Rosca/Pizza só valem para composição (por categoria, por subcategoria,
  // por conta); se o usuário escolher Rosca com "Evolução acumulada" (ou
  // outra métrica de evolução), o gráfico cai para Barras e o aviso abaixo
  // aparece. Linha/Área com composição caem para Barras pelo mesmo motivo.
  const resolved = useMemo(() => resolveChartType(chartType, metric), [chartType, metric]);
  const effectiveType = resolved.effective;

  const composition =
    metric === 'categoria'
      ? byCategory
      : metric === 'subcategoria'
        ? bySubcategory
        : metric === 'conta'
          ? byAccount
          : metric === 'fixasParceladas' && fixasParceladas
            ? [
                { id: 'fixas', name: 'Fixas', color: ACCENT_COLOR, total: fixasParceladas.fixas },
                { id: 'parceladas', name: 'Parceladas', color: DESPESA_COLOR, total: fixasParceladas.parceladas },
                { id: 'outras', name: 'Outras', color: '#94a3b8', total: fixasParceladas.outras },
              ].filter((s) => s.total > 0)
            : null;
  const compositionTotal = composition?.reduce((s, c) => s + c.total, 0) ?? 0;
  const hasData =
    series.some((p) => p.receitas > 0 || p.despesas > 0) ||
    (composition?.length ?? 0) > 0 ||
    (evolution?.accounts.length ?? 0) > 0;

  // Saúde financeira: sempre sobre os meses do período (mesmo na visão diária).
  const health = useMemo(() => financialHealth(state, months, filters), [state, months, filters]);
  const healthTone =
    health.score === null ? null : HEALTH_TONE.find((t) => health.score !== null && health.score >= t.min);
  const radarData = health.pillars
    .filter((p) => p.value !== null)
    .map((p) => ({ pilar: p.label, valor: p.value as number }));

  // Comparativo: só na granularidade mensal (período A vs. os N meses
  // imediatamente anteriores, mesmos filtros).
  const comparison = useMemo(
    () => (compare && granularity === 'mensal' ? comparePeriods(state, months, filters) : null),
    [compare, granularity, state, months, filters],
  );

  const categoryOptions = useMemo(
    () => [
      { value: ALL_CATEGORIES, label: 'Todas as categorias' },
      ...state.categories.filter((c) => !c.archived).map((c) => ({ value: c.id, label: c.name })),
    ],
    [state.categories],
  );

  const tagOptions = useMemo(() => {
    const tags = [...new Set(state.transactions.flatMap((t) => t.tags ?? []))].sort((a, b) =>
      a.localeCompare(b, 'pt-BR'),
    );
    return [{ value: ALL_TAGS, label: 'Todas as tags' }, ...tags.map((t) => ({ value: t, label: t }))];
  }, [state.transactions]);

  const accountOptions = useMemo(
    () => [
      {
        label: 'Contas',
        options: [
          { value: 'todas', label: 'Todas as contas' },
          { value: 'dinheiro', label: 'Dinheiro' },
          { value: 'conta-corrente', label: 'Conta corrente' },
          { value: 'pix', label: 'Pix' },
          { value: 'sem-conta', label: 'Sem conta' },
        ],
      },
      {
        label: 'Cartões',
        options: state.cards.map((c) => ({ value: `cartao:${c.id}`, label: c.name })),
      },
    ],
    [state.cards],
  );

  const chartTitle = `${METRIC_LABEL[metric]} · ${
    granularity === 'mensal' ? `últimos ${period} meses` : 'últimos 30 dias'
  }`;

  const handleExportCSV = () => {
    const now = new Date();
    const stamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    downloadCSV(`relatorios-${stamp}.csv`, reportsToCSV(series, totals));
  };

  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-5">
      {/* ── Cabeçalho ─────────────────────────────────────────── */}
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Gráficos e Relatórios</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Evolução do orçamento no período, com os filtros aplicados também à tabela de relatórios.
        </p>
      </div>

      {/* ── Controles ─────────────────────────────────────────── */}
      <Card className="p-4 sm:p-5">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label htmlFor="grafico-tipo" className="mb-1.5 block text-xs font-semibold text-slate-500 dark:text-zinc-400">
              Tipo de gráfico
            </label>
            <AppSelect
              id="grafico-tipo"
              label="Tipo de gráfico"
              value={chartType}
              onChange={(v) => setChartType(v as ChartType)}
              options={(Object.keys(CHART_TYPE_LABEL) as ChartType[]).map((t) => ({
                value: t,
                label: CHART_TYPE_LABEL[t],
              }))}
            />
          </div>
          <div>
            <label htmlFor="grafico-metrica" className="mb-1.5 block text-xs font-semibold text-slate-500 dark:text-zinc-400">
              Métrica
            </label>
            <AppSelect
              id="grafico-metrica"
              label="Métrica"
              value={metric}
              onChange={(v) => setMetric(v as Metric)}
              options={(Object.keys(METRIC_LABEL) as Metric[]).map((m) => ({
                value: m,
                label: METRIC_LABEL[m],
              }))}
            />
          </div>
          <div>
            <span className="mb-1.5 block text-xs font-semibold text-slate-500 dark:text-zinc-400">
              Período
            </span>
            <div className="flex rounded-xl border border-slate-200 bg-white p-1 dark:border-zinc-700 dark:bg-zinc-900">
              {PERIOD_OPTIONS.map((p) => (
                <button
                  key={p}
                  type="button"
                  disabled={granularity === 'diaria'}
                  onClick={() => setPeriod(p)}
                  aria-pressed={period === p}
                  className={`flex-1 rounded-lg px-2 py-2 text-sm font-semibold transition ${
                    period === p
                      ? 'bg-accent text-white'
                      : 'text-slate-600 hover:bg-slate-100 dark:text-zinc-300 dark:hover:bg-zinc-800'
                  } ${granularity === 'diaria' ? 'opacity-40' : ''}`}
                >
                  {p} meses
                </button>
              ))}
            </div>
          </div>
          <div>
            <span className="mb-1.5 block text-xs font-semibold text-slate-500 dark:text-zinc-400">
              Granularidade
            </span>
            <div className="flex rounded-xl border border-slate-200 bg-white p-1 dark:border-zinc-700 dark:bg-zinc-900">
              {(
                [
                  { value: 'mensal', label: 'Mensal' },
                  { value: 'diaria', label: 'Diária (30 dias)' },
                ] as const
              ).map((g) => (
                <button
                  key={g.value}
                  type="button"
                  onClick={() => setGranularity(g.value)}
                  aria-pressed={granularity === g.value}
                  className={`flex-1 rounded-lg px-2 py-2 text-sm font-semibold transition ${
                    granularity === g.value
                      ? 'bg-accent text-white'
                      : 'text-slate-600 hover:bg-slate-100 dark:text-zinc-300 dark:hover:bg-zinc-800'
                  }`}
                >
                  {g.label}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label htmlFor="grafico-titular" className="mb-1.5 block text-xs font-semibold text-slate-500 dark:text-zinc-400">
              Titular
            </label>
            <AppSelect
              id="grafico-titular"
              label="Titular"
              value={owner}
              onChange={(v) => setOwner(v as OwnerFilter)}
              options={(Object.keys(OWNER_LABEL) as OwnerFilter[]).map((o) => ({
                value: o,
                label: OWNER_LABEL[o],
              }))}
            />
          </div>
          <div>
            <label htmlFor="grafico-categoria" className="mb-1.5 block text-xs font-semibold text-slate-500 dark:text-zinc-400">
              Categoria
            </label>
            <AppSelect
              id="grafico-categoria"
              label="Categoria"
              value={categoryId}
              onChange={setCategoryId}
              options={categoryOptions}
            />
          </div>
          <div>
            <label htmlFor="grafico-tipo-lanc" className="mb-1.5 block text-xs font-semibold text-slate-500 dark:text-zinc-400">
              Tipo de lançamento
            </label>
            <AppSelect
              id="grafico-tipo-lanc"
              label="Tipo de lançamento"
              value={txType}
              onChange={(v) => setTxType(v as TxTypeFilter)}
              options={[
                { value: 'todos', label: 'Receitas e despesas' },
                { value: 'receita', label: 'Somente receitas' },
                { value: 'despesa', label: 'Somente despesas' },
              ]}
            />
            <p className="mt-1 text-[11px] text-slate-400">
              Transferências nunca entram nos totais.
            </p>
          </div>
          <div>
            <label htmlFor="grafico-status" className="mb-1.5 block text-xs font-semibold text-slate-500 dark:text-zinc-400">
              Situação
            </label>
            <AppSelect
              id="grafico-status"
              label="Situação"
              value={status}
              onChange={(v) => setStatus(v as StatusFilter)}
              options={[
                { value: 'todas', label: 'Todas as situações' },
                { value: 'efetivadas', label: 'Somente efetivadas' },
                { value: 'pendente', label: 'Somente pendentes' },
                { value: 'atrasado', label: 'Somente atrasadas' },
              ]}
            />
            <p className="mt-1 text-[11px] text-slate-400">
              Efetivadas = lançamentos com status Pago. Ignorados ficam sempre fora.
            </p>
          </div>
          <div>
            <label htmlFor="grafico-conta" className="mb-1.5 block text-xs font-semibold text-slate-500 dark:text-zinc-400">
              Conta / cartão
            </label>
            <AppSelect
              id="grafico-conta"
              label="Conta ou cartão"
              value={account}
              onChange={(v) => setAccount(v as AccountFilter)}
              options={accountOptions}
            />
          </div>
          <div>
            <label htmlFor="grafico-tag" className="mb-1.5 block text-xs font-semibold text-slate-500 dark:text-zinc-400">
              Tag
            </label>
            <AppSelect
              id="grafico-tag"
              label="Tag"
              value={tag}
              onChange={setTag}
              options={tagOptions}
            />
          </div>
          <div>
            <label htmlFor="grafico-data-ref" className="mb-1.5 block text-xs font-semibold text-slate-500 dark:text-zinc-400">
              Data de referência
            </label>
            <AppSelect
              id="grafico-data-ref"
              label="Data de referência"
              value={referenceDate}
              onChange={(v) => setReferenceDate(v as ReferenceDate)}
              options={[
                { value: 'lancamento', label: 'Lançamento' },
                { value: 'vencimento', label: 'Vencimento' },
                { value: 'efetivacao', label: 'Efetivação' },
              ]}
            />
            <p className="mt-1 text-[11px] text-slate-400">
              {referenceDate === 'efetivacao'
                ? 'Efetivação usa a data de vencimento só dos lançamentos pagos — o app não registra a data em que o dinheiro de fato saiu/entrou.'
                : referenceDate === 'lancamento'
                  ? 'Agrupa pela data em que o lançamento foi registrado.'
                  : 'Agrupa pela data de vencimento/competência do lançamento.'}
            </p>
          </div>
          <div>
            <span className="mb-1.5 block text-xs font-semibold text-slate-500 dark:text-zinc-400">
              Categorias do gráfico
            </span>
            <button
              type="button"
              onClick={() => {
                setDraftExcluded(excludedCategories);
                setCatModalOpen(true);
              }}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold text-slate-600 transition hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              <ListChecks className="h-4 w-4" />
              {excludedCategories.length === 0
                ? 'Todas as categorias'
                : `${state.categories.filter((c) => !c.archived).length - excludedCategories.length} de ${state.categories.filter((c) => !c.archived).length} categorias`}
            </button>
            <p className="mt-1 text-[11px] text-slate-400">
              A escolha vale só nesta sessão — ao sair da página, volta tudo.
            </p>
          </div>
          <div>
            <span className="mb-1.5 block text-xs font-semibold text-slate-500 dark:text-zinc-400">
              Comparativo
            </span>
            <button
              type="button"
              onClick={() => setCompare((c) => !c)}
              aria-pressed={compare}
              disabled={granularity === 'diaria'}
              className={`flex w-full items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-semibold transition ${
                compare
                  ? 'border-accent bg-accent-soft text-accent'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800'
              } ${granularity === 'diaria' ? 'opacity-40' : ''}`}
            >
              <GitCompare className="h-4 w-4" />
              Comparar com o período anterior
            </button>
            {granularity === 'diaria' && (
              <p className="mt-1 text-[11px] text-slate-400">
                O comparativo só vale para a granularidade mensal.
              </p>
            )}
          </div>
        </div>
      </Card>

      {/* ── Aviso de tipo × métrica inválido ──────────────────── */}
      {resolved.fallback && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
          <Info className="mt-0.5 h-4 w-4 shrink-0" />
          <p>
            {resolved.reason} Mostrando <strong>Barras</strong> no lugar de{' '}
            <strong>{CHART_TYPE_LABEL[chartType]}</strong>.
          </p>
        </div>
      )}

      {/* ── Resumo do período ─────────────────────────────────── */}
      <div className="grid grid-cols-3 gap-3">
        <Card className="p-3 sm:p-4">
          <p className="flex items-center gap-1 text-xs font-medium text-slate-500 dark:text-zinc-400">
            <TrendingUp className="h-3.5 w-3.5 text-emerald-500" /> Receitas
          </p>
          <p className="mt-1 truncate text-base font-bold text-emerald-600 tabular-nums sm:text-lg dark:text-emerald-400">
            <Money value={totals.receitas} />
          </p>
        </Card>
        <Card className="p-3 sm:p-4">
          <p className="flex items-center gap-1 text-xs font-medium text-slate-500 dark:text-zinc-400">
            <TrendingDown className="h-3.5 w-3.5 text-rose-500" /> Despesas
          </p>
          <p className="mt-1 truncate text-base font-bold text-rose-600 tabular-nums sm:text-lg dark:text-rose-400">
            <Money value={totals.despesas} />
          </p>
        </Card>
        <Card className="p-3 sm:p-4">
          <p className="flex items-center gap-1 text-xs font-medium text-slate-500 dark:text-zinc-400">
            <Wallet className="h-3.5 w-3.5 text-slate-400" /> Saldo
          </p>
          <p
            className={`mt-1 truncate text-base font-bold tabular-nums sm:text-lg ${
              totals.saldo >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
            }`}
          >
            <Money value={totals.saldo} />
          </p>
        </Card>
      </div>

      {/* ── Gráfico ───────────────────────────────────────────── */}
      <Card className="p-4 rounded-3xl sm:p-5">
        <h2 className="font-semibold text-slate-900 dark:text-white">{chartTitle}</h2>
        <p className="text-xs text-slate-500 dark:text-slate-400">{METRIC_DESCRIPTION[metric]}</p>

        {!hasData ? (
          <div className="py-4">
            <EmptyState
              icon={ChartPie}
              title="Sem lançamentos no período"
              description="Nenhum lançamento com os filtros atuais no período. Ajuste o período ou os filtros, ou registre um lançamento."
            />
          </div>
        ) : composition ? (
          <CompositionChart type={effectiveType} data={composition} total={compositionTotal} />
        ) : metric === 'patrimonio' && evolution ? (
          <AccountEvolutionChart type={effectiveType} rows={evolution.rows} accounts={evolution.accounts} />
        ) : (
          <TimeSeriesChart type={effectiveType} metric={metric} data={series} />
        )}
      </Card>

      {/* ── Evolução semanal ────────────────────────────────────────────
          Área por semana do mês atual (01–06, 07–13, 14–20, 21–27,
          28–31) com linha das mesmas semanas do mês anterior. A frase
          compara a semana atual com a anterior — ou o mês com o anterior
          quando a semana atual é a primeira. O botão Ver abre a lista de
          lançamentos (a página Lançamentos é de outra frente e não recebe
          filtro por período — abre sem filtro, mesmo precedente do
          "Ver em Lançamentos" do Calendário). */}
      <Card className="p-4 rounded-3xl sm:p-5">
        <h2 className="font-semibold text-slate-900 dark:text-white">
          Evolução semanal · {MONTHS_PT[now.getMonth()]} de {now.getFullYear()}
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Despesas por semana do mês, comparadas com as mesmas semanas do mês anterior.
        </p>

        {weekly.currentMonthTotal === 0 && weekly.previousMonthTotal === 0 ? (
          <div className="py-4">
            <EmptyState
              icon={ChartPie}
              title="Sem despesas neste mês nem no anterior"
              description="Nenhuma despesa com os filtros atuais nas semanas deste mês ou do mês anterior."
            />
          </div>
        ) : (
          <div className="mt-4 h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={weekly.weeks} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.25} vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#94a3b8' }} tickLine={false} axisLine={false} />
                <YAxis
                  tick={{ fontSize: 12, fill: '#94a3b8' }}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(v: number) => formatBRLShort(v)}
                  width={80}
                />
                <Tooltip formatter={(value) => formatBRL(Number(value))} />
                <Area
                  type="monotone"
                  dataKey="atual"
                  name="Este mês"
                  stroke={DESPESA_COLOR}
                  fill={DESPESA_COLOR}
                  fillOpacity={0.25}
                  strokeWidth={2.5}
                  dot={false}
                />
                <Line
                  type="monotone"
                  dataKey="anterior"
                  name="Mês anterior"
                  stroke={COMPARISON_PREV_COLOR}
                  strokeWidth={2.5}
                  strokeDasharray="6 4"
                  dot={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        )}

        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-slate-700 dark:text-zinc-200">
            {weekly.phrase.direction === 'igual' ? (
              weekly.phrase.scope === 'semana' ? (
                'Você gastou o mesmo que na semana anterior.'
              ) : (
                'Você gastou o mesmo que no mês anterior.'
              )
            ) : (
              <>
                Você gastou{' '}
                <Money value={weekly.phrase.diff} className="font-bold text-slate-900 dark:text-white" />{' '}
                a {weekly.phrase.direction} que{' '}
                {weekly.phrase.scope === 'semana' ? 'na semana anterior' : 'no mês anterior'}.
              </>
            )}
          </p>
          <button
            type="button"
            onClick={() => setPage('lancamentos')}
            className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-3.5 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-accent-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            Ver
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
        <p className="mt-2 text-[11px] text-slate-400">
          Semana atual: {weekly.currentWeekIndex !== null ? weekly.weeks[weekly.currentWeekIndex]?.label : '—'}
          {' · '}Este mês: <Money value={weekly.currentMonthTotal} className="font-semibold" />
          {' · '}Mês anterior: <Money value={weekly.previousMonthTotal} className="font-semibold" />
        </p>
      </Card>

      {/* ── Saúde Financeira ────────────────────────────────────
          Nota 0–100 = média simples dos pilares com dados no período.
          Fórmulas (só dados existentes, nada inventado):
          - Renda comprometida: despesas/receitas — ≤70% → 100; ≤90% → 70;
            ≤100% → 40; >100% → 0.
          - Reserva: total em metas / despesa média mensal — ≥6 meses → 100;
            ≥3 → 75; ≥1 → 50; >0 → 25; 0 → 0.
          - Dentro do teto: média de min(1, planejado/realizado) nas
            categorias com teto mensal.
          - Meses no azul: % dos meses do período com saldo ≥ 0. */}
      <Card className="p-4 rounded-3xl sm:p-5">
        <div className="flex items-center gap-2">
          <HeartPulse className="h-5 w-5 text-slate-400" />
          <div>
            <h2 className="font-semibold text-slate-900 dark:text-white">Saúde Financeira</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Nota de 0 a 100 sobre os últimos {period} meses — média dos pilares com dados.
            </p>
          </div>
        </div>

        {health.score === null ? (
          <div className="py-4">
            <EmptyState
              icon={HeartPulse}
              title="Sem dados suficientes"
              description="Nenhum pilar pôde ser calculado com os filtros atuais no período."
            />
          </div>
        ) : (
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col items-center justify-center">
              <p className={`text-5xl font-extrabold tabular-nums ${healthTone?.className ?? ''}`}>
                {health.score}
              </p>
              <p className="mt-1 text-sm font-semibold text-slate-700 dark:text-zinc-200">
                {healthTone?.label} · de 0 a 100
              </p>
              <div className="mt-4 h-56 w-full max-w-xs">
                <ResponsiveContainer width="100%" height="100%">
                  <RadarChart data={radarData} outerRadius="68%">
                    <PolarGrid stroke="#94a3b8" opacity={0.35} />
                    <PolarAngleAxis
                      dataKey="pilar"
                      tick={{ fontSize: 11, fill: '#94a3b8' }}
                    />
                    <PolarRadiusAxis domain={[0, 100]} tick={false} axisLine={false} />
                    <Radar
                      dataKey="valor"
                      stroke={ACCENT_COLOR}
                      fill={ACCENT_COLOR}
                      fillOpacity={0.3}
                      strokeWidth={2}
                    />
                    <Tooltip formatter={(value) => `${value} / 100`} />
                  </RadarChart>
                </ResponsiveContainer>
              </div>
            </div>
            <ul className="space-y-3 self-center">
              {health.pillars.map((p) => (
                <li key={p.id} className="rounded-2xl bg-slate-50 px-3 py-2.5 dark:bg-zinc-800/60">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                      {p.label}
                    </span>
                    <span className="shrink-0 text-sm font-bold text-slate-900 tabular-nums dark:text-white">
                      {p.value === null ? 'sem dados' : `${p.value} / 100`}
                    </span>
                  </span>
                  <span className="mt-0.5 block text-xs text-slate-500 dark:text-zinc-400">
                    {p.detail}
                  </span>
                </li>
              ))}
              <li className="px-1 text-[11px] leading-relaxed text-slate-400">
                Regras: comprometida ≤70% → 100, ≤90% → 70, ≤100% → 40, acima → 0; reserva
                ≥6 meses → 100, ≥3 → 75, ≥1 → 50, &gt;0 → 25; teto = média do
                planejado/realizado; meses no azul = % de meses com saldo positivo.
              </li>
            </ul>
          </div>
        )}
      </Card>

      {/* ── Comparativo entre períodos ─────────────────────────── */}
      {comparison && (
        <Card className="p-4 rounded-3xl sm:p-5">
          <div className="flex items-center gap-2">
            <GitCompare className="h-5 w-5 text-slate-400" />
            <div>
              <h2 className="font-semibold text-slate-900 dark:text-white">Comparativo de períodos</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Período atual ({months[0].label}–{months[months.length - 1].label} {months[months.length - 1].year})
                vs. os {period} meses anteriores, com os mesmos filtros.
              </p>
            </div>
          </div>

          <div className="mt-4 h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={[
                  { item: 'Receitas', Atual: comparison.receitasA, Anterior: comparison.receitasB },
                  { item: 'Despesas', Atual: comparison.despesasA, Anterior: comparison.despesasB },
                  { item: 'Saldo', Atual: comparison.saldoA, Anterior: comparison.saldoB },
                ]}
                margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.25} vertical={false} />
                <XAxis dataKey="item" tick={{ fontSize: 12, fill: '#94a3b8' }} tickLine={false} axisLine={false} />
                <YAxis
                  tick={{ fontSize: 12, fill: '#94a3b8' }}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(v: number) => formatBRLShort(v)}
                  width={80}
                />
                <Tooltip formatter={(value) => formatBRL(Number(value))} />
                <Bar dataKey="Atual" fill={ACCENT_COLOR} radius={[4, 4, 0, 0]} />
                <Bar dataKey="Anterior" fill={COMPARISON_PREV_COLOR} radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[28rem] text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-400 dark:border-zinc-800">
                  <th className="py-2 pr-2 font-semibold">Item</th>
                  <th className="py-2 pr-2 text-right font-semibold">Período atual</th>
                  <th className="py-2 pr-2 text-right font-semibold">Anterior</th>
                  <th className="py-2 pr-2 text-right font-semibold">Variação</th>
                  <th className="py-2 text-right font-semibold">Variação %</th>
                </tr>
              </thead>
              <tbody>
                {(
                  [
                    { label: 'Receitas', a: comparison.receitasA, b: comparison.receitasB, v: comparison.variacaoReceitas, pct: comparison.pctReceitas, goodWhenUp: true },
                    { label: 'Despesas', a: comparison.despesasA, b: comparison.despesasB, v: comparison.variacaoDespesas, pct: comparison.pctDespesas, goodWhenUp: false },
                    { label: 'Saldo', a: comparison.saldoA, b: comparison.saldoB, v: comparison.variacaoSaldo, pct: comparison.pctSaldo, goodWhenUp: true },
                  ] as const
                ).map((row) => {
                  const good = row.v === 0 ? null : row.goodWhenUp ? row.v > 0 : row.v < 0;
                  return (
                    <tr key={row.label} className="border-b border-slate-100 last:border-0 dark:border-zinc-800/70">
                      <td className="py-2.5 pr-2 font-medium text-slate-800 dark:text-slate-100">{row.label}</td>
                      <td className="py-2.5 pr-2 text-right font-bold text-slate-900 tabular-nums dark:text-white">
                        <Money value={row.a} />
                      </td>
                      <td className="py-2.5 pr-2 text-right font-medium text-slate-500 tabular-nums dark:text-zinc-400">
                        <Money value={row.b} />
                      </td>
                      <td
                        className={`py-2.5 pr-2 text-right font-bold tabular-nums ${
                          good === null
                            ? 'text-slate-500 dark:text-zinc-400'
                            : good
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {row.v > 0 ? '+' : ''}
                        <Money value={row.v} />
                      </td>
                      <td className="py-2.5 text-right font-medium text-slate-500 tabular-nums dark:text-zinc-400">
                        {row.pct === null ? '—' : `${row.pct > 0 ? '+' : ''}${Math.round(row.pct)}%`}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* ── Relatórios ──────────────────────────────────────────
          Tabela resumo por mês (ou por dia, na granularidade diária) do
          período, com os MESMOS filtros do gráfico acima. Exportação em
          CSV, no mesmo padrão da exportação de lançamentos do app
          (separador ';', decimais com vírgula). XLSX fica fora. */}
      <Card className="p-4 rounded-3xl sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <TableIcon className="h-5 w-5 text-slate-400" />
            <div>
              <h2 className="font-semibold text-slate-900 dark:text-white">Relatórios</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Resumo por {granularity === 'mensal' ? 'mês' : 'dia'} — mesmos filtros do gráfico
                {account !== 'todas' ? ` · ${accountLabel(state, account)}` : ''}
                {tag !== ALL_TAGS ? ` · tag ${tag}` : ''}.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleExportCSV}
            className="flex items-center gap-1.5 rounded-xl bg-accent px-3.5 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-accent-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <Download className="h-4 w-4" />
            Exportar CSV
          </button>
        </div>

        {series.length === 0 ? (
          <div className="py-4">
            <EmptyState
              icon={Receipt}
              title="Sem meses no período"
              description="Escolha um período para ver o resumo mensal."
            />
          </div>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[30rem] text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-400 dark:border-zinc-800">
                  <th className="py-2 pr-2 font-semibold">{granularity === 'mensal' ? 'Mês' : 'Dia'}</th>
                  <th className="py-2 pr-2 text-right font-semibold">Receitas</th>
                  <th className="py-2 pr-2 text-right font-semibold">Despesas</th>
                  <th className="py-2 pr-2 text-right font-semibold">Saldo</th>
                  <th className="py-2 text-right font-semibold">Saldo acumulado</th>
                </tr>
              </thead>
              <tbody>
                {series.map((p) => (
                  <tr
                    key={p.key}
                    className="border-b border-slate-100 last:border-0 dark:border-zinc-800/70"
                  >
                    <td className="py-2.5 pr-2 font-medium text-slate-800 dark:text-slate-100">
                      {granularity === 'mensal' ? `${p.label} ${p.year}` : p.label}
                    </td>
                    <td className="py-2.5 pr-2 text-right font-medium text-emerald-600 tabular-nums dark:text-emerald-400">
                      <Money value={p.receitas} />
                    </td>
                    <td className="py-2.5 pr-2 text-right font-medium text-rose-600 tabular-nums dark:text-rose-400">
                      <Money value={p.despesas} />
                    </td>
                    <td
                      className={`py-2.5 pr-2 text-right font-bold tabular-nums ${
                        p.saldo >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      <Money value={p.saldo} />
                    </td>
                    <td className="py-2.5 text-right font-bold text-slate-900 tabular-nums dark:text-white">
                      <Money value={p.acumulado} />
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-slate-200 dark:border-zinc-700">
                  <td className="py-2.5 pr-2 font-bold text-slate-900 dark:text-white">Total</td>
                  <td className="py-2.5 pr-2 text-right font-bold text-emerald-600 tabular-nums dark:text-emerald-400">
                    <Money value={totals.receitas} />
                  </td>
                  <td className="py-2.5 pr-2 text-right font-bold text-rose-600 tabular-nums dark:text-rose-400">
                    <Money value={totals.despesas} />
                  </td>
                  <td
                    className={`py-2.5 pr-2 text-right font-bold tabular-nums ${
                      totals.saldo >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    <Money value={totals.saldo} />
                  </td>
                  <td className="py-2.5 text-right font-bold text-slate-900 tabular-nums dark:text-white">
                    <Money value={series[series.length - 1]?.acumulado ?? 0} />
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </Card>

      {/* ── Modal "Categorias do gráfico" ─────────────────────────────
          Checkboxes para incluir/excluir cada categoria do gráfico.
          Cancelar descarta o rascunho; Aplicar grava no estado local da
          página (só nesta sessão — não persiste em localStorage nem no
          JSON). */}
      <Modal
        open={catModalOpen}
        onClose={() => setCatModalOpen(false)}
        title="Categorias do gráfico"
      >
        <div className="space-y-4">
          <p className="text-sm leading-relaxed text-slate-600 dark:text-zinc-300">
            Desmarque as categorias que não entram no gráfico. A escolha vale só enquanto você
            estiver nesta página.
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setDraftExcluded([])}
              className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              Incluir todas
            </button>
            <button
              type="button"
              onClick={() =>
                setDraftExcluded(state.categories.filter((c) => !c.archived).map((c) => c.id))
              }
              className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              Excluir todas
            </button>
          </div>
          <ul className="max-h-80 space-y-1 overflow-y-auto rounded-xl border border-slate-100 p-1 dark:border-zinc-800">
            {state.categories
              .filter((c) => !c.archived)
              .map((c) => {
                const excluded = draftExcluded.includes(c.id);
                return (
                  <li key={c.id}>
                    <label className="flex cursor-pointer items-center gap-3 rounded-lg px-2.5 py-2.5 transition hover:bg-slate-50 dark:hover:bg-zinc-800">
                      <input
                        type="checkbox"
                        checked={!excluded}
                        onChange={() =>
                          setDraftExcluded((prev) =>
                            excluded ? prev.filter((id) => id !== c.id) : [...prev, c.id],
                          )
                        }
                        className="h-4 w-4 shrink-0 accent-[var(--accent)]"
                      />
                      <span
                        className="h-3 w-3 shrink-0 rounded-full"
                        style={{ backgroundColor: c.color }}
                        aria-hidden
                      />
                      <span className="min-w-0 flex-1 truncate text-sm font-medium text-slate-800 dark:text-zinc-100">
                        {c.name}
                      </span>
                      <span className="shrink-0 text-xs text-slate-400">
                        {c.kind === 'receita'
                          ? 'Receita'
                          : c.kind === 'fixa'
                            ? 'Fixa'
                            : c.kind === 'cartao'
                              ? 'Cartão'
                              : 'Eventual'}
                      </span>
                    </label>
                  </li>
                );
              })}
          </ul>
          <p className="text-xs text-slate-500 dark:text-zinc-400">
            {state.categories.filter((c) => !c.archived).length - draftExcluded.length} de{' '}
            {state.categories.filter((c) => !c.archived).length} categorias incluídas.
          </p>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={() => setCatModalOpen(false)}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-600 transition hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => {
                setExcludedCategories(draftExcluded);
                setCatModalOpen(false);
              }}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-accent-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              Aplicar
            </button>
          </div>
        </div>
      </Modal>
    </motion.div>
  );
}

// ── Gráfico de evolução no tempo (receitas, despesas, saldo, fluxo, acumulado) ──
function TimeSeriesChart({
  type,
  metric,
  data,
}: {
  type: ChartType;
  metric: Metric;
  data: SeriesPoint[];
}) {
  const axisProps = {
    tick: { fontSize: 12, fill: '#94a3b8' },
    tickLine: false,
    axisLine: false,
  } as const;

  const tooltipFormatter = (value: unknown) => formatBRL(Number(value));

  // Barras de saldo: verde quando positivo, rosa quando negativo.
  const saldoCells = data.map((p) => (
    <Cell key={p.key} fill={p.saldo >= 0 ? RECEITA_COLOR : DESPESA_COLOR} />
  ));

  // Fluxo de caixa: entradas + saídas + saldo na mesma visão.
  if (metric === 'fluxo') {
    if (type === 'linha') {
      return (
        <div className="mt-4 h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.25} vertical={false} />
              <XAxis dataKey="label" {...axisProps} />
              <YAxis {...axisProps} tickFormatter={(v: number) => formatBRLShort(v)} width={80} />
              <Tooltip formatter={tooltipFormatter} />
              <Line type="monotone" dataKey="receitas" name="Entradas" stroke={RECEITA_COLOR} strokeWidth={2.5} dot={false} />
              <Line type="monotone" dataKey="despesas" name="Saídas" stroke={DESPESA_COLOR} strokeWidth={2.5} dot={false} />
              <Line type="monotone" dataKey="saldo" name="Saldo" stroke={ACCENT_COLOR} strokeWidth={2.5} dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      );
    }
    if (type === 'area') {
      return (
        <div className="mt-4 h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.25} vertical={false} />
              <XAxis dataKey="label" {...axisProps} />
              <YAxis {...axisProps} tickFormatter={(v: number) => formatBRLShort(v)} width={80} />
              <Tooltip formatter={tooltipFormatter} />
              <Area type="monotone" dataKey="receitas" name="Entradas" stroke={RECEITA_COLOR} fill={RECEITA_COLOR} fillOpacity={0.2} strokeWidth={2.5} dot={false} />
              <Area type="monotone" dataKey="despesas" name="Saídas" stroke={DESPESA_COLOR} fill={DESPESA_COLOR} fillOpacity={0.2} strokeWidth={2.5} dot={false} />
              <Area type="monotone" dataKey="saldo" name="Saldo" stroke={ACCENT_COLOR} fill={ACCENT_COLOR} fillOpacity={0.15} strokeWidth={2.5} dot={false} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      );
    }
    return (
      <div className="mt-4 h-72 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.25} vertical={false} />
            <XAxis dataKey="label" {...axisProps} />
            <YAxis {...axisProps} tickFormatter={(v: number) => formatBRLShort(v)} width={80} />
            <Tooltip formatter={tooltipFormatter} />
            <Bar dataKey="receitas" name="Entradas" fill={RECEITA_COLOR} radius={[4, 4, 0, 0]} />
            <Bar dataKey="despesas" name="Saídas" fill={DESPESA_COLOR} radius={[4, 4, 0, 0]} />
            <Line type="monotone" dataKey="saldo" name="Saldo" stroke={ACCENT_COLOR} strokeWidth={2.5} dot={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    );
  }

  if (type === 'linha') {
    return (
      <div className="mt-4 h-72 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.25} vertical={false} />
            <XAxis dataKey="label" {...axisProps} />
            <YAxis {...axisProps} tickFormatter={(v: number) => formatBRLShort(v)} width={80} />
            <Tooltip formatter={tooltipFormatter} />
            {metric === 'receitas' && (
              <Line type="monotone" dataKey="receitas" name="Receitas" stroke={RECEITA_COLOR} strokeWidth={2.5} dot={false} />
            )}
            {metric === 'despesas' && (
              <Line type="monotone" dataKey="despesas" name="Despesas" stroke={DESPESA_COLOR} strokeWidth={2.5} dot={false} />
            )}
            {metric === 'saldo' && (
              <Line type="monotone" dataKey="saldo" name="Saldo" stroke={ACCENT_COLOR} strokeWidth={2.5} dot={false} />
            )}
            {metric === 'acumulado' && (
              <Line type="monotone" dataKey="acumulado" name="Saldo acumulado" stroke={ACCENT_COLOR} strokeWidth={2.5} dot={false} />
            )}
          </LineChart>
        </ResponsiveContainer>
      </div>
    );
  }

  if (type === 'area') {
    return (
      <div className="mt-4 h-72 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.25} vertical={false} />
            <XAxis dataKey="label" {...axisProps} />
            <YAxis {...axisProps} tickFormatter={(v: number) => formatBRLShort(v)} width={80} />
            <Tooltip formatter={tooltipFormatter} />
            {metric === 'receitas' && (
              <Area type="monotone" dataKey="receitas" name="Receitas" stroke={RECEITA_COLOR} fill={RECEITA_COLOR} fillOpacity={0.25} strokeWidth={2.5} dot={false} />
            )}
            {metric === 'despesas' && (
              <Area type="monotone" dataKey="despesas" name="Despesas" stroke={DESPESA_COLOR} fill={DESPESA_COLOR} fillOpacity={0.25} strokeWidth={2.5} dot={false} />
            )}
            {metric === 'saldo' && (
              <Area type="monotone" dataKey="saldo" name="Saldo" stroke={ACCENT_COLOR} fill={ACCENT_COLOR} fillOpacity={0.2} strokeWidth={2.5} dot={false} />
            )}
            {metric === 'acumulado' && (
              <Area type="monotone" dataKey="acumulado" name="Saldo acumulado" stroke={ACCENT_COLOR} fill={ACCENT_COLOR} fillOpacity={0.2} strokeWidth={2.5} dot={false} />
            )}
          </AreaChart>
        </ResponsiveContainer>
      </div>
    );
  }

  // Barras (padrão e fallback de tipo × métrica inválido).
  return (
    <div className="mt-4 h-72 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.25} vertical={false} />
          <XAxis dataKey="label" {...axisProps} />
          <YAxis {...axisProps} tickFormatter={(v: number) => formatBRLShort(v)} width={80} />
          <Tooltip formatter={tooltipFormatter} />
          {metric === 'receitas' && (
            <Bar dataKey="receitas" name="Receitas" fill={RECEITA_COLOR} radius={[4, 4, 0, 0]} />
          )}
          {metric === 'despesas' && (
            <Bar dataKey="despesas" name="Despesas" fill={DESPESA_COLOR} radius={[4, 4, 0, 0]} />
          )}
          {metric === 'saldo' && (
            <Bar dataKey="saldo" name="Saldo" radius={[4, 4, 0, 0]}>
              {saldoCells}
            </Bar>
          )}
          {metric === 'acumulado' && (
            <Bar dataKey="acumulado" name="Saldo acumulado" fill={ACCENT_COLOR} radius={[4, 4, 0, 0]} />
          )}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

// ── Gráfico de composição (por categoria, por subcategoria, por conta) ───
function CompositionChart({
  type,
  data,
  total,
}: {
  type: ChartType;
  data: { id: string; name: string; color: string; total: number }[];
  total: number;
}) {
  const axisProps = {
    tick: { fontSize: 12, fill: '#94a3b8' },
    tickLine: false,
    axisLine: false,
  } as const;

  // Rosca / Pizza: fatias com a cor da categoria (ou do cartão / destaque).
  if (type === 'rosca' || type === 'pizza') {
    return (
      <div className="relative mx-auto mt-4 h-72 w-full max-w-sm">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={data}
              dataKey="total"
              nameKey="name"
              innerRadius={type === 'rosca' ? 62 : 0}
              outerRadius={96}
              paddingAngle={2}
              strokeWidth={0}
            >
              {data.map((s) => (
                <Cell key={s.id} fill={s.color} />
              ))}
            </Pie>
            <Tooltip formatter={(value) => formatBRL(Number(value))} />
          </PieChart>
        </ResponsiveContainer>
        {type === 'rosca' && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-xs text-slate-500 dark:text-slate-400">Total no período</span>
            <span className="text-lg font-bold text-accent-deep">
              <Money value={total} />
            </span>
          </div>
        )}
        <ul className="mt-2 space-y-1.5">
          {data.map((s) => (
            <li key={s.id} className="flex items-center gap-2 text-sm">
              <span className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: s.color }} />
              <span className="min-w-0 flex-1 truncate text-slate-700 dark:text-zinc-200">{s.name}</span>
              <span className="shrink-0 font-bold text-slate-900 tabular-nums dark:text-white">
                <Money value={s.total} />
              </span>
              <span className="w-11 shrink-0 text-right text-xs text-slate-400">
                {total > 0 ? `${Math.round((s.total / total) * 100)}%` : '—'}
              </span>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  // Barras horizontais (padrão e fallback de Linha/Área com composição).
  return (
    <div className="mt-4 h-72 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.25} horizontal={false} />
          <XAxis type="number" {...axisProps} tickFormatter={(v: number) => formatBRLShort(v)} />
          <YAxis type="category" dataKey="name" width={110} {...axisProps} />
          <Tooltip formatter={(value) => formatBRL(Number(value))} />
          <Bar dataKey="total" name="Total" radius={[0, 4, 4, 0]}>
            {data.map((s) => (
              <Cell key={s.id} fill={s.color} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

// ── Evolução por conta (uma linha/barra por conta ou cartão) ─────────────
function AccountEvolutionChart({
  type,
  rows,
  accounts,
}: {
  type: ChartType;
  rows: Record<string, number | string>[];
  accounts: { id: string; name: string; color: string; dash?: string }[];
}) {
  const axisProps = {
    tick: { fontSize: 12, fill: '#94a3b8' },
    tickLine: false,
    axisLine: false,
  } as const;

  const tooltipFormatter = (value: unknown) => formatBRL(Number(value));

  if (type === 'barras') {
    return (
      <div className="mt-4 h-72 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.25} vertical={false} />
            <XAxis dataKey="label" {...axisProps} />
            <YAxis {...axisProps} tickFormatter={(v: number) => formatBRLShort(v)} width={80} />
            <Tooltip formatter={tooltipFormatter} />
            {accounts.map((a) => (
              <Bar key={a.id} dataKey={a.id} name={a.name} fill={a.color} radius={[4, 4, 0, 0]} />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
    );
  }

  // Linha ou Área: uma série por conta (área usa a mesma linha com preenchimento).
  return (
    <div className="mt-4 h-72 w-full">
      <ResponsiveContainer width="100%" height="100%">
        {type === 'area' ? (
          <AreaChart data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.25} vertical={false} />
            <XAxis dataKey="label" {...axisProps} />
            <YAxis {...axisProps} tickFormatter={(v: number) => formatBRLShort(v)} width={80} />
            <Tooltip formatter={tooltipFormatter} />
            {accounts.map((a) => (
              <Area
                key={a.id}
                type="monotone"
                dataKey={a.id}
                name={a.name}
                stroke={a.color}
                fill={a.color}
                fillOpacity={0.12}
                strokeWidth={2.5}
                strokeDasharray={a.dash}
                dot={false}
              />
            ))}
          </AreaChart>
        ) : (
          <LineChart data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.25} vertical={false} />
            <XAxis dataKey="label" {...axisProps} />
            <YAxis {...axisProps} tickFormatter={(v: number) => formatBRLShort(v)} width={80} />
            <Tooltip formatter={tooltipFormatter} />
            {accounts.map((a) => (
              <Line
                key={a.id}
                type="monotone"
                dataKey={a.id}
                name={a.name}
                stroke={a.color}
                strokeWidth={2.5}
                strokeDasharray={a.dash}
                dot={false}
              />
            ))}
          </LineChart>
        )}
      </ResponsiveContainer>
    </div>
  );
}
