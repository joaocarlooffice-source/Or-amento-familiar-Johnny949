import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowLeftRight,
  ArrowUpRight,
  CalendarCheck,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  CreditCard,
  Landmark,
  Lock,
  Pencil,
  PiggyBank,
  Receipt,
  Settings2,
  Target,
  Trash2,
  TrendingDown,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import {
  Area,
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useApp } from '../store/AppContext';
import { formatBRL, formatDateBR } from '../lib/format';
import {
  accumulatedBalance,
  monthTransactions,
  plannedAmount,
  spentByCategory,
  summarizeMonth,
  summarizeMonthSplit,
  totalReserva,
  yearSummaries,
} from '../lib/calc';
import { ResumoChart } from '../components/ResumoChart';
import { closedMonthOf } from '../lib/closed-months';
import { cardDetail, DETAIL_PAGE, type DetailKind } from '../lib/dashboard-detail';
import { cardsSummary } from '../lib/cards-summary';
import { setTxMonthInitial } from '../lib/txmonth-handoff';
import { ownerLabel } from '../lib/owner';
import { categoryIcon } from '../lib/icons';
import { endpointLabel } from '../lib/invoice';
import { MONTHS_SHORT } from '../types';
import type { Transaction, TxStatus } from '../types';
import { Money } from '../components/ui/Money';
import { Card } from '../components/ui/Card';
import { Modal } from '../components/ui/Modal';
import { EmptyState } from '../components/ui/EmptyState';
import { ProgressBar } from '../components/ui/ProgressBar';
import { MonthNav } from '../components/layout/MonthNav';

const STATUS_LABEL: Record<TxStatus, string> = {
  pago: 'Pago',
  pendente: 'Pendente',
  atrasado: 'Atrasado',
};

const STATUS_STYLE: Record<TxStatus, string> = {
  pago: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300',
  pendente: 'bg-amber-100 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300',
  atrasado: 'bg-rose-100 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300',
};

// ── Personalização do Resumo (só local, em localStorage) ──────────────────
// Quais cartões do resumo aparecem e em que ordem ficam Receitas, Despesas
// e Saldo do mês. O cartão de Saldo atual pode ser ocultado, mas não muda
// de lugar (ele carrega o Saldo previsto junto).
//
// v2 ("Configurar visão geral"): além de ocultar/reordenar, escolhe a
// exibição do Resumo (Grade ou Lista), quais seções da visão geral
// aparecem (Economia mensal, Últimas despesas, Alerta de pendentes,
// Contas e cartões), quais atalhos aparecem (Contas, Gráficos, Calendário
// — cada um navega para sua página) e as opções de valores, com efeito
// real nos números do Resumo:
// - Exibir valores previstos: mostra/esconde o quadro "Saldo previsto".
// - Considerar ignoradas nos totais: soma os lançamentos ignorados nas
//   receitas/despesas e no saldo (padrão: fora, como no resto do app).
// - Considerar saldo inicial: inclui o saldo inicial no Saldo atual
//   (padrão: incluído; sem ele, o Saldo atual é só o acumulado dos
//   lançamentos).
// NÃO há "Considerar transferências entre perfis" nem "Deduzir saldo das
// entradas": nosso modelo não tem perfis de transferência nem o conceito
// de deduzir saldo das entradas — por isso essas opções não existem aqui.
type ResumoCellKey = 'receitas' | 'despesas' | 'saldo-mes';
type ResumoSectionKey = 'economia' | 'ultimas' | 'alerta-pendentes' | 'contas-cartoes';
type AtalhoKey = 'atalho-contas' | 'atalho-graficos' | 'atalho-calendario';
type ResumoKey = 'saldo-atual' | ResumoCellKey | ResumoSectionKey | AtalhoKey;

interface ResumoConfig {
  hidden: ResumoKey[];
  order: ResumoCellKey[];
  view: 'grade' | 'lista';
  showPrevista: boolean;
  includeIgnorados: boolean;
  includeOpeningBalance: boolean;
}

const RESUMO_CONFIG_KEY = 'orcamento-familiar:resumo-config-v2';
const RESUMO_CONFIG_KEY_V1 = 'orcamento-familiar:resumo-config-v1';
const DEFAULT_RESUMO_CONFIG: ResumoConfig = {
  hidden: [],
  order: ['receitas', 'despesas', 'saldo-mes'],
  view: 'grade',
  showPrevista: true,
  includeIgnorados: false,
  includeOpeningBalance: true,
};
const RESUMO_LABEL: Record<ResumoKey, string> = {
  'saldo-atual': 'Saldo atual',
  receitas: 'Receitas',
  despesas: 'Despesas',
  'saldo-mes': 'Saldo do mês',
  economia: 'Economia mensal',
  ultimas: 'Últimas despesas',
  'alerta-pendentes': 'Alerta de pendentes',
  'contas-cartoes': 'Contas e cartões',
  'atalho-contas': 'Atalho: Contas',
  'atalho-graficos': 'Atalho: Gráficos',
  'atalho-calendario': 'Atalho: Calendário',
};
const RESUMO_KEYS: ResumoKey[] = [
  'saldo-atual',
  'receitas',
  'despesas',
  'saldo-mes',
  'economia',
  'ultimas',
  'alerta-pendentes',
  'contas-cartoes',
  'atalho-contas',
  'atalho-graficos',
  'atalho-calendario',
];

function loadResumoConfig(): ResumoConfig {
  const parse = (raw: string | null): Partial<ResumoConfig> | null => {
    if (!raw) return null;
    try {
      return JSON.parse(raw) as Partial<ResumoConfig>;
    } catch {
      return null;
    }
  };
  // v2; sem v2, migra a v1 (hidden/order) e completa com os padrões.
  const parsed = parse(localStorage.getItem(RESUMO_CONFIG_KEY)) ?? parse(localStorage.getItem(RESUMO_CONFIG_KEY_V1)) ?? {};
  const order = (parsed.order ?? []).filter(
    (k): k is ResumoCellKey => k === 'receitas' || k === 'despesas' || k === 'saldo-mes',
  );
  const hidden = (parsed.hidden ?? []).filter((k): k is ResumoKey =>
    (RESUMO_KEYS as string[]).includes(k),
  );
  return {
    hidden,
    order: [...order, ...DEFAULT_RESUMO_CONFIG.order.filter((k) => !order.includes(k))],
    view: parsed.view === 'lista' ? 'lista' : 'grade',
    showPrevista: parsed.showPrevista ?? DEFAULT_RESUMO_CONFIG.showPrevista,
    includeIgnorados: parsed.includeIgnorados ?? DEFAULT_RESUMO_CONFIG.includeIgnorados,
    includeOpeningBalance: parsed.includeOpeningBalance ?? DEFAULT_RESUMO_CONFIG.includeOpeningBalance,
  };
}

/** Linha de lançamento dentro do modal de detalhamento (só leitura). */
function DetailTxRow({ tx, sign }: { tx: Transaction; sign: 1 | -1 }) {
  const { state } = useApp();
  const cat = state.categories.find((c) => c.id === tx.categoryId);
  const card = tx.cardId ? state.cards.find((c) => c.id === tx.cardId) : undefined;
  const Icon = categoryIcon(cat?.icon ?? 'Tag');
  return (
    <li className="flex items-center gap-3 py-2.5">
      <span
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full"
        style={{ backgroundColor: `${cat?.color ?? '#94a3b8'}22`, color: cat?.color ?? '#94a3b8' }}
      >
        <Icon className="h-4 w-4" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="line-clamp-2 break-words text-sm font-medium text-slate-900 dark:text-white">{tx.description}</p>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {cat?.name ?? 'Sem categoria'} · {formatDateBR(tx.date)} · {ownerLabel(tx.owner, state.memberNames)}
          {card ? ` · ${card.name}` : ''}
          {tx.recurring?.installmentNumber && tx.recurring?.installmentsTotal
            ? ` · Parcela ${tx.recurring.installmentNumber} de ${tx.recurring.installmentsTotal}`
            : ''}
        </p>
      </div>
      <span
        className={`shrink-0 text-sm font-bold tabular-nums ${
          sign > 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
        }`}
      >
        <Money value={sign * tx.amount} />
      </span>
    </li>
  );
}

export function Dashboard() {
  const { state, setQuickOpen, setEditingTx, setPage, requestDeleteTx, interfaceMode, setClosingMonth } = useApp();
  /** Modo Simples: só o essencial no Dashboard (3 números grandes +
      lançamentos do mês); os blocos avançados somem. */
  const simples = interfaceMode === 'simples';
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);
  const [detailKind, setDetailKind] = useState<DetailKind | 'previsto' | null>(null);
  const [chartType, setChartType] = useState<'barra' | 'linha' | 'area'>('barra');
  const [resumoConfig, setResumoConfig] = useState<ResumoConfig>(loadResumoConfig);
  const [customizingResumo, setCustomizingResumo] = useState(false);
  /** Quantidade exibida na seção "Últimas despesas". */
  const [ultimasCount, setUltimasCount] = useState<5 | 10 | 15>(5);

  // Personalização do resumo: persiste só neste aparelho.
  useEffect(() => {
    try {
      localStorage.setItem(RESUMO_CONFIG_KEY, JSON.stringify(resumoConfig));
    } catch {
      // armazenamento indisponível — segue sem salvar
    }
  }, [resumoConfig]);

  // Resumo com as opções de valores da configuração: ignorados entram
  // (ou não) nos totais; sem saldo inicial, o Saldo atual é só o
  // acumulado dos lançamentos.
  const summary = useMemo(
    () => summarizeMonth(state, year, month, { includeIgnored: resumoConfig.includeIgnorados }),
    [state, year, month, resumoConfig.includeIgnorados],
  );
  // Mês fechado? Mostra o selo e o botão vira "Mês fechado".
  const closedMonth = useMemo(() => closedMonthOf(state, year, month), [state, year, month]);
  const acumulado = useMemo(() => {
    const raw = accumulatedBalance(state, year, month, { includeIgnored: resumoConfig.includeIgnorados });
    return resumoConfig.includeOpeningBalance ? raw : raw - state.openingBalance;
  }, [state, year, month, resumoConfig.includeIgnorados, resumoConfig.includeOpeningBalance]);

  // ── Previsão do mês (realizado x previsto) ──────────────────────────
  // "Realizado" = só status pago; "previsto" = pendente + atrasado (ainda
  // não efetivados). O cartão mostra o total, mas deixa claro quanto já
  // foi pago e quanto falta — em meses futuros tudo é previsto.
  const split = useMemo(
    () => summarizeMonthSplit(state, year, month, { includeIgnored: resumoConfig.includeIgnorados }),
    [state, year, month, resumoConfig.includeIgnorados],
  );
  // Previsão de fechamento do mês: saldo acumulado até o mês anterior +
  // o total deste mês (realizado + previsto). É o saldo em que o mês deve
  // fechar se tudo o que está pendente se confirmar.
  const fechamentoPrevisto = useMemo(() => {
    const prevYear = month === 1 ? year - 1 : year;
    const prevMonth = month === 1 ? 12 : month - 1;
    const accPrev = accumulatedBalance(state, prevYear, prevMonth, {
      includeIgnored: resumoConfig.includeIgnorados,
    });
    const base = resumoConfig.includeOpeningBalance ? accPrev : accPrev - state.openingBalance;
    return base + summary.saldoMes;
  }, [
    state,
    year,
    month,
    resumoConfig.includeIgnorados,
    resumoConfig.includeOpeningBalance,
    summary.saldoMes,
  ]);
  const reserva = useMemo(() => totalReserva(state), [state]);
  const byCategory = useMemo(() => spentByCategory(state, year, month), [state, year, month]);
  const txs = useMemo(() => {
    const all = monthTransactions(state, year, month);
    const filtered = selectedCategoryId ? all.filter((t) => t.categoryId === selectedCategoryId) : all;
    return [...filtered].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  }, [state, year, month, selectedCategoryId]);

  /** Últimas despesas (qualquer mês), mais recentes primeiro. */
  const ultimasDespesas = useMemo(
    () =>
      state.transactions
        .filter((t) => t.type === 'despesa' && !t.ignored)
        .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))
        .slice(0, ultimasCount),
    [state, ultimasCount],
  );

  const yearly = useMemo(() => {
    const summaries = yearSummaries(state, year);
    return summaries.map((s, i) => ({
      mes: MONTHS_SHORT[i],
      Receitas: s.receitas,
      Despesas: s.despesas,
      'Saldo Acumulado': accumulatedBalance(state, year, i + 1),
    }));
  }, [state, year]);

  // Detalhamento do cartão aberto ("Ver origem") — listas e totais vêm de
  // cardDetail (lib/dashboard-detail.ts); a soma bate com o cartão. As
  // opções de valores do Resumo vão junto, para o modal bater com o
  // cartão exibido.
  const detail = useMemo(
    () =>
      detailKind && detailKind !== 'previsto'
        ? cardDetail(state, year, month, detailKind, {
            includeIgnored: resumoConfig.includeIgnorados,
            includeOpeningBalance: resumoConfig.includeOpeningBalance,
          })
        : null,
    [state, year, month, detailKind, resumoConfig.includeIgnorados, resumoConfig.includeOpeningBalance],
  );

  // Resumo: cartões visíveis e ordem das 3 células pequenas.
  const resumoHidden = (key: ResumoKey) => resumoConfig.hidden.includes(key);
  const visibleResumoCells = resumoConfig.order.filter((k) => !resumoConfig.hidden.includes(k));
  // Modo Simples: sempre as 3 células essenciais, empilhadas em lista
  // para os números ficarem grandes (ignora a personalização do Resumo).
  const resumoCells: ResumoCellKey[] = simples ? ['receitas', 'despesas', 'saldo-mes'] : visibleResumoCells;
  const resumoView = simples ? 'lista' : resumoConfig.view;
  const resumoAllHidden = !simples && resumoHidden('saldo-atual') && visibleResumoCells.length === 0;
  const toggleResumoHidden = (key: ResumoKey) =>
    setResumoConfig((cur) => ({
      ...cur,
      hidden: cur.hidden.includes(key)
        ? cur.hidden.filter((k) => k !== key)
        : [...cur.hidden, key],
    }));
  const moveResumoCell = (key: ResumoCellKey, dir: -1 | 1) =>
    setResumoConfig((cur) => {
      const idx = cur.order.indexOf(key);
      const next = idx + dir;
      if (idx < 0 || next < 0 || next >= cur.order.length) return cur;
      const order = [...cur.order];
      [order[idx], order[next]] = [order[next], order[idx]];
      return { ...cur, order };
    });

  // Uma célula pequena do resumo (botão que abre o detalhamento).
  const resumoCell = (key: ResumoCellKey) => {
    // Modo Simples: números bem maiores (empilhados em lista).
    const numCls = simples ? 'text-2xl' : 'text-base sm:text-lg';
    const baseCls =
      'rounded-2xl px-3 py-1 text-center focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent sm:text-left';
    if (key === 'receitas') {
      return (
        <button
          key={key}
          type="button"
          onClick={() => setDetailKind('receitas')}
          aria-label="Ver origem das receitas"
          className={baseCls}
        >
          <span className="flex items-center justify-center gap-1 text-xs font-medium text-slate-500 sm:justify-start dark:text-zinc-400">
            <TrendingUp className="h-3.5 w-3.5 text-emerald-500" /> Receitas
          </span>
          <span className={`mt-0.5 block truncate ${numCls} font-bold text-emerald-600 tabular-nums dark:text-emerald-400`}>
            <Money value={summary.receitas} />
          </span>
          <span className="block truncate text-[11px] text-slate-400">
            {receitasCount} {receitasCount === 1 ? 'lançamento' : 'lançamentos'}
          </span>
          <span className="block truncate text-[11px]">
            <span className="font-semibold text-emerald-600 dark:text-emerald-400">
              <Money value={split.receitasRealizado} /> recebidos
            </span>
            {split.receitasPrevisto > 0 ? (
              <>
                {' · '}
                <span className="font-semibold text-amber-600 dark:text-amber-400">
                  <Money value={split.receitasPrevisto} /> a receber
                </span>
              </>
            ) : (
              ' · tudo recebido'
            )}
          </span>
          <span className="mt-0.5 block text-[11px] font-semibold text-accent">Ver origem ›</span>
        </button>
      );
    }
    if (key === 'despesas') {
      return (
        <button
          key={key}
          type="button"
          onClick={() => setDetailKind('despesas')}
          aria-label="Ver origem das despesas"
          className={baseCls}
        >
          <span className="flex items-center justify-center gap-1 text-xs font-medium text-slate-500 sm:justify-start dark:text-zinc-400">
            <TrendingDown className="h-3.5 w-3.5 text-rose-500" /> Despesas
          </span>
          <span className={`mt-0.5 block truncate ${numCls} font-bold text-rose-600 tabular-nums dark:text-rose-400`}>
            <Money value={summary.despesas} />
          </span>
          <span className="block truncate text-[11px]">
            <span className="font-semibold text-emerald-600 dark:text-emerald-400">
              <Money value={split.despesasRealizado} /> pagos
            </span>
            {split.despesasPrevisto > 0 ? (
              <>
                {' · '}
                <span className="font-semibold text-amber-600 dark:text-amber-400">
                  <Money value={split.despesasPrevisto} /> a pagar
                </span>
              </>
            ) : (
              ' · tudo pago'
            )}
          </span>
          <span className="block truncate text-[11px] text-slate-400">
            {summary.receitas > 0 ? `${Math.round(compromisso * 100)}% da renda` : 'Sem receitas no mês'}
          </span>
          <span className="mt-0.5 block text-[11px] font-semibold text-accent">Ver origem ›</span>
        </button>
      );
    }
    return (
      <button
        key={key}
        type="button"
        onClick={() => setDetailKind('saldo-mes')}
        aria-label="Ver origem do saldo do mês"
        className={baseCls}
      >
        <span className="flex items-center justify-center gap-1 text-xs font-medium text-slate-500 sm:justify-start dark:text-zinc-400">
          <Landmark className="h-3.5 w-3.5 text-slate-400" /> Saldo do mês
        </span>
        <span
          className={`mt-0.5 block truncate ${numCls} font-bold tabular-nums ${
            split.saldoRealizado >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
          }`}
        >
          <Money value={split.saldoRealizado} />
        </span>
        <span className="block truncate text-[11px] text-slate-400">
          Realizado · previsão de fechamento:{' '}
          <span className="font-semibold text-slate-600 dark:text-zinc-300">
            <Money value={fechamentoPrevisto} />
          </span>
        </span>
        <span className="block truncate text-[11px] text-slate-400">
          {summary.saldoMes >= 0 ? 'Sobrou no mês' : 'Gastou mais do que entrou'}
        </span>
        <span className="mt-0.5 block text-[11px] font-semibold text-accent">Ver origem ›</span>
      </button>
    );
  };

  const compromisso = summary.receitas > 0 ? summary.despesas / summary.receitas : 0;
  const compromissoTone = compromisso < 0.7 ? 'green' : compromisso < 0.9 ? 'amber' : 'red';
  const totalGastoMes = byCategory.reduce((s, c) => s + c.total, 0);
  const selectedCategoryName = selectedCategoryId
    ? state.categories.find((c) => c.id === selectedCategoryId)?.name ?? 'Categoria'
    : null;

  // ── Saldo previsto no fim do mês ────────────────────────────────────────
  // Saldo acumulado até o mês anterior + receitas e despesas PLANEJADAS
  // deste mês (valores da grade ou teto mensal da categoria). Sem nada
  // planejado, não há previsão — mostra-se só o saldo atual. As partes
  // da conta ficam guardadas para o detalhamento ("Ver composição").
  const previsto = useMemo(() => {
    const plannedFor = (kind: 'receita' | 'despesa') =>
      state.categories
        .filter((c) => (kind === 'receita' ? c.kind === 'receita' : c.kind !== 'receita'))
        .reduce((s, c) => s + (plannedAmount(state, c.id, year, month) || c.budgetMonthly || 0), 0);
    const plannedReceitas = plannedFor('receita');
    const plannedDespesas = plannedFor('despesa');
    if (plannedReceitas === 0 && plannedDespesas === 0) return null;
    const prevYear = month === 1 ? year - 1 : year;
    const prevMonth = month === 1 ? 12 : month - 1;
    const acumuladoAnterior = accumulatedBalance(state, prevYear, prevMonth);
    return {
      total: acumuladoAnterior + plannedReceitas - plannedDespesas,
      acumuladoAnterior,
      plannedReceitas,
      plannedDespesas,
      prevYear,
      prevMonth,
    };
  }, [state, year, month]);

  // ── Economia mensal ────────────────────────────────────────────────
  // % economizada no mês = (receitas − despesas) ÷ receitas, com as
  // receitas/despesas CONSIDERADAS nas linhas abaixo. Reutiliza as opções
  // do Resumo: "Considerar saldo inicial" soma o saldo inicial às receitas
  // consideradas; "Considerar ignoradas" já vem no summary; com "Exibir
  // valores previstos" ligado e valores planejados no mês, usa os valores
  // PLANEJADOS (a economia passa a ser a prevista). Sem receitas
  // consideradas, a economia é 0% — nenhum valor é inventado.
  const economia = useMemo(() => {
    const usePrevisto = resumoConfig.showPrevista && previsto !== null;
    const receitasCons = usePrevisto
      ? previsto.plannedReceitas
      : summary.receitas + (resumoConfig.includeOpeningBalance ? state.openingBalance : 0);
    const despesasCons = usePrevisto ? previsto.plannedDespesas : summary.despesas;
    const pct = receitasCons > 0 ? ((receitasCons - despesasCons) / receitasCons) * 100 : 0;
    return { pct, receitasCons, despesasCons, usePrevisto };
  }, [summary, previsto, resumoConfig.showPrevista, resumoConfig.includeOpeningBalance, state.openingBalance]);

  // ── Contas e cartões (fatura do mês por cartão) ─────────────────────────
  const contas = useMemo(
    () =>
      state.cards.map((card) => {
        const fatura = monthTransactions(state, year, month)
          .filter((t) => t.cardId === card.id && t.type === 'despesa' && !t.ignored)
          .reduce((s, t) => s + t.amount, 0);
        return { card, fatura, usoLimite: card.limit > 0 ? fatura / card.limit : 0 };
      }),
    [state, year, month],
  );
  const reservaTarget = useMemo(() => state.goals.reduce((s, g) => s + g.target, 0), [state]);

  /** Resumo dos cartões do mês (faturas, limites, % usado). */
  const resumoCartoes = useMemo(() => cardsSummary(state, year, month), [state, year, month]);

  /** Despesas pendentes do mês exibido (pendente + atrasado, sem ignorados). */
  const pendentesMes = useMemo(() => {
    const list = monthTransactions(state, year, month).filter(
      (t) => t.type === 'despesa' && !t.ignored && t.status !== 'pago',
    );
    return {
      count: list.length,
      total: list.reduce((s, t) => s + t.amount, 0),
      atrasadas: list.filter((t) => t.status === 'atrasado').length,
    };
  }, [state, year, month]);

  const budgeted = useMemo(
    () =>
      state.categories
        .filter((c) => c.budgetMonthly !== undefined && c.budgetMonthly !== null)
        .map((c) => {
          const realizado = monthTransactions(state, year, month)
            .filter((t) => t.categoryId === c.id && t.type === 'despesa' && !t.ignored)
            .reduce((s, t) => s + t.amount, 0);
          return { category: c, realizado, teto: c.budgetMonthly as number };
        }),
    [state, year, month],
  );

  const handleSliceClick = (data: unknown) => {
    const payload = (data as { payload?: { categoryId?: string } } | null)?.payload;
    const id = payload?.categoryId;
    if (id) setSelectedCategoryId((cur) => (cur === id ? null : id));
  };

  const handleDelete = (tx: Transaction) => {
    // Parcela de grupo com seguintes abre o pop-up (só esta ou esta e
    // as seguintes); senão exclui direto.
    requestDeleteTx(tx);
  };

  const receitasCount = txs.filter((t) => t.type === 'receita').length;

  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-5">
      {/* ── Cabeçalho ─────────────────────────────────────────── */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Visão geral</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Receitas, despesas e saldo do mês — tudo em um só lugar.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!simples && closedMonth && (
            <span className="flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-2 text-xs font-semibold text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
              <Lock className="h-3.5 w-3.5" /> Fechado
            </span>
          )}
          {!simples && (
            <button
              type="button"
              onClick={() => {
                setClosingMonth({ year, month });
                setPage('fechamento');
              }}
              className="flex items-center gap-1.5 rounded-full border border-slate-200/80 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-sm transition hover:shadow focus:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:border-zinc-800 dark:bg-[#18181B] dark:text-zinc-200"
            >
              <CalendarCheck className="h-4 w-4 text-accent" />
              {closedMonth ? 'Mês fechado' : 'Fechar o mês'}
            </button>
          )}
          <MonthNav
            year={year}
            month={month}
            onChange={(y, m) => {
              setYear(y);
              setMonth(m);
              setSelectedCategoryId(null);
            }}
          />
        </div>
      </div>

      {/* ── Saldo em destaque ───────────────────────────────────
          Saldo atual em destaque no topo + saldo previsto e o resumo
          mensal (receitas / despesas / saldo do mês) limpo. */}
      {resumoAllHidden ? (
        <Card className="p-4 sm:p-5">
          <EmptyState
            icon={Wallet}
            title="Resumo oculto"
            description="Você ocultou todos os cartões do resumo. Reative-os na personalização."
            actionLabel="Mostrar resumo"
            onAction={() => setResumoConfig(DEFAULT_RESUMO_CONFIG)}
          />
        </Card>
      ) : (
      <section className="overflow-hidden rounded-3xl border border-slate-200/80 border-t-[3px] border-t-accent bg-white shadow-[0_1px_3px_rgba(15,23,42,0.06),0_8px_24px_-8px_rgba(15,23,42,0.10)] dark:border-zinc-800 dark:border-t-accent dark:bg-[#18181B]">
        {!simples && !resumoHidden('saldo-atual') && (
        <div className="bg-accent-softer px-5 pt-5 pb-4 sm:px-6">
          <div className="flex items-start justify-between gap-3">
            <button
              type="button"
              onClick={() => setDetailKind('saldo-atual')}
              aria-label="Ver origem do saldo atual"
              className="min-w-0 rounded-2xl text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-accent-deep">
                <Wallet className="h-3.5 w-3.5" /> Saldo atual
              </span>
              <span className="mt-1 block text-3xl font-extrabold tracking-tight text-slate-900 tabular-nums sm:text-4xl dark:text-white">
                <Money value={acumulado} />
              </span>
              <span className="mt-1 block text-xs text-slate-500 dark:text-zinc-400">
                {acumulado >= 0 ? 'Saldo acumulado desde o início' : 'Saldo acumulado negativo — atenção ao mês'}
              </span>
              <span className="mt-1.5 block text-xs font-semibold text-accent">Ver origem ›</span>
            </button>
            {previsto !== null && resumoConfig.showPrevista ? (
              <button
                type="button"
                onClick={() => setDetailKind('previsto')}
                aria-label="Ver composição do saldo previsto"
                className="shrink-0 rounded-2xl bg-white/70 px-3 py-2 text-right shadow-sm transition hover:shadow focus:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:bg-zinc-900/60"
              >
                <span className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-zinc-400">
                  Saldo previsto
                </span>
                <span className="block text-base font-bold text-slate-900 tabular-nums dark:text-white">
                  <Money value={previsto.total} />
                </span>
                <span className="block text-[11px] text-slate-500 dark:text-zinc-400">no fim do mês</span>
                <span className="mt-0.5 block text-[11px] font-semibold text-accent">Ver composição ›</span>
              </button>
            ) : previsto === null && resumoConfig.showPrevista ? (
              <div className="shrink-0 rounded-2xl bg-white/70 px-3 py-2 text-right shadow-sm dark:bg-zinc-900/60">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-zinc-400">
                  Saldo previsto
                </p>
                <p className="mt-0.5 max-w-[10rem] text-xs leading-snug text-slate-500 dark:text-zinc-400">
                  Planeje valores na grade para ver a previsão do fim do mês.
                </p>
              </div>
            ) : null}
          </div>
        </div>
        )}
        {resumoCells.length > 0 && (
          <div
            className={`grid px-2 py-3 ${
              resumoView === 'lista'
                ? 'divide-y divide-slate-100 dark:divide-zinc-800'
                : 'divide-x divide-slate-100 dark:divide-zinc-800'
            }`}
            style={{
              gridTemplateColumns: `repeat(${
                resumoView === 'lista' ? 1 : resumoCells.length
              }, minmax(0, 1fr))`,
            }}
          >
            {resumoCells.map((key) => resumoCell(key))}
          </div>
        )}
      </section>
      )}

      {/* ── Configurar visão geral ───────────────────────────────
          Abre o modal com cartões, seções, atalhos, exibição e opções de
          valores do Resumo. Vale só neste aparelho (localStorage).
          Modo Simples: escondido (o resumo simples é fixo). */}
      {!simples && (
      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => setCustomizingResumo(true)}
          className="flex items-center gap-1.5 rounded-full px-2 py-1 text-xs font-semibold text-slate-400 transition hover:text-slate-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:text-zinc-500 dark:hover:text-zinc-300"
        >
          <Settings2 className="h-3.5 w-3.5" /> Configurar visão geral
        </button>
      </div>
      )}

      {/* ── Evolução — receitas e despesas ─────────────────────
          Gráfico do Resumo: realizado x previsto, dos últimos meses
          até os próximos lançamentos. O tipo é trocado no próprio
          gráfico e fica salvo neste aparelho; as cores seguem a
          configuração "Gráfico do Resumo" (tema ou neon).
          Modo Simples: escondido. */}
      {!simples && <ResumoChart />}

      {/* ── Alerta de pendentes ──────────────────────────────────
          Só aparece quando há despesas pendentes no mês exibido.
          "Verificar" leva para Despesas já filtrada (pendente + atrasado,
          no mesmo mês) — ver o handoff em lib/txmonth-handoff.ts. */}
      {!simples && !resumoHidden('alerta-pendentes') && pendentesMes.count > 0 && (
        <Card className="border-amber-200/80 p-4 sm:p-5 dark:border-amber-500/30">
          <div className="flex flex-wrap items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-amber-100 text-amber-600 dark:bg-amber-500/10 dark:text-amber-400">
              <AlertTriangle className="h-5 w-5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold text-slate-900 dark:text-white">
                {pendentesMes.count} {pendentesMes.count === 1 ? 'despesa pendente' : 'despesas pendentes'} no
                total de <Money value={pendentesMes.total} />
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {pendentesMes.atrasadas > 0
                  ? `Inclui ${pendentesMes.atrasadas} ${pendentesMes.atrasadas === 1 ? 'vencida' : 'vencidas'} — confira antes do vencimento.`
                  : 'Nenhuma vencida neste mês — confira antes do vencimento.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setTxMonthInitial({ status: 'nao-pagas', year, month });
                setPage('despesas');
              }}
              className="shrink-0 rounded-xl bg-amber-500 px-4 py-2 text-sm font-semibold text-white transition hover:bg-amber-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
            >
              Verificar
            </button>
          </div>
        </Card>
      )}

      {/* ── Atalhos ──────────────────────────────────────────────
          Atalhos para Contas, Gráficos e Calendário; cada um pode ser
          ligado/desligado em "Configurar visão geral". A linha some
          quando os três atalhos estão desligados. */}
      {!simples && (['atalho-contas', 'atalho-graficos', 'atalho-calendario'] as AtalhoKey[]).some(
        (k) => !resumoConfig.hidden.includes(k),
      ) && (
          <div className="flex flex-wrap gap-2">
            {!resumoConfig.hidden.includes('atalho-contas') && (
              <button
                type="button"
                onClick={() => setPage('contas')}
                className="flex items-center gap-1.5 rounded-full border border-slate-200/80 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm transition hover:shadow focus:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:border-zinc-800 dark:bg-[#18181B] dark:text-zinc-200"
              >
                <Landmark className="h-3.5 w-3.5 text-accent" /> Contas
              </button>
            )}
            {!resumoConfig.hidden.includes('atalho-graficos') && (
              <button
                type="button"
                onClick={() => setPage('graficos')}
                className="flex items-center gap-1.5 rounded-full border border-slate-200/80 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm transition hover:shadow focus:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:border-zinc-800 dark:bg-[#18181B] dark:text-zinc-200"
              >
                <TrendingUp className="h-3.5 w-3.5 text-accent" /> Gráficos
              </button>
            )}
            {!resumoConfig.hidden.includes('atalho-calendario') && (
              <button
                type="button"
                onClick={() => setPage('calendario')}
                className="flex items-center gap-1.5 rounded-full border border-slate-200/80 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm transition hover:shadow focus:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:border-zinc-800 dark:bg-[#18181B] dark:text-zinc-200"
              >
                <CalendarDays className="h-3.5 w-3.5 text-accent" /> Calendário
              </button>
            )}
          </div>
        )}

      {/* ── Economia mensal ─────────────────────────────────────
          % economizada no mês, com as receitas/despesas consideradas.
          A engrenagem abre a mesma tela "Configurar visão geral" — as
          opções de valores são as mesmas do Resumo, sem duplicar telas. */}
      {!simples && !resumoHidden('economia') && (
        <Card className="p-4 sm:p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="font-semibold text-slate-900 dark:text-white">Economia mensal</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {economia.usePrevisto
                  ? 'Com os valores previstos do mês.'
                  : 'Quanto das receitas do mês sobrou depois das despesas.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setCustomizingResumo(true)}
              aria-label="Configurar economia mensal"
              title="Configurar economia mensal"
              className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
            >
              <Settings2 className="h-4 w-4" />
            </button>
          </div>
          <p
            className={`mt-3 text-3xl font-extrabold tracking-tight tabular-nums ${
              economia.pct >= 0
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-rose-600 dark:text-rose-400'
            }`}
          >
            {Math.round(Math.abs(economia.pct))}%
          </p>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {economia.pct >= 0 ? 'economizado no mês' : 'acima das receitas no mês'}
          </p>
          <dl className="mt-3 space-y-1.5 border-t border-slate-100 pt-3 text-sm dark:border-zinc-800">
            <div className="flex items-baseline justify-between gap-2">
              <dt className="text-slate-600 dark:text-zinc-300">Receitas consideradas</dt>
              <dd className="shrink-0 font-semibold tabular-nums text-slate-900 dark:text-white">
                <Money value={economia.receitasCons} />
              </dd>
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <dt className="text-slate-600 dark:text-zinc-300">Despesas consideradas</dt>
              <dd className="shrink-0 font-semibold tabular-nums text-slate-900 dark:text-white">
                <Money value={economia.despesasCons} />
              </dd>
            </div>
          </dl>
          {economia.receitasCons <= 0 && (
            <p className="mt-2 text-xs text-slate-400 dark:text-zinc-500">
              Sem receitas consideradas no mês — a economia fica em 0%.
            </p>
          )}
        </Card>
      )}

      {/* ── Modal "Configurar visão geral" ─────────────────────── */}
      <Modal
        open={customizingResumo}
        onClose={() => setCustomizingResumo(false)}
        title="Configurar visão geral"
      >
        <div className="space-y-5">
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Escolha o que aparece na visão geral e como os valores são calculados. Vale só neste aparelho.
          </p>

          <section>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Cartões do resumo</h3>
            <ul className="mt-2 space-y-2">
              {(['saldo-atual', ...resumoConfig.order] as ResumoKey[]).map((key) => (
                <li key={key} className="flex items-center justify-between gap-2">
                  <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-slate-700 dark:text-zinc-200">
                    <input
                      type="checkbox"
                      checked={!resumoConfig.hidden.includes(key)}
                      onChange={() => toggleResumoHidden(key)}
                      className="h-4 w-4 accent-[var(--accent)]"
                    />
                    {RESUMO_LABEL[key]}
                  </label>
                  {key !== 'saldo-atual' && (
                    <span className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => moveResumoCell(key as ResumoCellKey, -1)}
                        disabled={resumoConfig.order.indexOf(key as ResumoCellKey) === 0}
                        aria-label={`Mover ${RESUMO_LABEL[key]} para cima`}
                        className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-30 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
                      >
                        <ChevronUp className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveResumoCell(key as ResumoCellKey, 1)}
                        disabled={resumoConfig.order.indexOf(key as ResumoCellKey) === resumoConfig.order.length - 1}
                        aria-label={`Mover ${RESUMO_LABEL[key]} para baixo`}
                        className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-30 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
                      >
                        <ChevronDown className="h-4 w-4" />
                      </button>
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </section>

          <section>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Seções da visão geral</h3>
            <ul className="mt-2 space-y-2">
              {(['economia', 'ultimas', 'alerta-pendentes', 'contas-cartoes'] as ResumoSectionKey[]).map((key) => (
                <li key={key}>
                  <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-slate-700 dark:text-zinc-200">
                    <input
                      type="checkbox"
                      checked={!resumoConfig.hidden.includes(key)}
                      onChange={() => toggleResumoHidden(key)}
                      className="h-4 w-4 accent-[var(--accent)]"
                    />
                    {RESUMO_LABEL[key]}
                  </label>
                </li>
              ))}
            </ul>
          </section>

          <section>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Atalhos</h3>
            <ul className="mt-2 space-y-2">
              {(['atalho-contas', 'atalho-graficos', 'atalho-calendario'] as AtalhoKey[]).map((key) => (
                <li key={key}>
                  <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-slate-700 dark:text-zinc-200">
                    <input
                      type="checkbox"
                      checked={!resumoConfig.hidden.includes(key)}
                      onChange={() => toggleResumoHidden(key)}
                      className="h-4 w-4 accent-[var(--accent)]"
                    />
                    {RESUMO_LABEL[key]}
                  </label>
                </li>
              ))}
            </ul>
          </section>

          <section>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Exibição do resumo</h3>
            <div
              role="group"
              aria-label="Exibição do resumo"
              className="mt-2 flex rounded-full bg-slate-100 p-1 dark:bg-zinc-800"
            >
              {(
                [
                  ['grade', 'Grade'],
                  ['lista', 'Lista'],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={resumoConfig.view === value}
                  onClick={() => setResumoConfig((cur) => ({ ...cur, view: value }))}
                  className={`flex-1 rounded-full px-3 py-1.5 text-xs font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                    resumoConfig.view === value
                      ? 'bg-white text-slate-900 shadow-sm dark:bg-zinc-900 dark:text-white'
                      : 'text-slate-500 hover:text-slate-700 dark:text-zinc-400 dark:hover:text-zinc-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </section>

          <section>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Valores</h3>
            <ul className="mt-2 space-y-2">
              <li>
                <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-slate-700 dark:text-zinc-200">
                  <input
                    type="checkbox"
                    checked={resumoConfig.showPrevista}
                    onChange={(e) => setResumoConfig((cur) => ({ ...cur, showPrevista: e.target.checked }))}
                    className="h-4 w-4 accent-[var(--accent)]"
                  />
                  Exibir valores previstos
                </label>
              </li>
              <li>
                <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-slate-700 dark:text-zinc-200">
                  <input
                    type="checkbox"
                    checked={resumoConfig.includeIgnorados}
                    onChange={(e) => setResumoConfig((cur) => ({ ...cur, includeIgnorados: e.target.checked }))}
                    className="h-4 w-4 accent-[var(--accent)]"
                  />
                  Considerar ignoradas nos totais
                </label>
              </li>
              <li>
                <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-slate-700 dark:text-zinc-200">
                  <input
                    type="checkbox"
                    checked={resumoConfig.includeOpeningBalance}
                    onChange={(e) =>
                      setResumoConfig((cur) => ({ ...cur, includeOpeningBalance: e.target.checked }))
                    }
                    className="h-4 w-4 accent-[var(--accent)]"
                  />
                  Considerar saldo inicial
                </label>
              </li>
            </ul>
            <p className="mt-3 text-xs leading-relaxed text-slate-400 dark:text-zinc-500">
              Não há opção de transferências entre perfis nem de deduzir saldo das entradas: o modelo não
              tem perfis de transferência nem esse conceito.
            </p>
          </section>

          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => setResumoConfig(DEFAULT_RESUMO_CONFIG)}
              className="text-xs font-semibold text-accent transition hover:opacity-80 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              Restaurar padrão
            </button>
            <button
              type="button"
              onClick={() => setCustomizingResumo(false)}
              className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-white transition hover:bg-accent-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              Concluir
            </button>
          </div>
        </div>
      </Modal>

      {/* ── Contas e cartões ───────────────────────────────────
          Cada cartão é um cartão com a fatura do mês e o uso do limite;
          a reserva aparece junto, com o progresso das metas. A seção pode
          ser ocultada em "Configurar visão geral". */}
      {!simples && !resumoHidden('contas-cartoes') && (
      <section aria-label="Contas e cartões">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="font-semibold text-slate-900 dark:text-white">Contas e cartões</h2>
          <button
            type="button"
            onClick={() => setPage('cartoes')}
            className="flex items-center gap-0.5 text-xs font-semibold text-accent transition hover:opacity-80"
          >
            Ver cartões <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
        {/* Resumo dos cartões: totais do mês, próxima fatura, limites. */}
        {contas.length > 0 && (
          <Card className="mb-3 p-4 sm:p-5">
            <div className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
              <div>
                <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">
                  Fatura total · {resumoCartoes.faturaMesLabel}
                </p>
                <p className="mt-0.5 text-base font-bold text-slate-900 tabular-nums dark:text-white">
                  <Money value={resumoCartoes.faturaMes} />
                </p>
              </div>
              <div>
                <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">
                  Próxima fatura · {resumoCartoes.proximaFaturaLabel}
                </p>
                <p className="mt-0.5 text-base font-bold text-slate-900 tabular-nums dark:text-white">
                  <Money value={resumoCartoes.proximaFatura} />
                </p>
              </div>
              <div>
                <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">Limite total</p>
                <p className="mt-0.5 text-base font-bold text-slate-900 tabular-nums dark:text-white">
                  <Money value={resumoCartoes.limiteTotal} />
                </p>
              </div>
              <div>
                <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">Faturas a pagar</p>
                <p className="mt-0.5 text-base font-bold text-slate-900 tabular-nums dark:text-white">
                  <Money value={resumoCartoes.faturasAPagar} />
                </p>
                <p className="text-[11px] text-slate-400">
                  {resumoCartoes.faturasAPagarCount}{' '}
                  {resumoCartoes.faturasAPagarCount === 1 ? 'parcela não paga' : 'parcelas não pagas'}
                </p>
              </div>
              <div>
                <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">Limite disponível</p>
                <p className="mt-0.5 text-base font-bold text-slate-900 tabular-nums dark:text-white">
                  <Money value={resumoCartoes.limiteDisponivel} />
                </p>
              </div>
              <div>
                <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">
                  {Math.round(resumoCartoes.usoPct)}% do limite usado
                </p>
                <div className="mt-2">
                  <ProgressBar
                    value={resumoCartoes.usoPct}
                    tone={resumoCartoes.usoPct < 70 ? 'green' : resumoCartoes.usoPct < 90 ? 'amber' : 'red'}
                  />
                </div>
              </div>
            </div>
          </Card>
        )}
        {contas.length === 0 && state.goals.length === 0 ? (
          <Card className="p-4 sm:p-5">
            <EmptyState
              icon={CreditCard}
              title="Nenhum cartão ou meta ainda"
              description="Cadastre um cartão para acompanhar a fatura do mês e crie metas para acompanhar a reserva."
              actionLabel="Adicionar primeiro cartão"
              onAction={() => setPage('cartoes')}
            />
          </Card>
        ) : (
          <div className="flex snap-x snap-mandatory gap-3 overflow-x-auto pb-1 sm:grid sm:grid-cols-2 sm:overflow-visible lg:grid-cols-3">
            {contas.map(({ card, fatura, usoLimite }) => (
              <button
                key={card.id}
                type="button"
                onClick={() => setPage('cartoes')}
                className="w-64 shrink-0 snap-start rounded-3xl border border-slate-200/80 bg-white p-4 text-left shadow-[0_1px_3px_rgba(15,23,42,0.06),0_4px_16px_-4px_rgba(15,23,42,0.08)] transition hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-accent sm:w-auto dark:border-zinc-800 dark:bg-[#18181B]"
              >
                <span className="flex items-center gap-2.5">
                  <span
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl text-white"
                    style={{ backgroundColor: card.color }}
                  >
                    <CreditCard className="h-5 w-5" />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-bold text-slate-900 dark:text-white">
                      {card.name}
                    </span>
                    <span className="block text-xs text-slate-500 dark:text-zinc-400">
                      {ownerLabel(card.holder, state.memberNames)} · vence dia {card.dueDay}
                    </span>
                  </span>
                </span>
                <span className="mt-3 block text-xs font-medium text-slate-500 dark:text-zinc-400">
                  Fatura do mês
                </span>
                <span className="block text-lg font-bold text-slate-900 tabular-nums dark:text-white">
                  <Money value={fatura} />
                </span>
                <span className="mt-2 block">
                  <ProgressBar value={usoLimite * 100} tone={usoLimite < 0.7 ? 'green' : usoLimite < 0.9 ? 'amber' : 'red'} />
                </span>
                <span className="mt-1 block text-[11px] text-slate-400">
                  {Math.round(usoLimite * 100)}% do limite de <Money value={card.limit} />
                </span>
              </button>
            ))}
            <button
              type="button"
              onClick={() => setPage('metas')}
              className="w-64 shrink-0 snap-start rounded-3xl border border-slate-200/80 bg-white p-4 text-left shadow-[0_1px_3px_rgba(15,23,42,0.06),0_4px_16px_-4px_rgba(15,23,42,0.08)] transition hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-accent sm:w-auto dark:border-zinc-800 dark:bg-[#18181B]"
            >
              <span className="flex items-center gap-2.5">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-accent text-white">
                  <PiggyBank className="h-5 w-5" />
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-bold text-slate-900 dark:text-white">Reserva</span>
                  <span className="block text-xs text-slate-500 dark:text-zinc-400">
                    {state.goals.length} {state.goals.length === 1 ? 'meta' : 'metas'} ativas
                  </span>
                </span>
              </span>
              <span className="mt-3 block text-xs font-medium text-slate-500 dark:text-zinc-400">
                Total em reserva
              </span>
              <span className="block text-lg font-bold text-slate-900 tabular-nums dark:text-white">
                <Money value={reserva} />
              </span>
              <span className="mt-2 block">
                <ProgressBar
                  value={reservaTarget > 0 ? (reserva / reservaTarget) * 100 : 0}
                  tone="accent"
                />
              </span>
              <span className="mt-1 block text-[11px] text-slate-400">
                {reservaTarget > 0 ? (
                  <>
                    <Money value={reserva} /> de <Money value={reservaTarget} /> em metas
                  </>
                ) : (
                  'Crie metas para acompanhar a reserva'
                )}
              </span>
            </button>
          </div>
        )}
      </section>
      )}

      {/* ── Gastos por categoria ────────────────────────────────
          Lista com ícone, barra de progresso e valor (estilo MF),
          mantendo o donut clicável e o filtro por categoria.
          Modo Simples: escondido (junto com Evolução no ano e
          Comprometimento da renda, que vivem no mesmo grid). */}
      {!simples && (
      <div className="grid gap-5 lg:grid-cols-5">
        <Card className="p-4 rounded-3xl sm:p-5 lg:col-span-2">
          <h2 className="font-semibold text-slate-900 dark:text-white">Gastos por categoria</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Toque numa fatia ou numa linha para filtrar os lançamentos do mês.
          </p>
          {byCategory.length === 0 ? (
            <div className="py-6">
              <EmptyState
                icon={Receipt}
                title="Sem despesas neste mês"
                description="Quando houver gastos, eles aparecem aqui por categoria."
              />
            </div>
          ) : (
            <>
              <div className="relative mx-auto h-52 w-full max-w-xs">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={byCategory}
                      dataKey="total"
                      nameKey="name"
                      innerRadius={56}
                      outerRadius={84}
                      paddingAngle={2}
                      strokeWidth={0}
                      onClick={handleSliceClick}
                      className="cursor-pointer outline-none"
                    >
                      {byCategory.map((c) => (
                        <Cell
                          key={c.categoryId}
                          fill={c.color}
                          stroke={
                            selectedCategoryId === c.categoryId ? 'var(--accent)' : 'transparent'
                          }
                          strokeWidth={selectedCategoryId === c.categoryId ? 2 : 0}
                          opacity={
                            selectedCategoryId === null || selectedCategoryId === c.categoryId ? 1 : 0.35
                          }
                        />
                      ))}
                    </Pie>
                    <Tooltip formatter={(value) => formatBRL(Number(value))} />
                  </PieChart>
                </ResponsiveContainer>
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-xs text-slate-500 dark:text-slate-400">Total gasto</span>
                  <span className="text-lg font-bold text-accent-deep">
                    <Money value={totalGastoMes} />
                  </span>
                </div>
              </div>
              <ul className="mt-3 space-y-3">
                {byCategory.map((c) => {
                  const pct = totalGastoMes > 0 ? (c.total / totalGastoMes) * 100 : 0;
                  const cat = state.categories.find((x) => x.id === c.categoryId);
                  const Icon = categoryIcon(cat?.icon ?? 'Tag');
                  const selected = selectedCategoryId === c.categoryId;
                  return (
                    <li key={c.categoryId}>
                      <button
                        type="button"
                        onClick={() => setSelectedCategoryId((cur) => (cur === c.categoryId ? null : c.categoryId))}
                        className={`block w-full rounded-2xl px-2 py-2 text-left transition hover:bg-slate-50 dark:hover:bg-zinc-800/70 ${
                          selected ? 'bg-accent-soft ring-1 ring-accent' : ''
                        }`}
                      >
                        <span className="flex items-center gap-3">
                          <span
                            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full"
                            style={{ backgroundColor: `${c.color}22`, color: c.color }}
                          >
                            <Icon className="h-5 w-5" />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="flex items-baseline justify-between gap-2">
                              <span className="min-w-0 line-clamp-2 break-words text-left text-sm font-semibold text-slate-800 dark:text-slate-100">
                                {c.name}
                              </span>
                              <span className="shrink-0 text-sm font-bold text-slate-900 tabular-nums dark:text-white">
                                <Money value={c.total} />
                              </span>
                            </span>
                            <span className="mt-1.5 block">
                              <ProgressBar value={pct} tone="accent" />
                            </span>
                            <span className="mt-1 block text-right text-[11px] text-slate-400">
                              {Math.round(pct)}% dos gastos do mês
                            </span>
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </Card>

        {/* Evolução no ano */}
        <Card className="p-4 rounded-3xl sm:p-5 lg:col-span-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-semibold text-slate-900 dark:text-white">Evolução em {year}</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Receitas e despesas por mês, com o saldo acumulado.
              </p>
            </div>
            <div
              role="group"
              aria-label="Tipo de gráfico"
              className="flex rounded-full bg-slate-100 p-1 dark:bg-zinc-800"
            >
              {(
                [
                  ['barra', 'Barra'],
                  ['linha', 'Linha'],
                  ['area', 'Área'],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={chartType === value}
                  onClick={() => setChartType(value)}
                  className={`rounded-full px-3 py-1 text-xs font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                    chartType === value
                      ? 'bg-white text-slate-900 shadow-sm dark:bg-zinc-900 dark:text-white'
                      : 'text-slate-500 hover:text-slate-700 dark:text-zinc-400 dark:hover:text-zinc-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div className="mt-4 h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={yearly} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.25} vertical={false} />
                <XAxis dataKey="mes" tick={{ fontSize: 12, fill: '#94a3b8' }} tickLine={false} axisLine={false} />
                <YAxis
                  tick={{ fontSize: 12, fill: '#94a3b8' }}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(v: number) => formatBRL(v)}
                  width={92}
                />
                <Tooltip formatter={(value) => formatBRL(Number(value))} />
                <Legend />
                {chartType === 'barra' ? (
                  <>
                    <Bar dataKey="Receitas" fill="#10b981" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="Despesas" fill="#f472b6" radius={[4, 4, 0, 0]} />
                  </>
                ) : chartType === 'linha' ? (
                  <>
                    <Line type="monotone" dataKey="Receitas" stroke="#10b981" strokeWidth={2.5} dot={false} />
                    <Line type="monotone" dataKey="Despesas" stroke="#f472b6" strokeWidth={2.5} dot={false} />
                  </>
                ) : (
                  <>
                    <Area
                      type="monotone"
                      dataKey="Receitas"
                      stroke="#10b981"
                      fill="#10b981"
                      fillOpacity={0.25}
                      strokeWidth={2.5}
                      dot={false}
                    />
                    <Area
                      type="monotone"
                      dataKey="Despesas"
                      stroke="#f472b6"
                      fill="#f472b6"
                      fillOpacity={0.25}
                      strokeWidth={2.5}
                      dot={false}
                    />
                  </>
                )}
                <Line
                  type="monotone"
                  dataKey="Saldo Acumulado"
                  stroke="var(--accent)"
                  strokeWidth={2.5}
                  dot={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>

          {/* Comprometimento da renda */}
          <div className="mt-5 border-t border-slate-100 pt-4 dark:border-zinc-800">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Target className="h-5 w-5 text-slate-400" />
                <h3 className="font-semibold text-slate-900 dark:text-white">Comprometimento da renda</h3>
              </div>
              <span className="text-sm font-semibold text-slate-900 dark:text-white">
                {Math.round(compromisso * 100)}% da renda comprometida
              </span>
            </div>
            <div className="mt-3">
              <ProgressBar value={compromisso * 100} tone={compromissoTone} />
            </div>
            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
              {summary.receitas > 0
                ? `${formatBRL(summary.despesas)} de despesas sobre ${formatBRL(summary.receitas)} de receitas.`
                : 'Sem receitas registradas neste mês — o comprometimento fica em 0%.'}{' '}
              {compromisso < 0.7
                ? 'Situação confortável.'
                : compromisso < 0.9
                  ? 'Atenção: a maior parte da renda já está comprometida.'
                  : 'Alerta: as despesas estão no limite (ou acima) da renda.'}
            </p>
          </div>
        </Card>
      </div>
      )}

      {/* ── Planejado vs Realizado ──────────────────────────────
          Modo Simples: escondido. */}
      {!simples && (
      <Card className="p-4 rounded-3xl sm:p-5">
        <h2 className="font-semibold text-slate-900 dark:text-white">Planejado vs Realizado</h2>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Categorias com teto mensal definido — quanto já foi gasto em relação ao planejado.
        </p>
        {budgeted.length === 0 ? (
          <div className="py-4">
            <EmptyState
              icon={Target}
              title="Nenhuma categoria com teto definido"
              description="Defina um teto mensal nas configurações para acompanhar o gasto de cada categoria."
              actionLabel="Definir teto"
              onAction={() => setPage('config')}
            />
          </div>
        ) : (
          <ul className="mt-4 space-y-4">
            {budgeted.map(({ category, realizado, teto }) => {
              const pct = teto > 0 ? (realizado / teto) * 100 : 0;
              const tone = pct < 70 ? 'green' : pct < 90 ? 'amber' : 'red';
              const Icon = categoryIcon(category.icon);
              return (
                <li key={category.id}>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                    <span className="flex items-center gap-2 font-medium text-slate-800 dark:text-slate-100">
                      <span
                        className="flex h-7 w-7 items-center justify-center rounded-lg"
                        style={{ backgroundColor: `${category.color}22`, color: category.color }}
                      >
                        <Icon className="h-4 w-4" />
                      </span>
                      {category.name}
                    </span>
                    <span className="text-slate-600 dark:text-slate-300">
                      <Money value={realizado} /> <span className="text-slate-400">de</span>{' '}
                      <Money value={teto} />{' '}
                      <span className="text-xs text-slate-400">({Math.round(pct)}%)</span>
                    </span>
                  </div>
                  <div className="mt-1.5">
                    <ProgressBar value={pct} tone={tone} />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
      )}

      {/* ── Últimas despesas ───────────────────────────────────
          As despesas mais recentes (qualquer mês), com seletor de
          quantidade: 5, 10 ou 15 lançamentos.
          Modo Simples: escondido (a lista do mês já está abaixo). */}
      {!simples && !resumoHidden('ultimas') && (
        <Card className="p-4 rounded-3xl sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-semibold text-slate-900 dark:text-white">Últimas despesas</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                As despesas mais recentes, da mais nova para a mais antiga.
              </p>
            </div>
            <div
              role="group"
              aria-label="Quantidade de últimas despesas"
              className="flex rounded-full bg-slate-100 p-1 dark:bg-zinc-800"
            >
              {([5, 10, 15] as const).map((n) => (
                <button
                  key={n}
                  type="button"
                  aria-pressed={ultimasCount === n}
                  onClick={() => setUltimasCount(n)}
                  className={`rounded-full px-3 py-1 text-xs font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                    ultimasCount === n
                      ? 'bg-white text-slate-900 shadow-sm dark:bg-zinc-900 dark:text-white'
                      : 'text-slate-500 hover:text-slate-700 dark:text-zinc-400 dark:hover:text-zinc-200'
                  }`}
                >
                  {n}
                </button>
              ))}
            </div>
          </div>
          {ultimasDespesas.length === 0 ? (
            <div className="py-4">
              <EmptyState
                icon={Receipt}
                title="Nenhuma despesa registrada"
                description="Quando houver despesas, as mais recentes aparecem aqui."
              />
            </div>
          ) : (
            <ul className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
              {ultimasDespesas.map((tx) => {
                const cat = state.categories.find((c) => c.id === tx.categoryId);
                const Icon = categoryIcon(cat?.icon ?? 'Tag');
                return (
                  <li key={tx.id} className="flex items-center gap-3 py-2.5">
                    <span
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full"
                      style={{ backgroundColor: `${cat?.color ?? '#94a3b8'}22`, color: cat?.color ?? '#94a3b8' }}
                    >
                      <Icon className="h-4 w-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="line-clamp-2 break-words text-sm font-medium text-slate-900 dark:text-white">
                        {tx.description}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {cat?.name ?? 'Sem categoria'} · {formatDateBR(tx.date)}
                        {tx.cardId ? ` · ${state.cards.find((c) => c.id === tx.cardId)?.name ?? 'Cartão'}` : ''}
                      </p>
                    </div>
                    <span
                      className={`hidden shrink-0 rounded-full px-2 py-0.5 text-xs font-medium sm:inline-block ${STATUS_STYLE[tx.status]}`}
                    >
                      {STATUS_LABEL[tx.status]}
                    </span>
                    <span className="shrink-0 text-sm font-bold text-rose-600 tabular-nums dark:text-rose-400">
                      <Money value={-tx.amount} />
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      )}

      {/* ── Lançamentos do mês ────────────────────────────────── */}
      <Card className="p-4 rounded-3xl sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-semibold text-slate-900 dark:text-white">Lançamentos do mês</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {txs.length} {txs.length === 1 ? 'lançamento' : 'lançamentos'}
              {selectedCategoryName ? ` em ${selectedCategoryName}` : ''}.
            </p>
          </div>
          {selectedCategoryName && (
            <button
              type="button"
              onClick={() => setSelectedCategoryId(null)}
              className="flex items-center gap-1.5 rounded-full bg-accent-soft px-3 py-1 text-xs font-semibold text-accent hover:bg-accent-soft"
            >
              Filtrando: {selectedCategoryName}
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {monthTransactions(state, year, month).length === 0 ? (
          <div className="py-4">
            <EmptyState
              icon={Receipt}
              title="Nenhum lançamento neste mês"
              description="Registre sua primeira receita ou despesa para começar a acompanhar o orçamento."
              actionLabel="Registrar primeiro lançamento"
              onAction={() => setQuickOpen(true)}
            />
          </div>
        ) : txs.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
            Nenhum lançamento de {selectedCategoryName} neste mês.
          </p>
        ) : (
          <ul className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
            {txs.map((tx) => {
              const cat = state.categories.find((c) => c.id === tx.categoryId);
              const Icon = categoryIcon(cat?.icon ?? 'Tag');
              const isReceita = tx.type === 'receita';
              const isTransfer = tx.type === 'transferencia';
              const transferLabel = isTransfer
                ? `${endpointLabel(state, tx.transferFrom)} → ${endpointLabel(state, tx.transferTo)}`
                : null;
              return (
                <li key={tx.id} className="flex items-center gap-3 py-3">
                  {isTransfer ? (
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-500 dark:bg-zinc-800 dark:text-zinc-400">
                      <ArrowLeftRight className="h-5 w-5" />
                    </span>
                  ) : (
                    <span
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full"
                      style={{ backgroundColor: `${cat?.color ?? '#94a3b8'}22`, color: cat?.color ?? '#94a3b8' }}
                    >
                      <Icon className="h-5 w-5" />
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-2 break-words text-sm font-medium text-slate-900 dark:text-white">
                      {transferLabel ?? tx.description}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {isTransfer
                        ? `Transferência · ${formatDateBR(tx.date)} · ${ownerLabel(tx.owner, state.memberNames)}`
                        : `${cat?.name ?? 'Sem categoria'}${tx.subcategory ? ` · ${tx.subcategory}` : ''} · ${formatDateBR(tx.date)} · ${ownerLabel(tx.owner, state.memberNames)}`}
                      {tx.cardId ? ` · ${state.cards.find((c) => c.id === tx.cardId)?.name ?? 'Cartão'}` : ''}
                      {tx.recurring?.installmentNumber && tx.recurring?.installmentsTotal
                        ? ` · ${tx.recurring.installmentNumber}/${tx.recurring.installmentsTotal}`
                        : ''}
                    </p>
                  </div>
                  <span
                    className={`hidden shrink-0 rounded-full px-2 py-0.5 text-xs font-medium sm:inline-block ${STATUS_STYLE[tx.status]}`}
                  >
                    {STATUS_LABEL[tx.status]}
                  </span>
                  <span
                    className={`shrink-0 text-sm font-bold tabular-nums ${
                      isTransfer
                        ? 'text-slate-700 dark:text-zinc-200'
                        : isReceita
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {isTransfer ? null : (
                      <span className="mr-0.5 inline-flex align-middle">
                        {isReceita ? (
                          <ArrowUpRight className="h-4 w-4" />
                        ) : (
                          <ArrowDownRight className="h-4 w-4" />
                        )}
                      </span>
                    )}
                    <Money value={tx.amount} />
                  </span>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      title="Editar lançamento"
                      aria-label="Editar lançamento"
                      onClick={() => setEditingTx(tx)}
                      className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      title="Excluir lançamento"
                      aria-label="Excluir lançamento"
                      onClick={() => handleDelete(tx)}
                      className="rounded-lg p-2 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/10 dark:hover:text-rose-400"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
      {/* ── Detalhamento do cartão ("Ver origem" / "Ver composição") ────────
          Modal sem sair do Dashboard. As listas e os totais vêm de
          cardDetail — a soma bate com o valor do cartão; o Saldo atual e
          o Saldo previsto mostram ainda a composição da conta. */}
      <Modal
        open={detailKind !== null}
        onClose={() => setDetailKind(null)}
        title={detailKind === 'previsto' ? 'Saldo previsto' : detail?.title ?? ''}
      >
        {detailKind === 'previsto' && previsto ? (
          <div className="space-y-4">
            <p className="text-sm leading-relaxed text-slate-600 dark:text-zinc-300">
              Previsão para o fim do mês, com os valores planejados na grade e nos tetos das categorias.
            </p>
            <dl className="space-y-2 rounded-2xl bg-slate-50 p-4 text-sm dark:bg-zinc-800/70">
              <div className="flex items-baseline justify-between gap-2">
                <dt className="text-slate-600 dark:text-zinc-300">
                  Saldo acumulado até {MONTHS_SHORT[previsto.prevMonth - 1]}/{previsto.prevYear}
                </dt>
                <dd className="shrink-0 font-semibold tabular-nums text-slate-900 dark:text-white">
                  <Money value={previsto.acumuladoAnterior} />
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <dt className="text-slate-600 dark:text-zinc-300">+ Receitas planejadas</dt>
                <dd className="shrink-0 font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                  <Money value={previsto.plannedReceitas} />
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <dt className="text-slate-600 dark:text-zinc-300">− Despesas planejadas</dt>
                <dd className="shrink-0 font-semibold tabular-nums text-rose-600 dark:text-rose-400">
                  <Money value={-previsto.plannedDespesas} />
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-2 border-t border-slate-200 pt-2 dark:border-zinc-700">
                <dt className="font-bold text-slate-900 dark:text-white">= Saldo previsto no fim do mês</dt>
                <dd className="shrink-0 text-base font-extrabold tabular-nums text-slate-900 dark:text-white">
                  <Money value={previsto.total} />
                </dd>
              </div>
            </dl>
            <button
              type="button"
              onClick={() => {
                setDetailKind(null);
                setPage('grade');
              }}
              className="flex w-full items-center justify-center gap-1 rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-accent-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              Ver página completa <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        ) : detail ? (
          <div className="space-y-5">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-sm text-slate-500 dark:text-zinc-400">Total</span>
              <span
                className={`text-2xl font-extrabold tabular-nums ${
                  detail.total >= 0 ? 'text-slate-900 dark:text-white' : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                <Money value={detail.total} />
              </span>
            </div>

            {detail.kind === 'saldo-atual' && (
              <div className="rounded-2xl bg-slate-50 p-4 text-sm dark:bg-zinc-800/70">
                <p className="font-semibold text-slate-900 dark:text-white">Como o valor é composto</p>
                <dl className="mt-2 space-y-1.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <dt className="text-slate-600 dark:text-zinc-300">Saldo inicial</dt>
                    <dd className="shrink-0 font-semibold tabular-nums text-slate-900 dark:text-white">
                      <Money value={detail.openingBalance} />
                    </dd>
                  </div>
                  <div className="flex items-baseline justify-between gap-2">
                    <dt className="text-slate-600 dark:text-zinc-300">+ Receitas acumuladas</dt>
                    <dd className="shrink-0 font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                      <Money value={detail.totalReceitasAcum} />
                    </dd>
                  </div>
                  <div className="flex items-baseline justify-between gap-2">
                    <dt className="text-slate-600 dark:text-zinc-300">− Despesas acumuladas</dt>
                    <dd className="shrink-0 font-semibold tabular-nums text-rose-600 dark:text-rose-400">
                      <Money value={-detail.totalDespesasAcum} />
                    </dd>
                  </div>
                  <div className="flex items-baseline justify-between gap-2 border-t border-slate-200 pt-2 dark:border-zinc-700">
                    <dt className="font-bold text-slate-900 dark:text-white">= Saldo atual</dt>
                    <dd className="shrink-0 font-extrabold tabular-nums text-slate-900 dark:text-white">
                      <Money value={detail.total} />
                    </dd>
                  </div>
                </dl>
              </div>
            )}

            {detail.kind === 'saldo-mes' && (
              <div className="rounded-2xl bg-slate-50 p-4 text-sm dark:bg-zinc-800/70">
                <p className="font-semibold text-slate-900 dark:text-white">Como o valor é composto</p>
                <dl className="mt-2 space-y-1.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <dt className="text-slate-600 dark:text-zinc-300">Receitas do mês</dt>
                    <dd className="shrink-0 font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                      <Money value={detail.receitas.reduce((s, t) => s + t.amount, 0)} />
                    </dd>
                  </div>
                  <div className="flex items-baseline justify-between gap-2">
                    <dt className="text-slate-600 dark:text-zinc-300">− Despesas do mês</dt>
                    <dd className="shrink-0 font-semibold tabular-nums text-rose-600 dark:text-rose-400">
                      <Money value={-detail.despesas.reduce((s, t) => s + t.amount, 0)} />
                    </dd>
                  </div>
                  <div className="flex items-baseline justify-between gap-2">
                    <dt className="text-slate-600 dark:text-zinc-300">
                      Receitas pendentes <span className="text-xs text-slate-400">(ainda não pagas)</span>
                    </dt>
                    <dd className="shrink-0 font-semibold tabular-nums text-amber-600 dark:text-amber-400">
                      <Money value={detail.pendentesReceitas} />
                    </dd>
                  </div>
                  <div className="flex items-baseline justify-between gap-2">
                    <dt className="text-slate-600 dark:text-zinc-300">
                      Despesas pendentes <span className="text-xs text-slate-400">(ainda não pagas)</span>
                    </dt>
                    <dd className="shrink-0 font-semibold tabular-nums text-amber-600 dark:text-amber-400">
                      <Money value={detail.pendentesDespesas} />
                    </dd>
                  </div>
                  <div className="flex items-baseline justify-between gap-2 border-t border-slate-200 pt-2 dark:border-zinc-700">
                    <dt className="font-bold text-slate-900 dark:text-white">= Saldo do mês</dt>
                    <dd className="shrink-0 font-extrabold tabular-nums text-slate-900 dark:text-white">
                      <Money value={detail.total} />
                    </dd>
                  </div>
                </dl>
                <p className="mt-2 text-xs text-slate-400 dark:text-zinc-500">
                  O total soma realizado + pendente dos dois lados: (
                  <Money value={detail.realizadoReceitas} /> −{' '}
                  <Money value={detail.realizadoDespesas} />) + (<Money value={detail.pendentesReceitas} /> −{' '}
                  <Money value={detail.pendentesDespesas} />).
                </p>
              </div>
            )}

            {detail.kind === 'receitas' && (
              <div className="rounded-2xl bg-slate-50 p-4 text-sm dark:bg-zinc-800/70">
                <p className="font-semibold text-slate-900 dark:text-white">Como o valor é composto</p>
                <dl className="mt-2 space-y-1.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <dt className="text-slate-600 dark:text-zinc-300">
                      Total realizado <span className="text-xs text-slate-400">(só pagas)</span>
                    </dt>
                    <dd className="shrink-0 font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                      <Money value={detail.realizadoReceitas} />
                    </dd>
                  </div>
                  <div className="flex items-baseline justify-between gap-2">
                    <dt className="text-slate-600 dark:text-zinc-300">
                      Valores pendentes <span className="text-xs text-slate-400">(ainda não pagos)</span>
                    </dt>
                    <dd className="shrink-0 font-semibold tabular-nums text-amber-600 dark:text-amber-400">
                      <Money value={detail.pendentesReceitas} />
                    </dd>
                  </div>
                  <div className="flex items-baseline justify-between gap-2">
                    <dt className="text-slate-600 dark:text-zinc-300">Maior receita do mês</dt>
                    <dd className="shrink-0 text-right font-semibold tabular-nums text-slate-900 dark:text-white">
                      {detail.maiorReceita ? (
                        <>
                          <Money value={detail.maiorReceita.amount} />
                          <span className="block max-w-[12rem] line-clamp-2 break-words text-[11px] font-normal text-slate-400">
                            {detail.maiorReceita.description}
                          </span>
                        </>
                      ) : (
                        '—'
                      )}
                    </dd>
                  </div>
                  <div className="flex items-baseline justify-between gap-2 border-t border-slate-200 pt-2 dark:border-zinc-700">
                    <dt className="font-bold text-slate-900 dark:text-white">= Receitas do mês</dt>
                    <dd className="shrink-0 font-extrabold tabular-nums text-slate-900 dark:text-white">
                      <Money value={detail.total} />
                    </dd>
                  </div>
                </dl>
              </div>
            )}

            {detail.kind === 'despesas' && (
              <div className="rounded-2xl bg-slate-50 p-4 text-sm dark:bg-zinc-800/70">
                <p className="font-semibold text-slate-900 dark:text-white">Como o valor é composto</p>
                <dl className="mt-2 space-y-1.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <dt className="text-slate-600 dark:text-zinc-300">
                      Total realizado <span className="text-xs text-slate-400">(só pagas)</span>
                    </dt>
                    <dd className="shrink-0 font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                      <Money value={detail.realizadoDespesas} />
                    </dd>
                  </div>
                  <div className="flex items-baseline justify-between gap-2">
                    <dt className="text-slate-600 dark:text-zinc-300">
                      Valores pendentes <span className="text-xs text-slate-400">(ainda não pagos)</span>
                    </dt>
                    <dd className="shrink-0 font-semibold tabular-nums text-amber-600 dark:text-amber-400">
                      <Money value={detail.pendentesDespesas} />
                    </dd>
                  </div>
                  <div className="flex items-baseline justify-between gap-2">
                    <dt className="text-slate-600 dark:text-zinc-300">Maior despesa do mês</dt>
                    <dd className="shrink-0 text-right font-semibold tabular-nums text-slate-900 dark:text-white">
                      {detail.maiorDespesa ? (
                        <>
                          <Money value={detail.maiorDespesa.amount} />
                          <span className="block max-w-[12rem] line-clamp-2 break-words text-[11px] font-normal text-slate-400">
                            {detail.maiorDespesa.description}
                          </span>
                        </>
                      ) : (
                        '—'
                      )}
                    </dd>
                  </div>
                  <div className="flex items-baseline justify-between gap-2 border-t border-slate-200 pt-2 dark:border-zinc-700">
                    <dt className="font-bold text-slate-900 dark:text-white">= Despesas do mês</dt>
                    <dd className="shrink-0 font-extrabold tabular-nums text-slate-900 dark:text-white">
                      <Money value={detail.total} />
                    </dd>
                  </div>
                </dl>
              </div>
            )}

            {detail.kind === 'saldo-atual' ? (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-100 text-left text-xs text-slate-400 dark:border-zinc-800">
                      <th className="py-2 pr-2 font-semibold">Mês</th>
                      <th className="py-2 pr-2 text-right font-semibold">Receitas</th>
                      <th className="py-2 pr-2 text-right font-semibold">Despesas</th>
                      <th className="py-2 pr-2 text-right font-semibold">Saldo</th>
                      <th className="py-2 text-right font-semibold">Acumulado</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detail.months.map((m) => (
                      <tr
                        key={`${m.year}-${m.month}`}
                        className="border-b border-slate-50 last:border-0 dark:border-zinc-800/60"
                      >
                        <td className="py-2 pr-2 font-medium text-slate-700 dark:text-zinc-200">{m.label}</td>
                        <td className="py-2 pr-2 text-right tabular-nums text-emerald-600 dark:text-emerald-400">
                          <Money value={m.receitas} />
                        </td>
                        <td className="py-2 pr-2 text-right tabular-nums text-rose-600 dark:text-rose-400">
                          <Money value={-m.despesas} />
                        </td>
                        <td className="py-2 pr-2 text-right font-semibold tabular-nums text-slate-800 dark:text-zinc-100">
                          <Money value={m.saldoMes} />
                        </td>
                        <td className="py-2 text-right font-semibold tabular-nums text-slate-900 dark:text-white">
                          <Money value={m.acumulado} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="mt-2 text-xs text-slate-400 dark:text-zinc-500">
                  Saldo inicial + soma dos saldos mensais = saldo atual.
                </p>
              </div>
            ) : (
              <>
                {detail.kind !== 'despesas' && (
                  <section>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                      Receitas ({detail.receitas.length})
                    </h3>
                    {detail.receitas.length === 0 ? (
                      <p className="py-3 text-sm text-slate-500 dark:text-slate-400">
                        Nenhuma receita neste mês.
                      </p>
                    ) : (
                      <ul className="divide-y divide-slate-100 dark:divide-zinc-800">
                        {detail.receitas.map((tx) => (
                          <DetailTxRow key={tx.id} tx={tx} sign={1} />
                        ))}
                      </ul>
                    )}
                  </section>
                )}
                {detail.kind !== 'receitas' && (
                  <section>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                      Despesas ({detail.despesas.length})
                    </h3>
                    {detail.despesas.length === 0 ? (
                      <p className="py-3 text-sm text-slate-500 dark:text-slate-400">
                        Nenhuma despesa neste mês.
                      </p>
                    ) : (
                      <ul className="divide-y divide-slate-100 dark:divide-zinc-800">
                        {detail.despesas.map((tx) => (
                          <DetailTxRow key={tx.id} tx={tx} sign={-1} />
                        ))}
                      </ul>
                    )}
                  </section>
                )}
              </>
            )}

            <button
              type="button"
              onClick={() => {
                const page = DETAIL_PAGE[detail.kind];
                setDetailKind(null);
                setPage(page);
              }}
              className="flex w-full items-center justify-center gap-1 rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-accent-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              Ver página completa <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        ) : null}
      </Modal>
    </motion.div>
  );
}
