import { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowDownRight,
  ArrowLeftRight,
  ArrowUpRight,
  ChevronRight,
  CreditCard,
  Landmark,
  Pencil,
  PiggyBank,
  Receipt,
  Target,
  Trash2,
  TrendingDown,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import {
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
  totalReserva,
  yearSummaries,
} from '../lib/calc';
import { categoryIcon } from '../lib/icons';
import { endpointLabel } from '../lib/invoice';
import { MONTHS_SHORT } from '../types';
import type { Transaction, TxStatus } from '../types';
import { Money } from '../components/ui/Money';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { ProgressBar } from '../components/ui/ProgressBar';
import { MonthNav } from '../components/layout/MonthNav';

const OWNER_LABEL: Record<string, string> = {
  eu: 'Meu',
  conjuge: 'Cônjuge',
  casal: 'Casal',
};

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

export function Dashboard() {
  const { state, dispatch, toast, setQuickOpen, setEditingTx, setPage } = useApp();
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);

  const summary = useMemo(() => summarizeMonth(state, year, month), [state, year, month]);
  const acumulado = useMemo(() => accumulatedBalance(state, year, month), [state, year, month]);
  const reserva = useMemo(() => totalReserva(state), [state]);
  const byCategory = useMemo(() => spentByCategory(state, year, month), [state, year, month]);
  const txs = useMemo(() => {
    const all = monthTransactions(state, year, month);
    const filtered = selectedCategoryId ? all.filter((t) => t.categoryId === selectedCategoryId) : all;
    return [...filtered].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  }, [state, year, month, selectedCategoryId]);

  const yearly = useMemo(() => {
    const summaries = yearSummaries(state, year);
    return summaries.map((s, i) => ({
      mes: MONTHS_SHORT[i],
      Receitas: s.receitas,
      Despesas: s.despesas,
      'Saldo Acumulado': accumulatedBalance(state, year, i + 1),
    }));
  }, [state, year]);

  const compromisso = summary.receitas > 0 ? summary.despesas / summary.receitas : 0;
  const compromissoTone = compromisso < 0.7 ? 'green' : compromisso < 0.9 ? 'amber' : 'red';
  const totalGastoMes = byCategory.reduce((s, c) => s + c.total, 0);
  const selectedCategoryName = selectedCategoryId
    ? state.categories.find((c) => c.id === selectedCategoryId)?.name ?? 'Categoria'
    : null;

  // ── Saldo previsto no fim do mês ────────────────────────────────────────
  // Saldo acumulado até o mês anterior + receitas e despesas PLANEJADAS
  // deste mês (valores da grade ou teto mensal da categoria). Sem nada
  // planejado, não há previsão — mostra-se só o saldo atual.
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
    return acumuladoAnterior + plannedReceitas - plannedDespesas;
  }, [state, year, month]);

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
    dispatch({ type: 'DELETE_TX', id: tx.id });
    toast({ title: 'Lançamento excluído', description: tx.description, kind: 'info' });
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

      {/* ── Saldo em destaque ───────────────────────────────────
          Saldo atual em destaque no topo + saldo previsto e o resumo
          mensal (receitas / despesas / saldo do mês) limpo. */}
      <section className="overflow-hidden rounded-3xl border border-slate-200/80 border-t-[3px] border-t-accent bg-white shadow-[0_1px_3px_rgba(15,23,42,0.06),0_8px_24px_-8px_rgba(15,23,42,0.10)] dark:border-zinc-800 dark:border-t-accent dark:bg-[#18181B]">
        <div className="bg-accent-softer px-5 pt-5 pb-4 sm:px-6">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-accent-deep">
                <Wallet className="h-3.5 w-3.5" /> Saldo atual
              </p>
              <p className="mt-1 text-3xl font-extrabold tracking-tight text-slate-900 tabular-nums sm:text-4xl dark:text-white">
                <Money value={acumulado} />
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
                {acumulado >= 0 ? 'Saldo acumulado desde o início' : 'Saldo acumulado negativo — atenção ao mês'}
              </p>
            </div>
            <div className="shrink-0 rounded-2xl bg-white/70 px-3 py-2 text-right shadow-sm dark:bg-zinc-900/60">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-zinc-400">
                Saldo previsto
              </p>
              {previsto === null ? (
                <p className="mt-0.5 max-w-[10rem] text-xs leading-snug text-slate-500 dark:text-zinc-400">
                  Planeje valores na grade para ver a previsão do fim do mês.
                </p>
              ) : (
                <>
                  <p className="text-base font-bold text-slate-900 tabular-nums dark:text-white">
                    <Money value={previsto} />
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-zinc-400">no fim do mês</p>
                </>
              )}
            </div>
          </div>
        </div>
        <div className="grid grid-cols-3 divide-x divide-slate-100 px-2 py-3 dark:divide-zinc-800">
          <div className="px-3 text-center sm:text-left">
            <p className="flex items-center justify-center gap-1 text-xs font-medium text-slate-500 sm:justify-start dark:text-zinc-400">
              <TrendingUp className="h-3.5 w-3.5 text-emerald-500" /> Receitas
            </p>
            <p className="mt-0.5 truncate text-base font-bold text-emerald-600 tabular-nums sm:text-lg dark:text-emerald-400">
              <Money value={summary.receitas} />
            </p>
            <p className="truncate text-[11px] text-slate-400">
              {receitasCount} {receitasCount === 1 ? 'lançamento' : 'lançamentos'}
            </p>
          </div>
          <div className="px-3 text-center sm:text-left">
            <p className="flex items-center justify-center gap-1 text-xs font-medium text-slate-500 sm:justify-start dark:text-zinc-400">
              <TrendingDown className="h-3.5 w-3.5 text-rose-500" /> Despesas
            </p>
            <p className="mt-0.5 truncate text-base font-bold text-rose-600 tabular-nums sm:text-lg dark:text-rose-400">
              <Money value={summary.despesas} />
            </p>
            <p className="truncate text-[11px] text-slate-400">
              {summary.receitas > 0 ? `${Math.round(compromisso * 100)}% da renda` : 'Sem receitas no mês'}
            </p>
          </div>
          <div className="px-3 text-center sm:text-left">
            <p className="flex items-center justify-center gap-1 text-xs font-medium text-slate-500 sm:justify-start dark:text-zinc-400">
              <Landmark className="h-3.5 w-3.5 text-slate-400" /> Saldo do mês
            </p>
            <p
              className={`mt-0.5 truncate text-base font-bold tabular-nums sm:text-lg ${
                summary.saldoMes >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              <Money value={summary.saldoMes} />
            </p>
            <p className="truncate text-[11px] text-slate-400">
              {summary.saldoMes >= 0 ? 'Sobrou no mês' : 'Gastou mais do que entrou'}
            </p>
          </div>
        </div>
      </section>

      {/* ── Contas e cartões ───────────────────────────────────
          Cada cartão é um cartão com a fatura do mês e o uso do limite;
          a reserva aparece junto, com o progresso das metas. */}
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
                      {OWNER_LABEL[card.holder] ?? card.holder} · vence dia {card.dueDay}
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

      {/* ── Gastos por categoria ────────────────────────────────
          Lista com ícone, barra de progresso e valor (estilo MF),
          mantendo o donut clicável e o filtro por categoria. */}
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
                              <span className="truncate text-sm font-semibold text-slate-800 dark:text-slate-100">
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
          <h2 className="font-semibold text-slate-900 dark:text-white">Evolução em {year}</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Receitas e despesas por mês, com o saldo acumulado.
          </p>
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
                <Bar dataKey="Receitas" fill="#10b981" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Despesas" fill="#f472b6" radius={[4, 4, 0, 0]} />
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

      {/* ── Planejado vs Realizado ────────────────────────────── */}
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
                    <p className="truncate text-sm font-medium text-slate-900 dark:text-white">
                      {transferLabel ?? tx.description}
                    </p>
                    <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                      {isTransfer
                        ? `Transferência · ${formatDateBR(tx.date)} · ${OWNER_LABEL[tx.owner] ?? tx.owner}`
                        : `${cat?.name ?? 'Sem categoria'}${tx.subcategory ? ` · ${tx.subcategory}` : ''} · ${formatDateBR(tx.date)} · ${OWNER_LABEL[tx.owner] ?? tx.owner}`}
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
    </motion.div>
  );
}
