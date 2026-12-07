import { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowDownRight,
  ArrowUpRight,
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
  spentByCategory,
  summarizeMonth,
  totalReserva,
  yearSummaries,
} from '../lib/calc';
import { categoryIcon } from '../lib/icons';
import { MONTHS_SHORT } from '../types';
import type { Transaction, TxStatus } from '../types';
import { Money } from '../components/ui/Money';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { StatCard } from '../components/ui/StatCard';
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

  const budgeted = useMemo(
    () =>
      state.categories
        .filter((c) => c.budgetMonthly !== undefined && c.budgetMonthly !== null)
        .map((c) => {
          const realizado = monthTransactions(state, year, month)
            .filter((t) => t.categoryId === c.id && t.type === 'despesa')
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
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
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

      {/* ── Cartões de resumo ─────────────────────────────────── */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <StatCard
          label="Receitas"
          value={summary.receitas}
          icon={TrendingUp}
          tone="income"
          sub={`${receitasCount} ${receitasCount === 1 ? 'lançamento' : 'lançamentos'} no mês`}
        />
        <StatCard
          label="Despesas"
          value={summary.despesas}
          icon={TrendingDown}
          tone="expense"
          sub={
            summary.receitas > 0
              ? `${Math.round(compromisso * 100)}% da renda comprometida`
              : 'Sem receitas no mês'
          }
        />
        <StatCard
          label="Saldo do Mês"
          value={summary.saldoMes}
          icon={Wallet}
          tone={summary.saldoMes >= 0 ? 'income' : 'expense'}
          sub={summary.saldoMes >= 0 ? 'Sobrou no mês' : 'Gastou mais do que entrou'}
        />
        <StatCard
          label="Saldo Acumulado"
          value={acumulado}
          icon={Landmark}
          tone={acumulado >= 0 ? 'income' : 'expense'}
          sub="Desde o saldo inicial"
        />
        <StatCard
          label="Reserva"
          value={reserva}
          icon={PiggyBank}
          tone="accent"
          sub={`${state.goals.length} ${state.goals.length === 1 ? 'meta' : 'metas'} ativas`}
        />
      </div>

      {/* ── Comprometimento da renda ──────────────────────────── */}
      <Card className="p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Target className="h-5 w-5 text-slate-400" />
            <h2 className="font-semibold text-slate-900 dark:text-white">Comprometimento da renda</h2>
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
      </Card>

      {/* ── Gráficos ──────────────────────────────────────────── */}
      <div className="grid gap-6 lg:grid-cols-5">
        {/* Donut de gastos por categoria */}
        <Card className="p-4 sm:p-5 lg:col-span-2">
          <h2 className="font-semibold text-slate-900 dark:text-white">Gastos por categoria</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Toque numa fatia para filtrar os lançamentos do mês.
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
              <div className="relative mx-auto h-56 w-full max-w-xs">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={byCategory}
                      dataKey="total"
                      nameKey="name"
                      innerRadius={58}
                      outerRadius={88}
                      paddingAngle={2}
                      strokeWidth={0}
                      onClick={handleSliceClick}
                      className="cursor-pointer outline-none"
                    >
                      {byCategory.map((c) => (
                        <Cell
                          key={c.categoryId}
                          fill={c.color}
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
                  <span className="text-lg font-bold text-slate-900 dark:text-white">
                    <Money value={totalGastoMes} />
                  </span>
                </div>
              </div>
              <ul className="mt-2 space-y-1.5">
                {byCategory.map((c) => (
                  <li key={c.categoryId}>
                    <button
                      type="button"
                      onClick={() => setSelectedCategoryId((cur) => (cur === c.categoryId ? null : c.categoryId))}
                      className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm transition hover:bg-slate-100 dark:hover:bg-slate-800 ${
                        selectedCategoryId === c.categoryId ? 'bg-slate-100 dark:bg-slate-800 ring-1 ring-emerald-500' : ''
                      }`}
                    >
                      <span className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: c.color }} />
                      <span className="flex-1 truncate text-slate-700 dark:text-slate-200">{c.name}</span>
                      <span className="text-xs text-slate-400">
                        {totalGastoMes > 0 ? `${Math.round((c.total / totalGastoMes) * 100)}%` : ''}
                      </span>
                      <span className="font-semibold text-slate-900 dark:text-white">
                        <Money value={c.total} />
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Card>

        {/* Evolução no ano */}
        <Card className="p-4 sm:p-5 lg:col-span-3">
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
                  stroke="#059669"
                  strokeWidth={2.5}
                  dot={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      {/* ── Planejado vs Realizado ────────────────────────────── */}
      <Card className="p-4 sm:p-5">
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
      <Card className="p-4 sm:p-5">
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
              className="flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:hover:bg-emerald-500/25"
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
              return (
                <li key={tx.id} className="flex items-center gap-3 py-3">
                  <span
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full"
                    style={{ backgroundColor: `${cat?.color ?? '#94a3b8'}22`, color: cat?.color ?? '#94a3b8' }}
                  >
                    <Icon className="h-5 w-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-slate-900 dark:text-white">
                      {tx.description}
                    </p>
                    <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                      {cat?.name ?? 'Sem categoria'} · {formatDateBR(tx.date)} · {OWNER_LABEL[tx.owner] ?? tx.owner}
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
                    className={`shrink-0 text-sm font-bold ${
                      isReceita ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    <span className="mr-0.5 inline-flex align-middle">
                      {isReceita ? (
                        <ArrowUpRight className="h-4 w-4" />
                      ) : (
                        <ArrowDownRight className="h-4 w-4" />
                      )}
                    </span>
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
