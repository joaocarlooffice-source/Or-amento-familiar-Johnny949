// ── Gráfico de evolução do Resumo (Dashboard) ─────────────────────────────
// Receitas e despesas mês a mês, com o realizado e o previsto separados:
// o previsto (pendente + atrasado — inclusive as parcelas futuras já
// lançadas) aparece em tom claro ou tracejado, para o mês ler-se como
// previsão e não como gasto já feito. O tipo de gráfico é trocado aqui
// mesmo e fica salvo neste aparelho (localStorage); as cores seguem a
// configuração "Gráfico do Resumo" (tema ou neon).

import { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Receipt } from 'lucide-react';
import { useApp } from '../store/AppContext';
import { formatBRL } from '../lib/format';
import {
  buildResumoSeries,
  loadResumoChartType,
  resumoChartPalette,
  RESUMO_CHART_TYPES,
  saveResumoChartType,
  type ResumoChartType,
} from '../lib/resumo-chart';
import { Money } from './ui/Money';
import { Card } from './ui/Card';
import { EmptyState } from './ui/EmptyState';

const AXIS_TICK = { fontSize: 12, fill: '#94a3b8' };

export function ResumoChart() {
  const { state, accent, chartColors } = useApp();
  const [chartType, setChartTypeState] = useState<ResumoChartType>(loadResumoChartType);

  const setChartType = (type: ResumoChartType) => {
    setChartTypeState(type);
    saveResumoChartType(type);
  };

  const series = useMemo(() => buildResumoSeries(state), [state]);
  const palette = useMemo(() => resumoChartPalette(chartColors, accent), [chartColors, accent]);
  const hasData = series.some((p) => p.receitas > 0 || p.despesas > 0);

  const totals = useMemo(() => {
    const t = series.reduce(
      (acc, p) => ({
        receitas: acc.receitas + p.receitas,
        despesas: acc.despesas + p.despesas,
        recPrevisto: acc.recPrevisto + p.receitasPrevisto,
        despPrevisto: acc.despPrevisto + p.despesasPrevisto,
      }),
      { receitas: 0, despesas: 0, recPrevisto: 0, despPrevisto: 0 },
    );
    return { ...t, saldo: t.receitas - t.despesas };
  }, [series]);

  /** Rosca: composição do período em 4 fatias (realizado/previsto). */
  const donut = useMemo(() => {
    const t = series.reduce(
      (acc, p) => ({
        recR: acc.recR + p.receitasRealizado,
        recP: acc.recP + p.receitasPrevisto,
        despR: acc.despR + p.despesasRealizado,
        despP: acc.despP + p.despesasPrevisto,
      }),
      { recR: 0, recP: 0, despR: 0, despP: 0 },
    );
    return [
      { name: 'Receitas realizadas', value: t.recR, color: palette.receitas },
      { name: 'Receitas previstas', value: t.recP, color: palette.receitasPrevisto },
      { name: 'Despesas realizadas', value: t.despR, color: palette.despesas },
      { name: 'Despesas previstas', value: t.despP, color: palette.despesasPrevisto },
    ].filter((s) => s.value > 0);
  }, [series, palette]);

  const grid = <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.25} vertical={false} />;
  const xAxis = <XAxis dataKey="label" tick={AXIS_TICK} tickLine={false} axisLine={false} />;
  const yAxis = (
    <YAxis
      tick={AXIS_TICK}
      tickLine={false}
      axisLine={false}
      tickFormatter={(v: number) => formatBRL(v)}
      width={88}
    />
  );
  const tooltip = <Tooltip formatter={(value) => formatBRL(Number(value))} />;

  const renderChart = () => {
    const margins = { top: 8, right: 8, left: 0, bottom: 0 };
    switch (chartType) {
      case 'linha':
        return (
          <LineChart data={series} margin={margins}>
            {grid}
            {xAxis}
            {yAxis}
            {tooltip}
            <Legend />
            <Line type="monotone" dataKey="receitasRealizado" name="Receitas realizadas" stroke={palette.receitas} strokeWidth={2.5} dot={false} />
            <Line type="monotone" dataKey="receitasPrevisto" name="Receitas previstas" stroke={palette.receitasPrevisto} strokeWidth={2.5} strokeDasharray="6 4" dot={false} />
            <Line type="monotone" dataKey="despesasRealizado" name="Despesas realizadas" stroke={palette.despesas} strokeWidth={2.5} dot={false} />
            <Line type="monotone" dataKey="despesasPrevisto" name="Despesas previstas" stroke={palette.despesasPrevisto} strokeWidth={2.5} strokeDasharray="6 4" dot={false} />
          </LineChart>
        );
      case 'colunas':
        // Uma coluna por mês: o saldo do mês (verde quando positivo,
        // vermelho quando negativo).
        return (
          <BarChart data={series} margin={margins}>
            {grid}
            {xAxis}
            {yAxis}
            {tooltip}
            <Bar dataKey="saldo" name="Saldo do mês" radius={[4, 4, 0, 0]}>
              {series.map((p) => (
                <Cell key={p.key} fill={p.saldo >= 0 ? palette.receitas : palette.despesas} />
              ))}
            </Bar>
          </BarChart>
        );
      case 'barras-horizontais':
        return (
          <BarChart layout="vertical" data={series} margin={margins}>
            <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.25} horizontal={false} />
            <XAxis type="number" tick={AXIS_TICK} tickLine={false} axisLine={false} tickFormatter={(v: number) => formatBRL(v)} />
            <YAxis type="category" dataKey="label" tick={AXIS_TICK} tickLine={false} axisLine={false} width={44} />
            {tooltip}
            <Legend />
            <Bar dataKey="receitasRealizado" name="Receitas realizadas" stackId="rec" fill={palette.receitas} barSize={9} />
            <Bar dataKey="receitasPrevisto" name="Receitas previstas" stackId="rec" fill={palette.receitasPrevisto} radius={[0, 4, 4, 0]} barSize={9} />
            <Bar dataKey="despesasRealizado" name="Despesas realizadas" stackId="desp" fill={palette.despesas} barSize={9} />
            <Bar dataKey="despesasPrevisto" name="Despesas previstas" stackId="desp" fill={palette.despesasPrevisto} radius={[0, 4, 4, 0]} barSize={9} />
          </BarChart>
        );
      case 'agrupadas':
        return (
          <BarChart data={series} margin={margins}>
            {grid}
            {xAxis}
            {yAxis}
            {tooltip}
            <Legend />
            <Bar dataKey="receitasRealizado" name="Rec. realizadas" fill={palette.receitas} radius={[4, 4, 0, 0]} />
            <Bar dataKey="receitasPrevisto" name="Rec. previstas" fill={palette.receitasPrevisto} radius={[4, 4, 0, 0]} />
            <Bar dataKey="despesasRealizado" name="Desp. realizadas" fill={palette.despesas} radius={[4, 4, 0, 0]} />
            <Bar dataKey="despesasPrevisto" name="Desp. previstas" fill={palette.despesasPrevisto} radius={[4, 4, 0, 0]} />
          </BarChart>
        );
      case 'empilhadas':
        return (
          <BarChart data={series} margin={margins}>
            {grid}
            {xAxis}
            {yAxis}
            {tooltip}
            <Legend />
            <Bar dataKey="receitasRealizado" name="Receitas realizadas" stackId="rec" fill={palette.receitas} />
            <Bar dataKey="receitasPrevisto" name="Receitas previstas" stackId="rec" fill={palette.receitasPrevisto} radius={[4, 4, 0, 0]} />
            <Bar dataKey="despesasRealizado" name="Despesas realizadas" stackId="desp" fill={palette.despesas} />
            <Bar dataKey="despesasPrevisto" name="Despesas previstas" stackId="desp" fill={palette.despesasPrevisto} radius={[4, 4, 0, 0]} />
          </BarChart>
        );
      case 'combinado':
        return (
          <ComposedChart data={series} margin={margins}>
            {grid}
            {xAxis}
            {yAxis}
            {tooltip}
            <Legend />
            <Bar dataKey="receitas" name="Receitas" fill={palette.receitas} radius={[4, 4, 0, 0]} />
            <Bar dataKey="despesas" name="Despesas" fill={palette.despesas} radius={[4, 4, 0, 0]} />
            <Line type="monotone" dataKey="acumulado" name="Saldo acumulado" stroke={palette.saldo} strokeWidth={2.5} dot={false} />
          </ComposedChart>
        );
      case 'rosca':
        // Sem Legend do recharts: a legenda é a lista abaixo do gráfico,
        // e o rótulo central fica alinhado com o centro da rosca.
        return (
          <PieChart>
            <Pie
              data={donut}
              dataKey="value"
              nameKey="name"
              innerRadius={56}
              outerRadius={84}
              paddingAngle={2}
              strokeWidth={0}
            >
              {donut.map((s) => (
                <Cell key={s.name} fill={s.color} />
              ))}
            </Pie>
            <Tooltip formatter={(value) => formatBRL(Number(value))} />
          </PieChart>
        );
      case 'area':
      default:
        return (
          <AreaChart data={series} margin={margins}>
            {grid}
            {xAxis}
            {yAxis}
            {tooltip}
            <Legend />
            <Area type="monotone" dataKey="receitasRealizado" name="Receitas realizadas" stackId="rec" stroke={palette.receitas} fill={palette.receitas} fillOpacity={0.3} strokeWidth={2.5} dot={false} />
            <Area type="monotone" dataKey="receitasPrevisto" name="Receitas previstas" stackId="rec" stroke={palette.receitasPrevisto} fill={palette.receitasPrevisto} fillOpacity={0.25} strokeWidth={2} strokeDasharray="5 4" dot={false} />
            <Area type="monotone" dataKey="despesasRealizado" name="Despesas realizadas" stackId="desp" stroke={palette.despesas} fill={palette.despesas} fillOpacity={0.3} strokeWidth={2.5} dot={false} />
            <Area type="monotone" dataKey="despesasPrevisto" name="Despesas previstas" stackId="desp" stroke={palette.despesasPrevisto} fill={palette.despesasPrevisto} fillOpacity={0.25} strokeWidth={2} strokeDasharray="5 4" dot={false} />
          </AreaChart>
        );
    }
  };

  return (
    <Card className="p-4 rounded-3xl sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold text-slate-900 dark:text-white">Evolução — receitas e despesas</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Realizado e previsto, dos últimos meses até os próximos lançamentos.
          </p>
        </div>
        <div
          role="group"
          aria-label="Tipo de gráfico"
          className="flex flex-wrap gap-1 rounded-2xl bg-slate-100 p-1 dark:bg-zinc-800"
        >
          {RESUMO_CHART_TYPES.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              aria-pressed={chartType === id}
              onClick={() => setChartType(id)}
              className={`rounded-full px-3 py-1 text-xs font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                chartType === id
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-zinc-900 dark:text-white'
                  : 'text-slate-500 hover:text-slate-700 dark:text-zinc-400 dark:hover:text-zinc-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {!hasData ? (
        <div className="py-6">
          <EmptyState
            icon={Receipt}
            title="Sem lançamentos no período"
            description="Quando houver receitas ou despesas, a evolução aparece aqui — incluindo os meses futuros já lançados."
          />
        </div>
      ) : (
        <>
          <div className="relative mt-4 h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              {renderChart()}
            </ResponsiveContainer>
            {chartType === 'rosca' && (
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-xs text-slate-500 dark:text-slate-400">Saldo no período</span>
                <span className="text-lg font-bold text-accent-deep">
                  <Money value={totals.saldo} />
                </span>
              </div>
            )}
          </div>
          {chartType === 'rosca' && (
            <ul className="mt-3 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {donut.map((s) => (
                <li key={s.name} className="flex items-baseline justify-between gap-2 text-sm">
                  <span className="flex items-center gap-2 text-slate-600 dark:text-zinc-300">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: s.color }} />
                    {s.name}
                  </span>
                  <span className="shrink-0 font-semibold tabular-nums text-slate-900 dark:text-white">
                    <Money value={s.value} />
                  </span>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            Tom claro ou tracejado = previsto (a receber / a pagar). Meses futuros são só previsão.
            No período ({series[0]?.label}–{series[series.length - 1]?.label}):{' '}
            <Money value={totals.receitas} /> de receitas · <Money value={totals.despesas} /> de despesas ·{' '}
            saldo <Money value={totals.saldo} />
            {(totals.recPrevisto > 0 || totals.despPrevisto > 0) && (
              <>
                {' '}· previsto: <Money value={totals.recPrevisto} /> a receber,{' '}
                <Money value={totals.despPrevisto} /> a pagar
              </>
            )}
            .
          </p>
        </>
      )}
    </Card>
  );
}
