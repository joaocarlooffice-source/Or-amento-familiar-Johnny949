// ── Gráfico de evolução do Resumo (Dashboard) ─────────────────────────────
// Receitas e despesas mês a mês, com o realizado e o previsto separados:
// o previsto (pendente + atrasado — inclusive as parcelas futuras já
// lançadas) aparece em tom claro ou tracejado, para o mês ler-se como
// previsão e não como gasto já feito. As opções (modelo, período, séries,
// previsão, valores e média) vivem no menu ⋮ do cartão e ficam salvas
// neste aparelho (localStorage); as cores seguem a configuração
// "Gráfico do Resumo" (tema ou neon).

import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  LabelList,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Check, MoreVertical, Receipt, RotateCcw } from 'lucide-react';
import { useApp } from '../store/AppContext';
import { formatBRL, formatBRLShort } from '../lib/format';
import { safeAreaBottom } from '../lib/safe-area';
import {
  buildResumoSeries,
  formatResumoCustomRange,
  formatResumoPeriodRange,
  keyToYearMonth,
  loadResumoChartCustomRange,
  monthKeyToISO,
  resumoChartDataBounds,
  DEFAULT_RESUMO_CHART_AVERAGE,
  DEFAULT_RESUMO_CHART_FUTURE,
  DEFAULT_RESUMO_CHART_PERIOD,
  DEFAULT_RESUMO_CHART_SHOW,
  DEFAULT_RESUMO_CHART_TYPE,
  DEFAULT_RESUMO_CHART_VALUES,
  loadResumoChartAverage,
  loadResumoChartFuture,
  loadResumoChartPeriod,
  loadResumoChartShow,
  loadResumoChartType,
  loadResumoChartValues,
  resumoChartPalette,
  RESUMO_CHART_PERIODS,
  RESUMO_CHART_TYPES,
  saveResumoChartAverage,
  saveResumoChartCustomRange,
  saveResumoChartFuture,
  saveResumoChartPeriod,
  saveResumoChartShow,
  saveResumoChartType,
  saveResumoChartValues,
  type ResumoChartCustomRange,
  type ResumoChartPeriod,
  type ResumoChartShow,
  type ResumoChartType,
} from '../lib/resumo-chart';
import { MONTHS_SHORT } from '../types/index.js';
import { Money } from './ui/Money';
import { Card } from './ui/Card';
import { EmptyState } from './ui/EmptyState';

const AXIS_TICK = { fontSize: 12, fill: '#94a3b8' };

// ── Menu ⋮ do gráfico ─────────────────────────────────────────────────────
// Painel fixo renderizado em portal (o cartão vive dentro de Cards com
// overflow-hidden, que cortariam um menu absoluto) — mesmo padrão do menu
// de ações por lançamento ("•••"). Fecha com Esc, toque fora ou rolagem
// fora dele; escolher modelo ou período também fecha. Os interruptores
// mantêm o menu aberto para ajustar mais de um.

function MenuSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="px-1 pb-1 pt-2">
      <p className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400 dark:text-zinc-500">
        {title}
      </p>
      {children}
    </div>
  );
}

function MenuOption({
  label,
  selected,
  onClick,
}: {
  label: string;
  selected: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="menuitemradio"
      aria-checked={selected}
      onClick={onClick}
      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm font-medium text-slate-700 transition hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:text-zinc-200 dark:hover:bg-zinc-800"
    >
      <span className="flex-1">{label}</span>
      {selected && <Check className="h-4 w-4 shrink-0 text-accent" strokeWidth={3} />}
    </button>
  );
}

function MenuSwitch({
  label,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-left text-sm font-medium text-slate-700 transition hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-40 dark:text-zinc-200 dark:hover:bg-zinc-800"
    >
      <span>{label}</span>
      <span
        className={`relative h-6 w-11 shrink-0 rounded-full transition-colors duration-200 ${
          checked ? 'bg-accent' : 'bg-slate-200 dark:bg-zinc-700'
        }`}
        aria-hidden
      >
        <span
          className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all duration-200 ${
            checked ? 'left-[22px]' : 'left-[2px]'
          }`}
        />
      </span>
    </button>
  );
}

function ChartOptionsMenu({
  anchorRect,
  chartType,
  period,
  customRange,
  dataBounds,
  currentRange,
  show,
  includeFuture,
  showValues,
  showAverage,
  onSelectType,
  onSelectPeriod,
  onApplyCustomRange,
  onToggleShow,
  onToggleFuture,
  onToggleValues,
  onToggleAverage,
  onReset,
  onClose,
}: {
  anchorRect: DOMRect;
  chartType: ResumoChartType;
  period: ResumoChartPeriod;
  customRange: ResumoChartCustomRange | null;
  dataBounds: { firstKey: number; lastKey: number };
  currentRange: ResumoChartCustomRange;
  show: ResumoChartShow;
  includeFuture: boolean;
  showValues: boolean;
  showAverage: boolean;
  onSelectType: (type: ResumoChartType) => void;
  onSelectPeriod: (period: ResumoChartPeriod) => void;
  onApplyCustomRange: (range: ResumoChartCustomRange) => void;
  onToggleShow: (key: keyof ResumoChartShow) => void;
  onToggleFuture: (next: boolean) => void;
  onToggleValues: (next: boolean) => void;
  onToggleAverage: (next: boolean) => void;
  onReset: () => void;
  onClose: () => void;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  // Painel "Período de:" aberto por cima do menu (não fecha o menu).
  const [periodPanelOpen, setPeriodPanelOpen] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // Esc fecha primeiro a caixinha do período, depois o menu.
      if (periodPanelOpen) {
        setPeriodPanelOpen(false);
        return;
      }
      onClose();
    };
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement;
      // O botão ⋮ (data-chart-menu-toggle) não conta como "fora".
      if (target.closest?.('[data-chart-menu-toggle]')) return;
      // Cliques dentro da caixinha do período não fecham o menu.
      if (target.closest?.('[data-chart-period-panel]')) return;
      if (panelRef.current?.contains(e.target as Node)) return;
      onClose();
    };
    const onScroll = (e: Event) => {
      // A rolagem dentro do próprio painel não fecha o menu — nem a
      // rolagem dentro da caixinha do período.
      if (panelRef.current?.contains(e.target as Node)) return;
      if ((e.target as HTMLElement | null)?.closest?.('[data-chart-period-panel]')) return;
      onClose();
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [onClose, periodPanelOpen]);

  // O menu é alto (~560px); o teto garante que ele caiba na tela e a
  // rolagem interna cobre o resto em telas pequenas.
  const top = Math.max(
    8,
    Math.min(anchorRect.bottom + 6, window.innerHeight - 560 - safeAreaBottom()),
  );
  const left = Math.max(8, Math.min(anchorRect.right - 280, window.innerWidth - 288));

  const menu = createPortal(
    <div
      ref={panelRef}
      role="menu"
      aria-label="Opções do gráfico"
      style={{ position: 'fixed', top, left, width: 280, zIndex: 70 }}
      className="max-h-[70vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-1.5 shadow-2xl dark:border-zinc-700 dark:bg-zinc-900 dark:shadow-black/60"
    >
      <MenuSection title="Modelo do gráfico">
        {RESUMO_CHART_TYPES.map(({ id, label }) => (
          <MenuOption
            key={id}
            label={label}
            selected={chartType === id}
            onClick={() => {
              onSelectType(id);
              onClose();
            }}
          />
        ))}
      </MenuSection>

      <div className="mx-2 border-t border-slate-100 dark:border-zinc-800" />
      <MenuSection title="Período">
        {RESUMO_CHART_PERIODS.map(({ id, label }) => (
          <MenuOption
            key={id}
            label={label}
            selected={period === id}
            onClick={() => {
              onSelectPeriod(id);
              onClose();
            }}
          />
        ))}
        <MenuOption
          label={
            customRange ? `Período de: ${formatResumoCustomRange(customRange)}` : 'Período de:'
          }
          selected={period === 'personalizado'}
          onClick={() => setPeriodPanelOpen(true)}
        />
      </MenuSection>

      <div className="mx-2 border-t border-slate-100 dark:border-zinc-800" />
      <MenuSection title="Mostrar">
        <MenuSwitch label="Receitas" checked={show.receitas} onChange={() => onToggleShow('receitas')} />
        <MenuSwitch label="Despesas" checked={show.despesas} onChange={() => onToggleShow('despesas')} />
        <MenuSwitch
          label="Saldo"
          checked={show.saldo}
          disabled={chartType === 'rosca'}
          onChange={() => onToggleShow('saldo')}
        />
      </MenuSection>

      <div className="mx-2 border-t border-slate-100 dark:border-zinc-800" />
      <MenuSection title="Previsão">
        <MenuSwitch
          label="Incluir meses futuros (previsto)"
          checked={includeFuture}
          onChange={onToggleFuture}
        />
      </MenuSection>

      <div className="mx-2 border-t border-slate-100 dark:border-zinc-800" />
      <MenuSection title="Extras">
        <MenuSwitch label="Mostrar valores" checked={showValues} onChange={onToggleValues} />
        <MenuSwitch
          label="Mostrar média"
          checked={showAverage}
          disabled={chartType === 'rosca'}
          onChange={onToggleAverage}
        />
      </MenuSection>

      <div className="mx-2 border-t border-slate-100 dark:border-zinc-800" />
      <div className="p-1">
        <button
          type="button"
          onClick={onReset}
          className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2.5 text-left text-sm font-medium text-slate-700 transition hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:text-zinc-200 dark:hover:bg-zinc-800"
        >
          <RotateCcw className="h-4 w-4 text-slate-400" /> Restaurar padrão
        </button>
      </div>
    </div>,
    document.body,
  );
  // A caixinha "Período de:" abre por cima do menu; aplicar fecha as
  // duas, cancelar volta só para o menu (o intervalo guardado fica).
  const periodPanel = periodPanelOpen ? (
    <PeriodPickerPanel
      menuTop={top}
      menuLeft={left}
      bounds={dataBounds}
      initial={period === 'personalizado' && customRange ? customRange : currentRange}
      onApply={(range) => {
        onApplyCustomRange(range);
        setPeriodPanelOpen(false);
        onClose();
      }}
      onCancel={() => setPeriodPanelOpen(false)}
    />
  ) : null;
  return (
    <>
      {menu}
      {periodPanel}
    </>
  );
}

// ── Painel "Período de:" (intervalo personalizado) ─────────────────────────
// Segunda caixinha por cima do menu ⋮, com dois seletores de mês/ano
// ("De:" e "Até:") e os botões Aplicar e Cancelar. Fica no mesmo lugar
// do menu (cobrindo-o) e com zIndex maior; o menu ignora cliques dentro
// dele, e o Esc fecha primeiro o painel, depois o menu. Os seletores são
// <select> nativos (o seletor próprio do app abriria o painel dele por
// baixo desta caixinha).

function PeriodPickerPanel({
  menuTop,
  menuLeft,
  bounds,
  initial,
  onApply,
  onCancel,
}: {
  menuTop: number;
  menuLeft: number;
  bounds: { firstKey: number; lastKey: number };
  initial: ResumoChartCustomRange;
  onApply: (range: ResumoChartCustomRange) => void;
  onCancel: () => void;
}) {
  const parseISO = (iso: string) => {
    const [y, m] = iso.split('-').map(Number);
    return { year: y, month: m };
  };
  const from0 = parseISO(initial.from);
  const to0 = parseISO(initial.to);
  const [fromYear, setFromYear] = useState(from0.year);
  const [fromMonth, setFromMonth] = useState(from0.month);
  const [toYear, setToYear] = useState(to0.year);
  const [toMonth, setToMonth] = useState(to0.month);

  const { year: minYear } = keyToYearMonth(bounds.firstKey);
  const { year: maxYear } = keyToYearMonth(bounds.lastKey);
  const years: number[] = [];
  for (let y = minYear; y <= maxYear; y++) years.push(y);

  const fromKey = fromYear * 12 + (fromMonth - 1);
  const toKey = toYear * 12 + (toMonth - 1);
  const valid = fromKey <= toKey;
  const iso = (y: number, m: number) => `${y}-${String(m).padStart(2, '0')}`;

  // Na tela estreita, a caixinha não pode sair da tela para a direita.
  const left = Math.max(8, Math.min(menuLeft, window.innerWidth - 308));

  const selectClass =
    'rounded-lg border border-slate-200 bg-white px-2 py-2 text-sm text-slate-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200';

  return createPortal(
    <div
      data-chart-period-panel
      role="dialog"
      aria-label="Período personalizado"
      style={{ position: 'fixed', top: menuTop, left, width: 300, zIndex: 80 }}
      className="rounded-2xl border border-slate-200 bg-white p-3 shadow-2xl dark:border-zinc-700 dark:bg-zinc-900 dark:shadow-black/60"
    >
      <p className="px-1 pb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400 dark:text-zinc-500">
        Período de:
      </p>
      <div className="flex flex-col gap-2 px-1">
        <label className="flex items-center gap-2 text-sm font-medium text-slate-700 dark:text-zinc-200">
          <span className="w-9 shrink-0">De:</span>
          <select
            aria-label="Mês inicial"
            value={fromMonth}
            onChange={(e) => setFromMonth(Number(e.target.value))}
            className={`${selectClass} min-w-0 flex-1`}
          >
            {MONTHS_SHORT.map((name, i) => (
              <option key={name} value={i + 1}>
                {name}
              </option>
            ))}
          </select>
          <select
            aria-label="Ano inicial"
            value={fromYear}
            onChange={(e) => setFromYear(Number(e.target.value))}
            className={`${selectClass} w-[76px] shrink-0`}
          >
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2 text-sm font-medium text-slate-700 dark:text-zinc-200">
          <span className="w-9 shrink-0">Até:</span>
          <select
            aria-label="Mês final"
            value={toMonth}
            onChange={(e) => setToMonth(Number(e.target.value))}
            className={`${selectClass} min-w-0 flex-1`}
          >
            {MONTHS_SHORT.map((name, i) => (
              <option key={name} value={i + 1}>
                {name}
              </option>
            ))}
          </select>
          <select
            aria-label="Ano final"
            value={toYear}
            onChange={(e) => setToYear(Number(e.target.value))}
            className={`${selectClass} w-[76px] shrink-0`}
          >
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </label>
        {!valid && (
          <p className="text-xs text-red-500">A data inicial precisa ser anterior à final.</p>
        )}
      </div>
      <div className="mt-3 flex gap-2 px-1 pb-1">
        <button
          type="button"
          disabled={!valid}
          onClick={() => onApply({ from: iso(fromYear, fromMonth), to: iso(toYear, toMonth) })}
          className="flex-1 rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-accent-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-60"
        >
          Aplicar
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="flex-1 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
        >
          Cancelar
        </button>
      </div>
    </div>,
    document.body,
  );
}

/** Conteúdo do tooltip do gráfico do Resumo: segue o tema do app — fundo
 * claro no tema claro e fundo escuro (igual ao dos painéis do app) no
 * tema escuro/Pretão. Nunca usa o fundo branco fixo do tooltip padrão
 * do recharts. As cores das séries (bolinhas) continuam as do gráfico. */
function ResumoTooltipContent(props: {
  active?: boolean;
  payload?: ReadonlyArray<{
    name?: string;
    value?: unknown;
    color?: string;
    payload?: { fill?: string; color?: string };
  }>;
  label?: string | number;
}) {
  const { active, payload, label } = props;
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="rounded-2xl border border-slate-200 bg-white px-3 py-2 shadow-2xl dark:border-zinc-700 dark:bg-zinc-900 dark:shadow-black/60">
      {label !== undefined && label !== '' && (
        <p className="mb-1 text-xs font-semibold text-slate-900 dark:text-white">{label}</p>
      )}
      <div className="flex flex-col gap-0.5">
        {payload.map((entry, i) => {
          const color = entry.color ?? entry.payload?.fill ?? entry.payload?.color;
          return (
            <div key={`${entry.name ?? 'item'}-${i}`} className="flex items-center gap-2 text-xs">
              {color ? (
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: color }} />
              ) : null}
              <span className="text-slate-600 dark:text-zinc-300">{entry.name}</span>
              <span className="ml-auto pl-3 font-semibold tabular-nums text-slate-900 dark:text-white">
                {formatBRL(Number(entry.value ?? 0))}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function ResumoChart() {
  const { state, accent, chartColors } = useApp();
  const [chartType, setChartTypeState] = useState<ResumoChartType>(loadResumoChartType);
  const [period, setPeriodState] = useState<ResumoChartPeriod>(loadResumoChartPeriod);
  const [customRange, setCustomRangeState] = useState<ResumoChartCustomRange | null>(
    loadResumoChartCustomRange,
  );
  const [show, setShowState] = useState<ResumoChartShow>(loadResumoChartShow);
  const [includeFuture, setIncludeFutureState] = useState<boolean>(loadResumoChartFuture);
  const [showValues, setShowValuesState] = useState<boolean>(loadResumoChartValues);
  const [showAverage, setShowAverageState] = useState<boolean>(loadResumoChartAverage);
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuRect, setMenuRect] = useState<DOMRect | null>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);

  const setChartType = (type: ResumoChartType) => {
    setChartTypeState(type);
    saveResumoChartType(type);
  };

  const setPeriod = (next: ResumoChartPeriod) => {
    setPeriodState(next);
    saveResumoChartPeriod(next);
  };

  const setCustomRange = (range: ResumoChartCustomRange) => {
    setCustomRangeState(range);
    saveResumoChartCustomRange(range);
  };

  /** Aplicar o "Período de:" — guarda o intervalo e ativa o personalizado. */
  const applyCustomRange = (range: ResumoChartCustomRange) => {
    setCustomRange(range);
    setPeriod('personalizado');
  };

  const toggleShow = (key: keyof ResumoChartShow) => {
    const next = { ...show, [key]: !show[key] };
    setShowState(next);
    saveResumoChartShow(next);
  };

  const setIncludeFuture = (next: boolean) => {
    setIncludeFutureState(next);
    saveResumoChartFuture(next);
  };

  const setShowValues = (next: boolean) => {
    setShowValuesState(next);
    saveResumoChartValues(next);
  };

  const setShowAverage = (next: boolean) => {
    setShowAverageState(next);
    saveResumoChartAverage(next);
  };

  const resetDefaults = () => {
    setChartType(DEFAULT_RESUMO_CHART_TYPE);
    setPeriod(DEFAULT_RESUMO_CHART_PERIOD);
    const showDefault = { ...DEFAULT_RESUMO_CHART_SHOW };
    setShowState(showDefault);
    saveResumoChartShow(showDefault);
    setIncludeFuture(DEFAULT_RESUMO_CHART_FUTURE);
    setShowValues(DEFAULT_RESUMO_CHART_VALUES);
    setShowAverage(DEFAULT_RESUMO_CHART_AVERAGE);
  };

  const series = useMemo(
    () => buildResumoSeries(state, { period, includeFuture, customRange: customRange ?? undefined }),
    [state, period, includeFuture, customRange],
  );
  const palette = useMemo(() => resumoChartPalette(chartColors, accent), [chartColors, accent]);
  const hasData = series.some((p) => p.receitas > 0 || p.despesas > 0);

  /** Limites do seletor "Período de:" (primeiro ao último mês com lançamentos). */
  const dataBounds = useMemo(() => resumoChartDataBounds(state), [state]);

  /**
   * Rascunho inicial da caixinha "Período de:": "De" é o mês atual e
   * "Até" é o último mês da janela exibida (com intervalo guardado, a
   * caixinha abre com ele em vez deste rascunho).
   */
  const seriesRange: ResumoChartCustomRange = useMemo(() => {
    const now = new Date();
    const curISO = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    return {
      from: curISO,
      to: series.length > 0 ? series[series.length - 1].key : monthKeyToISO(dataBounds.lastKey),
    };
  }, [series, dataBounds]);

  /** Média mensal de receitas e despesas do período visível. */
  const averages = useMemo(() => {
    const n = series.length || 1;
    return {
      receitas: series.reduce((acc, p) => acc + p.receitas, 0) / n,
      despesas: series.reduce((acc, p) => acc + p.despesas, 0) / n,
    };
  }, [series]);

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
    const slices: { name: string; value: number; color: string }[] = [];
    if (show.receitas) {
      slices.push({ name: 'Receitas realizadas', value: t.recR, color: palette.receitas });
      slices.push({ name: 'Receitas previstas', value: t.recP, color: palette.receitasPrevisto });
    }
    if (show.despesas) {
      slices.push({ name: 'Despesas realizadas', value: t.despR, color: palette.despesas });
      slices.push({ name: 'Despesas previstas', value: t.despP, color: palette.despesasPrevisto });
    }
    return slices.filter((s) => s.value > 0);
  }, [series, palette, show]);

  /** Linha da seleção atual, abaixo do título (ex.: "Área · 24 meses · Receitas e despesas"). */
  const typeLabel = RESUMO_CHART_TYPES.find((t) => t.id === chartType)?.label ?? 'Área';
  const periodLabel =
    period === 'personalizado'
      ? 'Personalizado'
      : RESUMO_CHART_PERIODS.find((p) => p.id === period)?.label ?? '24 meses';
  const shownNames = [
    show.receitas ? 'Receitas' : null,
    show.despesas ? 'despesas' : null,
    show.saldo ? 'saldo' : null,
  ].filter((n): n is string => n !== null);
  const seriesSummary =
    shownNames.length === 0
      ? 'nenhuma série'
      : shownNames.length === 1
        ? shownNames[0]
        : shownNames.length === 2
          ? `${shownNames[0]} e ${shownNames[1]}`
          : `${shownNames[0]}, ${shownNames[1]} e ${shownNames[2]}`;
  const summary = `${typeLabel} · ${periodLabel} · ${seriesSummary}${includeFuture ? '' : ' · sem previsão'}`;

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
  const tooltip = <Tooltip content={<ResumoTooltipContent />} />;

  /** Rótulos de valor nos pontos/barras (extra "Mostrar valores"). */
  const valueLabel = (dataKey: string, position: 'top' | 'right' = 'top') =>
    showValues ? (
      <LabelList
        dataKey={dataKey}
        position={position}
        formatter={(value: unknown) => formatBRLShort(Number(value))}
        style={{ fontSize: 11, fill: '#94a3b8' }}
      />
    ) : null;

  /** Linhas tracejadas da média mensal (extra "Mostrar média"). */
  const avgRefLines = (horizontal: boolean) => {
    if (!showAverage || chartType === 'rosca') return null;
    return (
      <>
        {show.receitas && (
          <ReferenceLine
            y={horizontal ? averages.receitas : undefined}
            x={horizontal ? undefined : averages.receitas}
            stroke={palette.receitas}
            strokeDasharray="6 4"
            strokeOpacity={0.75}
            label={{
              value: `Média rec. ${formatBRLShort(averages.receitas)}`,
              position: horizontal ? 'insideTopRight' : 'insideTopLeft',
              fontSize: 11,
              fill: palette.receitas,
            }}
          />
        )}
        {show.despesas && (
          <ReferenceLine
            y={horizontal ? averages.despesas : undefined}
            x={horizontal ? undefined : averages.despesas}
            stroke={palette.despesas}
            strokeDasharray="6 4"
            strokeOpacity={0.75}
            label={{
              value: `Média desp. ${formatBRLShort(averages.despesas)}`,
              position: horizontal ? 'insideBottomRight' : 'insideBottomLeft',
              fontSize: 11,
              fill: palette.despesas,
            }}
          />
        )}
      </>
    );
  };

  const recAreas = show.receitas ? (
    <>
      <Area type="monotone" dataKey="receitasRealizado" name="Receitas realizadas" stackId="rec" stroke={palette.receitas} fill={palette.receitas} fillOpacity={0.3} strokeWidth={2.5} dot={false}>
        {valueLabel('receitasRealizado')}
      </Area>
      <Area type="monotone" dataKey="receitasPrevisto" name="Receitas previstas" stackId="rec" stroke={palette.receitasPrevisto} fill={palette.receitasPrevisto} fillOpacity={0.25} strokeWidth={2} strokeDasharray="5 4" dot={false}>
        {valueLabel('receitasPrevisto')}
      </Area>
    </>
  ) : null;
  const despAreas = show.despesas ? (
    <>
      <Area type="monotone" dataKey="despesasRealizado" name="Despesas realizadas" stackId="desp" stroke={palette.despesas} fill={palette.despesas} fillOpacity={0.3} strokeWidth={2.5} dot={false}>
        {valueLabel('despesasRealizado')}
      </Area>
      <Area type="monotone" dataKey="despesasPrevisto" name="Despesas previstas" stackId="desp" stroke={palette.despesasPrevisto} fill={palette.despesasPrevisto} fillOpacity={0.25} strokeWidth={2} strokeDasharray="5 4" dot={false}>
        {valueLabel('despesasPrevisto')}
      </Area>
    </>
  ) : null;
  const recLines = show.receitas ? (
    <>
      <Line type="monotone" dataKey="receitasRealizado" name="Receitas realizadas" stroke={palette.receitas} strokeWidth={2.5} dot={false}>
        {valueLabel('receitasRealizado')}
      </Line>
      <Line type="monotone" dataKey="receitasPrevisto" name="Receitas previstas" stroke={palette.receitasPrevisto} strokeWidth={2.5} strokeDasharray="6 4" dot={false}>
        {valueLabel('receitasPrevisto')}
      </Line>
    </>
  ) : null;
  const despLines = show.despesas ? (
    <>
      <Line type="monotone" dataKey="despesasRealizado" name="Despesas realizadas" stroke={palette.despesas} strokeWidth={2.5} dot={false}>
        {valueLabel('despesasRealizado')}
      </Line>
      <Line type="monotone" dataKey="despesasPrevisto" name="Despesas previstas" stroke={palette.despesasPrevisto} strokeWidth={2.5} strokeDasharray="6 4" dot={false}>
        {valueLabel('despesasPrevisto')}
      </Line>
    </>
  ) : null;
  const saldoLine = show.saldo ? (
    <Line type="monotone" dataKey="saldo" name="Saldo do mês" stroke={palette.saldo} strokeWidth={2} dot={false}>
      {valueLabel('saldo')}
    </Line>
  ) : null;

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
            {recLines}
            {despLines}
            {saldoLine}
            {avgRefLines(true)}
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
            {show.saldo && (
              <Bar dataKey="saldo" name="Saldo do mês" radius={[4, 4, 0, 0]}>
                {series.map((p) => (
                  <Cell key={p.key} fill={p.saldo >= 0 ? palette.receitas : palette.despesas} />
                ))}
                {valueLabel('saldo')}
              </Bar>
            )}
            {avgRefLines(true)}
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
            {show.receitas && (
              <>
                <Bar dataKey="receitasRealizado" name="Receitas realizadas" stackId="rec" fill={palette.receitas} barSize={9}>
                  {valueLabel('receitasRealizado', 'right')}
                </Bar>
                <Bar dataKey="receitasPrevisto" name="Receitas previstas" stackId="rec" fill={palette.receitasPrevisto} radius={[0, 4, 4, 0]} barSize={9}>
                  {valueLabel('receitasPrevisto', 'right')}
                </Bar>
              </>
            )}
            {show.despesas && (
              <>
                <Bar dataKey="despesasRealizado" name="Despesas realizadas" stackId="desp" fill={palette.despesas} barSize={9}>
                  {valueLabel('despesasRealizado', 'right')}
                </Bar>
                <Bar dataKey="despesasPrevisto" name="Despesas previstas" stackId="desp" fill={palette.despesasPrevisto} radius={[0, 4, 4, 0]} barSize={9}>
                  {valueLabel('despesasPrevisto', 'right')}
                </Bar>
              </>
            )}
            {show.saldo && (
              <Bar dataKey="saldo" name="Saldo do mês" fill={palette.saldo} radius={[0, 4, 4, 0]} barSize={9}>
                {valueLabel('saldo', 'right')}
              </Bar>
            )}
            {avgRefLines(false)}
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
            {show.receitas && (
              <>
                <Bar dataKey="receitasRealizado" name="Rec. realizadas" fill={palette.receitas} radius={[4, 4, 0, 0]}>
                  {valueLabel('receitasRealizado')}
                </Bar>
                <Bar dataKey="receitasPrevisto" name="Rec. previstas" fill={palette.receitasPrevisto} radius={[4, 4, 0, 0]}>
                  {valueLabel('receitasPrevisto')}
                </Bar>
              </>
            )}
            {show.despesas && (
              <>
                <Bar dataKey="despesasRealizado" name="Desp. realizadas" fill={palette.despesas} radius={[4, 4, 0, 0]}>
                  {valueLabel('despesasRealizado')}
                </Bar>
                <Bar dataKey="despesasPrevisto" name="Desp. previstas" fill={palette.despesasPrevisto} radius={[4, 4, 0, 0]}>
                  {valueLabel('despesasPrevisto')}
                </Bar>
              </>
            )}
            {show.saldo && (
              <Bar dataKey="saldo" name="Saldo do mês" fill={palette.saldo} radius={[4, 4, 0, 0]}>
                {valueLabel('saldo')}
              </Bar>
            )}
            {avgRefLines(true)}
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
            {show.receitas && (
              <>
                <Bar dataKey="receitasRealizado" name="Receitas realizadas" stackId="rec" fill={palette.receitas}>
                  {valueLabel('receitasRealizado')}
                </Bar>
                <Bar dataKey="receitasPrevisto" name="Receitas previstas" stackId="rec" fill={palette.receitasPrevisto} radius={[4, 4, 0, 0]}>
                  {valueLabel('receitasPrevisto')}
                </Bar>
              </>
            )}
            {show.despesas && (
              <>
                <Bar dataKey="despesasRealizado" name="Despesas realizadas" stackId="desp" fill={palette.despesas}>
                  {valueLabel('despesasRealizado')}
                </Bar>
                <Bar dataKey="despesasPrevisto" name="Despesas previstas" stackId="desp" fill={palette.despesasPrevisto} radius={[4, 4, 0, 0]}>
                  {valueLabel('despesasPrevisto')}
                </Bar>
              </>
            )}
            {show.saldo && (
              <Bar dataKey="saldo" name="Saldo do mês" stackId="saldo" fill={palette.saldo} radius={[4, 4, 0, 0]}>
                {valueLabel('saldo')}
              </Bar>
            )}
            {avgRefLines(true)}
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
            {show.receitas && (
              <Bar dataKey="receitas" name="Receitas" fill={palette.receitas} radius={[4, 4, 0, 0]}>
                {valueLabel('receitas')}
              </Bar>
            )}
            {show.despesas && (
              <Bar dataKey="despesas" name="Despesas" fill={palette.despesas} radius={[4, 4, 0, 0]}>
                {valueLabel('despesas')}
              </Bar>
            )}
            {show.saldo && (
              <Line type="monotone" dataKey="acumulado" name="Saldo acumulado" stroke={palette.saldo} strokeWidth={2.5} dot={false}>
                {valueLabel('acumulado')}
              </Line>
            )}
            {avgRefLines(true)}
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
              {showValues && (
                <LabelList
                  dataKey="value"
                  position="outside"
                  formatter={(value: unknown) => formatBRLShort(Number(value))}
                  style={{ fontSize: 11, fill: '#94a3b8' }}
                />
              )}
            </Pie>
            <Tooltip content={<ResumoTooltipContent />} />
          </PieChart>
        );
      case 'area':
      default:
        return (
          <ComposedChart data={series} margin={margins}>
            {grid}
            {xAxis}
            {yAxis}
            {tooltip}
            <Legend />
            {recAreas}
            {despAreas}
            {saldoLine}
            {avgRefLines(true)}
          </ComposedChart>
        );
    }
  };

  return (
    <Card className="p-4 rounded-3xl sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-semibold text-slate-900 dark:text-white">Evolução — receitas e despesas</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">{summary}</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">{formatResumoPeriodRange(series)}</p>
        </div>
        <button
          ref={menuButtonRef}
          type="button"
          data-chart-menu-toggle
          aria-label="Opções do gráfico"
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          onClick={() => {
            if (menuOpen) {
              setMenuOpen(false);
              return;
            }
            setMenuRect(menuButtonRef.current?.getBoundingClientRect() ?? null);
            setMenuOpen(true);
          }}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-slate-500 transition hover:bg-slate-100 hover:text-slate-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
        >
          <MoreVertical className="h-5 w-5" />
        </button>
      </div>

      {menuOpen && menuRect && (
        <ChartOptionsMenu
          anchorRect={menuRect}
          chartType={chartType}
          period={period}
          customRange={customRange}
          dataBounds={dataBounds}
          currentRange={seriesRange}
          show={show}
          includeFuture={includeFuture}
          showValues={showValues}
          showAverage={showAverage}
          onSelectType={setChartType}
          onSelectPeriod={setPeriod}
          onApplyCustomRange={applyCustomRange}
          onToggleShow={toggleShow}
          onToggleFuture={setIncludeFuture}
          onToggleValues={setShowValues}
          onToggleAverage={setShowAverage}
          onReset={resetDefaults}
          onClose={() => setMenuOpen(false)}
        />
      )}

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
            {chartType === 'rosca' && show.saldo && (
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
