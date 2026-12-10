import { useMemo, useState } from 'react';
import { Check, Pencil, Plus, Receipt, Search, Trash2 } from 'lucide-react';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { useApp } from '../store/AppContext';
import { formatBRL, formatDateBR } from '../lib/format';
import { monthTransactions } from '../lib/calc';
import { groupByDate, invoiceDueMonth } from '../lib/invoice';
import { categoryIcon } from '../lib/icons';
import { classifySituation, situationBreakdown, todayISO, type SituationKey } from '../lib/situation';
import {
  loadTxMonthSort,
  matchTxSearch,
  saveTxMonthSort,
  sortMonthList,
  TX_MONTH_SORT_OPTIONS,
  type TxMonthSortKey,
} from '../lib/tx-list.js';
import { consumeTxMonthInitial } from '../lib/txmonth-handoff';
import { OWNER_LABELS } from '../data/seed-categories';
import { MONTHS_SHORT } from '../types';
import type { Owner, Transaction, TxStatus, TxType } from '../types';
import { Money } from '../components/ui/Money';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { OwnerBadge, StatusBadge } from '../components/ui/Badge';
import { AppSelect } from '../components/ui/Select';
import { ProgressBar } from '../components/ui/ProgressBar';
import { MonthNav } from '../components/layout/MonthNav';
import { CategoryDetail } from '../components/CategoryDetail';

const inputCls =
  'rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 shadow-sm outline-none transition focus:border-accent focus-visible:ring-2 focus-visible:ring-accent dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100';

const iconBtnCls =
  'rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:hover:bg-zinc-800 dark:hover:text-zinc-200';

type ViewMode = 'linear' | 'dia' | 'fatura';

/**
 * Lista mensal de um só tipo de lançamento (receita ou despesa), usada
 * pelas páginas Receitas e Despesas. Mesmo padrão de Lancamentos: busca
 * por descrição/tags/nome da categoria, filtros de titular/categoria/status,
 * ordenação (ao lado da busca; guardada no aparelho por tipo) e edição via
 * setEditingTx e exclusão com confirmação.
 *
 * Extrato linear por padrão, incluindo os pendentes (com selo). Opções:
 * - Exibição por dia (totais diários) ou por fatura (só Despesas);
 * - chaves "Pendentes entram nos totais" (padrão: sim) e "Ignorados
 *   entram nos totais" (padrão: não), que recalculam o total do topo.
 *   "Pendentes" aqui = tudo que não está pago (pendente + atrasado).
 * - Agrupar por fatura: a fatura do cartão é a do mês de VENCIMENTO
 *   (compra até o fechamento cai na fatura do mesmo mês; depois, na
 *   do mês seguinte — ver invoiceDueMonth em lib/invoice.ts).
 *
 * O total do topo soma só os lançamentos filtrados que entram nos totais
 * pelas chaves acima; o que fica fora aparece na linha "Fora dos totais".
 *
 * Discriminação por situação (lib/situation.ts): a seção "Discriminação"
 * acima da lista mostra Efetivadas / Próximo do vencimento / Vencidas /
 * Distante do vencimento, cada uma com % e valor; tocar numa linha filtra
 * a lista para aquela fatia (tocar de novo limpa o filtro).
 *
 * Abas no topo (Despesas | Receitas | Contas) navegam entre as páginas;
 * a aba Contas vai para 'contas'.
 *
 * Filtro inicial por handoff (lib/txmonth-handoff.ts): quando o Dashboard
 * navega para cá com um filtro (ex.: botão "Verificar" do alerta de
 * pendentes), o filtro é consumido uma vez, na montagem — ver a limitação
 * documentada nesse módulo.
 */
export function TxMonthList({
  type,
  title,
  subtitle,
  addLabel,
  emptyTitle,
  emptyDescription,
  allowGroupByInvoice = false,
}: {
  type: 'receita' | 'despesa';
  title: string;
  subtitle: string;
  addLabel: string;
  emptyTitle: string;
  emptyDescription: string;
  /** Despesas: mostra a opção de agrupar por fatura do cartão. */
  allowGroupByInvoice?: boolean;
}) {
  const { state, dispatch, toast, openQuickAdd, setEditingTx, setPage } = useApp();
  const now = new Date();
  // Filtro inicial vindo do Dashboard (handoff de uso único, na montagem).
  const [initialFilter] = useState(consumeTxMonthInitial);
  const [year, setYear] = useState(initialFilter?.year ?? now.getFullYear());
  const [month, setMonth] = useState(initialFilter?.month ?? now.getMonth() + 1);
  const [search, setSearch] = useState('');
  /** Ordenação da lista, guardada no aparelho (por tipo: despesa/receita). */
  const [sort, setSort] = useState<TxMonthSortKey>(() => loadTxMonthSort(type));
  const changeSort = (next: TxMonthSortKey) => {
    setSort(next);
    saveTxMonthSort(type, next);
  };
  const [owner, setOwner] = useState<'all' | Owner>('all');
  const [categoryId, setCategoryId] = useState<string>('all');
  const [status, setStatus] = useState<'all' | TxStatus | 'nao-pagas'>(initialFilter?.status ?? 'all');
  const [view, setView] = useState<ViewMode>('linear');
  const [pendentesIncluidos, setPendentesIncluidos] = useState(true);
  const [ignoradosIncluidos, setIgnoradosIncluidos] = useState(false);
  /** Fatia da discriminação selecionada (null = lista inteira). */
  const [slice, setSlice] = useState<SituationKey | null>(null);
  const [chartMode, setChartMode] = useState<'pizza' | 'barras'>('pizza');
  const [detailCategoryId, setDetailCategoryId] = useState<string | null>(null);
  const today = todayISO();

  const isReceita = type === 'receita';
  const categories = useMemo(
    () =>
      state.categories.filter((c) =>
        (isReceita ? c.kind === 'receita' : c.kind !== 'receita') && !c.archived,
      ),
    [state.categories, isReceita],
  );
  const catById = useMemo(
    () => new Map(state.categories.map((c) => [c.id, c])),
    [state.categories],
  );
  const cardById = useMemo(
    () => new Map(state.cards.map((c) => [c.id, c])),
    [state.cards],
  );

  const filtered = useMemo(() => {
    return monthTransactions(state, year, month)
      .filter((t) => t.type === type)
      .filter((t) => matchTxSearch(t, search, catById.get(t.categoryId)?.name ?? ''))
      .filter((t) => (owner === 'all' ? true : t.owner === owner))
      .filter((t) => (categoryId === 'all' ? true : t.categoryId === categoryId))
      .filter((t) =>
        status === 'all' ? true : status === 'nao-pagas' ? t.status !== 'pago' : t.status === status,
      )
      .sort((a, b) => b.date.localeCompare(a.date) || b.description.localeCompare(a.description));
  }, [state, year, month, type, search, owner, categoryId, status, catById]);

  /** Lista visível: `filtered` + fatia da discriminação, quando ativa. */
  const visible = useMemo(
    () => (slice ? filtered.filter((t) => classifySituation(t, today) === slice) : filtered),
    [filtered, slice, today],
  );

  /**
   * Lista ordenada: a ordenação escolhida aplica-se DEPOIS do filtro de
   * situação (e da busca) — situação → busca → ordenação. Vale para a
   * exibição linear; por dia/por fatura a ordenação vale dentro de cada
   * grupo (a ordem dos grupos continua cronológica / por vencimento).
   */
  const sortedVisible = useMemo(
    () => sortMonthList(visible, sort, state.categories, state.cards),
    [visible, sort, state.categories, state.cards],
  );

  /** Discriminação por situação, sobre os lançamentos filtrados (antes da fatia). */
  const breakdown = useMemo(() => situationBreakdown(filtered, today), [filtered, today]);

  /**
   * Por categoria: totais do mês para este tipo, sem ignorados, sem os
   * filtros de busca/titular/status — é a visão do mês, não da busca.
   * A lista de categorias é tocável e abre o Detalhe da categoria.
   */
  const byCategory = useMemo(() => {
    const map = new Map<string, number>();
    for (const t of monthTransactions(state, year, month)) {
      if (t.type !== type || t.ignored) continue;
      map.set(t.categoryId, (map.get(t.categoryId) ?? 0) + t.amount);
    }
    return [...map.entries()]
      .map(([catId, total]) => {
        const cat = catById.get(catId);
        return {
          categoryId: catId,
          name: cat?.name ?? 'Sem categoria',
          color: cat?.color ?? '#94a3b8',
          icon: cat?.icon ?? 'Tag',
          total,
        };
      })
      .sort((a, b) => b.total - a.total);
  }, [state, year, month, type, catById]);
  const byCategoryTotal = byCategory.reduce((s, c) => s + c.total, 0);

  /** Entra no total do topo, conforme as chaves de pendentes/ignorados. */
  const included = (t: Transaction) =>
    (t.status === 'pago' || pendentesIncluidos) && (!t.ignored || ignoradosIncluidos);
  const total = visible.filter(included).reduce((s, t) => s + t.amount, 0);
  const excluded = visible.filter((t) => !included(t));
  const excludedTotal = excluded.reduce((s, t) => s + t.amount, 0);

  const dayGroups = useMemo(
    () =>
      view === 'dia'
        ? groupByDate(visible).map(
            ([date, txs]) =>
              [date, sortMonthList(txs, sort, state.categories, state.cards)] as [
                string,
                Transaction[],
              ],
          )
        : [],
    [visible, view, sort, state.categories, state.cards],
  );

  const invoiceGroups = useMemo(() => {
    if (view !== 'fatura') return [];
    const map = new Map<string, { key: string; label: string; sort: number; txs: Transaction[] }>();
    for (const t of visible) {
      const card = t.cardId ? cardById.get(t.cardId) : undefined;
      if (!card) {
        const g = map.get('sem-cartao') ?? {
          key: 'sem-cartao',
          label: 'Sem cartão (à vista)',
          sort: Number.MAX_SAFE_INTEGER,
          txs: [] as Transaction[],
        };
        g.txs.push(t);
        map.set('sem-cartao', g);
      } else {
        const due = invoiceDueMonth(t, card);
        const key = `${card.id}|${due.year}-${due.month}`;
        const g = map.get(key) ?? {
          key,
          label: `Fatura ${card.name} · vence dia ${due.dueDay} de ${MONTHS_SHORT[due.month - 1].toLowerCase()}/${due.year}`,
          sort: due.year * 12 + due.month,
          txs: [] as Transaction[],
        };
        g.txs.push(t);
        map.set(key, g);
      }
    }
    return [...map.values()]
      .sort((a, b) => a.sort - b.sort)
      .map((g) => ({ ...g, txs: sortMonthList(g.txs, sort, state.categories, state.cards) }));
  }, [visible, view, cardById, sort, state.categories, state.cards]);

  const handleDelete = (tx: Transaction) => {
    if (!window.confirm(`Excluir ${isReceita ? 'a receita' : 'a despesa'} "${tx.description}"?`)) return;
    dispatch({ type: 'DELETE_TX', id: tx.id });
    toast({ title: 'Lançamento excluído', description: tx.description, kind: 'success' });
  };

  const handleMarkPaid = (tx: Transaction) => {
    dispatch({ type: 'UPDATE_TX', tx: { ...tx, status: 'pago' } });
    toast({ title: 'Marcado como pago', description: tx.description, kind: 'success' });
  };

  const txRow = (tx: Transaction) => {
    const cat = catById.get(tx.categoryId);
    const Icon = categoryIcon(cat?.icon ?? 'Tag');
    const card = tx.cardId ? cardById.get(tx.cardId) : undefined;
    return (
      <li key={tx.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
        <span
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white"
          style={{ backgroundColor: cat?.color ?? '#94a3b8' }}
          aria-hidden
        >
          <Icon className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-slate-800 dark:text-zinc-100">
            {tx.description}
          </p>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-zinc-400">
            <span>
              {cat?.name ?? 'Sem categoria'}
              {tx.subcategory ? ` · ${tx.subcategory}` : ''}
            </span>
            <span aria-hidden>·</span>
            <span>{formatDateBR(tx.date)}</span>
            {card && (
              <>
                <span aria-hidden>·</span>
                <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600 dark:bg-zinc-800 dark:text-zinc-300">
                  {card.name}
                </span>
              </>
            )}
            {tx.recurring?.installmentsTotal && (
              <>
                <span aria-hidden>·</span>
                <span>
                  Parcela {tx.recurring.installmentNumber ?? 1}/{tx.recurring.installmentsTotal}
                </span>
              </>
            )}
          </p>
          {tx.ignored && (
            <p className="mt-1.5">
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-500 dark:bg-zinc-800 dark:text-zinc-400">
                Ignorado nos totais
              </span>
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <OwnerBadge owner={tx.owner} />
          <StatusBadge status={tx.status} />
        </div>
        <Money
          value={isReceita ? tx.amount : -tx.amount}
          className={`w-28 text-right text-sm font-bold tabular-nums ${
            isReceita ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500 dark:text-rose-400'
          }`}
        />
        <div className="flex items-center gap-1">
          {tx.status !== 'pago' && (
            <button
              type="button"
              onClick={() => handleMarkPaid(tx)}
              title="Marcar como pago"
              aria-label={`Marcar "${tx.description}" como pago`}
              className={iconBtnCls}
            >
              <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setEditingTx(tx)}
            title="Editar lançamento"
            aria-label={`Editar "${tx.description}"`}
            className={iconBtnCls}
          >
            <Pencil className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => handleDelete(tx)}
            title="Excluir lançamento"
            aria-label={`Excluir "${tx.description}"`}
            className={iconBtnCls}
          >
            <Trash2 className="h-4 w-4 text-rose-500" />
          </button>
        </div>
      </li>
    );
  };

  const viewOptions: { value: ViewMode; label: string }[] = [
    { value: 'linear', label: 'Linear' },
    { value: 'dia', label: 'Por dia' },
    ...(allowGroupByInvoice ? [{ value: 'fatura' as ViewMode, label: 'Por fatura' }] : []),
  ];

  const sliceLabel = slice ? breakdown.rows.find((r) => r.key === slice)?.label : null;

  return (
    <div className="space-y-4">
      {/* ── Abas Despesas | Receitas | Contas ─────────────────── */}
      <div
        role="tablist"
        aria-label="Seções de lançamentos"
        className="flex rounded-full bg-slate-100 p-1 dark:bg-zinc-800"
      >
        {(
          [
            ['despesas', 'Despesas'],
            ['receitas', 'Receitas'],
            ['contas', 'Contas'],
          ] as const
        ).map(([key, label]) => {
          const active = (isReceita ? 'receitas' : 'despesas') === key;
          return (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setPage(key)}
              className={`flex-1 rounded-full px-3 py-1.5 text-sm font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                active
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-zinc-900 dark:text-white'
                  : 'text-slate-500 hover:text-slate-700 dark:text-zinc-400 dark:hover:text-zinc-200'
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-800 dark:text-zinc-100">{title}</h1>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-zinc-400">
            {subtitle} · {visible.length} {visible.length === 1 ? 'lançamento' : 'lançamentos'} no mês
          </p>
          <p
            className={`mt-1 text-2xl font-extrabold tabular-nums ${
              isReceita ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500 dark:text-rose-400'
            }`}
          >
            <Money value={total} />
          </p>
          {excluded.length > 0 && (
            <p className="mt-0.5 text-xs text-slate-400 dark:text-zinc-500">
              Fora dos totais: <Money value={excludedTotal} /> em {excluded.length}{' '}
              {excluded.length === 1 ? 'lançamento' : 'lançamentos'}
              {!pendentesIncluidos ? ' (pendentes fora)' : ''}
              {!ignoradosIncluidos ? ' (ignorados fora)' : ''}
            </p>
          )}
          {slice && (
            <p className="mt-2">
              <button
                type="button"
                onClick={() => setSlice(null)}
                className="inline-flex items-center gap-1.5 rounded-full bg-accent-soft px-3 py-1 text-xs font-semibold text-accent transition hover:opacity-80 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                Fatia: {sliceLabel} ✕
              </button>
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={() => openQuickAdd({ defaultType: type as TxType })}
          className="inline-flex items-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-accent-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <Plus className="h-4 w-4" /> {addLabel}
        </button>
      </div>

      <Card className="space-y-3 p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Pesquisar ${isReceita ? 'receita' : 'despesa'}...`}
              aria-label={`Pesquisar ${isReceita ? 'receita' : 'despesa'}`}
              className={`${inputCls} w-full pl-9`}
            />
          </div>
          <div className="sm:w-60 sm:shrink-0">
            <AppSelect
              id="ordenacao"
              label="Ordenar por"
              value={sort}
              onChange={(v) => changeSort(v as TxMonthSortKey)}
              options={TX_MONTH_SORT_OPTIONS}
            />
          </div>
          <MonthNav
            year={year}
            month={month}
            onChange={(y, m) => {
              setYear(y);
              setMonth(m);
            }}
          />
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-500 dark:text-zinc-400">Titular</span>
            <select
              value={owner}
              onChange={(e) => setOwner(e.target.value as 'all' | Owner)}
              className={`${inputCls} w-full`}
            >
              <option value="all">Todos</option>
              <option value="eu">{OWNER_LABELS.eu}</option>
              <option value="conjuge">{OWNER_LABELS.conjuge}</option>
              <option value="casal">{OWNER_LABELS.casal}</option>
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-500 dark:text-zinc-400">Categoria</span>
            <AppSelect
              id="filtro-categoria"
              label="Categoria"
              value={categoryId}
              onChange={(v) => setCategoryId(v)}
              options={[
                { value: 'all', label: 'Todas as categorias' },
                ...categories.map((c) => ({ value: c.id, label: c.name })),
              ]}
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-500 dark:text-zinc-400">Status</span>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as 'all' | TxStatus | 'nao-pagas')}
              className={`${inputCls} w-full`}
            >
              <option value="all">Todos</option>
              <option value="pago">Pago</option>
              <option value="pendente">Pendente</option>
              <option value="atrasado">Atrasado</option>
              <option value="nao-pagas">Não pagas (pendente + atrasado)</option>
            </select>
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-slate-100 pt-3 dark:border-zinc-800">
          <span className="flex items-center gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-zinc-400">Exibição</span>
            <span
              role="group"
              aria-label="Exibição do extrato"
              className="flex rounded-full bg-slate-100 p-1 dark:bg-zinc-800"
            >
              {viewOptions.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={view === opt.value}
                  onClick={() => setView(opt.value)}
                  className={`rounded-full px-3 py-1 text-xs font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                    view === opt.value
                      ? 'bg-white text-slate-900 shadow-sm dark:bg-zinc-900 dark:text-white'
                      : 'text-slate-500 hover:text-slate-700 dark:text-zinc-400 dark:hover:text-zinc-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </span>
          </span>
          <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-600 dark:text-zinc-300">
            <input
              type="checkbox"
              checked={pendentesIncluidos}
              onChange={(e) => setPendentesIncluidos(e.target.checked)}
              className="h-4 w-4 accent-[var(--accent)]"
            />
            Pendentes entram nos totais
          </label>
          <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-600 dark:text-zinc-300">
            <input
              type="checkbox"
              checked={ignoradosIncluidos}
              onChange={(e) => setIgnoradosIncluidos(e.target.checked)}
              className="h-4 w-4 accent-[var(--accent)]"
            />
            Ignorados entram nos totais
          </label>
        </div>
      </Card>

      {/* ── Discriminação por situação ───────────────────────────
          Fatias do mês por situação de vencimento (ver lib/situation.ts).
          Tocar numa linha filtra a lista para aquela fatia; tocar de novo
          limpa. A linha Total fecha a seção. */}
      {filtered.length > 0 && (
        <Card className="p-4 sm:p-5">
          <h2 className="font-semibold text-slate-900 dark:text-white">Discriminação</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Por situação de vencimento — toque numa linha para filtrar a lista.
          </p>
          <ul className="mt-3 space-y-1">
            {breakdown.rows.map((row) => {
              const dot =
                row.key === 'efetivada'
                  ? 'bg-emerald-500'
                  : row.key === 'proximo'
                    ? 'bg-amber-500'
                    : row.key === 'vencida'
                      ? 'bg-rose-500'
                      : 'bg-sky-500';
              const active = slice === row.key;
              return (
                <li key={row.key}>
                  <button
                    type="button"
                    onClick={() => setSlice((cur) => (cur === row.key ? null : row.key))}
                    aria-pressed={active}
                    className={`flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left text-sm transition hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:hover:bg-zinc-800/70 ${
                      active ? 'bg-accent-soft ring-1 ring-accent' : ''
                    }`}
                  >
                    <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${dot}`} aria-hidden />
                    <span className="min-w-0 flex-1 font-medium text-slate-700 dark:text-zinc-200">
                      {row.label}
                      <span className="ml-1.5 text-xs font-normal text-slate-400">
                        {row.count} {row.count === 1 ? 'lançamento' : 'lançamentos'}
                      </span>
                    </span>
                    <span className="shrink-0 text-xs font-semibold text-slate-500 tabular-nums dark:text-zinc-400">
                      {Math.round(row.pct)}%
                    </span>
                    <span className="w-24 shrink-0 text-right font-bold text-slate-900 tabular-nums dark:text-white">
                      <Money value={row.total} />
                    </span>
                  </button>
                </li>
              );
            })}
            <li className="flex items-center gap-3 border-t border-slate-100 px-2 pt-2 text-sm dark:border-zinc-800">
              <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-slate-300 dark:bg-zinc-600" aria-hidden />
              <span className="min-w-0 flex-1 font-bold text-slate-900 dark:text-white">
                Total
                <span className="ml-1.5 text-xs font-normal text-slate-400">
                  {breakdown.totalCount} {breakdown.totalCount === 1 ? 'lançamento' : 'lançamentos'}
                </span>
              </span>
              <span className="shrink-0 text-xs font-semibold text-slate-500 tabular-nums dark:text-zinc-400">
                100%
              </span>
              <span className="w-24 shrink-0 text-right font-extrabold text-slate-900 tabular-nums dark:text-white">
                <Money value={breakdown.total} />
              </span>
            </li>
          </ul>
        </Card>
      )}

      {/* ── Por categoria ────────────────────────────────────────
          Rosca com o total no centro ou barras horizontais com %;
          tocar numa categoria abre o Detalhe da categoria. */}
      {byCategory.length > 0 && (
        <Card className="p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-semibold text-slate-900 dark:text-white">Por categoria</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Toque numa categoria para ver o detalhe do mês.
              </p>
            </div>
            <div
              role="group"
              aria-label="Formato do gráfico por categoria"
              className="flex rounded-full bg-slate-100 p-1 dark:bg-zinc-800"
            >
              {(
                [
                  ['pizza', 'Pizza'],
                  ['barras', 'Barras'],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={chartMode === value}
                  onClick={() => setChartMode(value)}
                  className={`rounded-full px-3 py-1 text-xs font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                    chartMode === value
                      ? 'bg-white text-slate-900 shadow-sm dark:bg-zinc-900 dark:text-white'
                      : 'text-slate-500 hover:text-slate-700 dark:text-zinc-400 dark:hover:text-zinc-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          {chartMode === 'pizza' && (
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
                    onClick={(data) => {
                      const id = (data as { payload?: { categoryId?: string } } | null)?.payload?.categoryId;
                      if (id) setDetailCategoryId(id);
                    }}
                    className="cursor-pointer outline-none"
                  >
                    {byCategory.map((c) => (
                      <Cell key={c.categoryId} fill={c.color} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(value) => formatBRL(Number(value))} />
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-xs text-slate-500 dark:text-slate-400">Total no mês</span>
                <span className="text-lg font-bold text-accent-deep">
                  <Money value={byCategoryTotal} />
                </span>
              </div>
            </div>
          )}
          <ul className="mt-3 space-y-2">
            {byCategory.map((c) => {
              const pct = byCategoryTotal > 0 ? (c.total / byCategoryTotal) * 100 : 0;
              const Icon = categoryIcon(c.icon);
              return (
                <li key={c.categoryId}>
                  <button
                    type="button"
                    onClick={() => setDetailCategoryId(c.categoryId)}
                    className="block w-full rounded-2xl px-2 py-2 text-left transition hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:hover:bg-zinc-800/70"
                  >
                    <span className="flex items-center gap-3">
                      <span
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full"
                        style={{ backgroundColor: `${c.color}22`, color: c.color }}
                      >
                        <Icon className="h-4 w-4" />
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
                        {chartMode === 'barras' && (
                          <span className="mt-1.5 block">
                            <ProgressBar value={pct} tone="accent" />
                          </span>
                        )}
                        <span className="mt-1 block text-right text-[11px] text-slate-400">
                          {Math.round(pct)}% {isReceita ? 'das receitas' : 'das despesas'} do mês
                        </span>
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      {filtered.length === 0 ? (
        <Card>
          <EmptyState
            icon={Receipt}
            title={emptyTitle}
            description={emptyDescription}
            actionLabel={addLabel}
            onAction={() => openQuickAdd({ defaultType: type as TxType })}
          />
        </Card>
      ) : visible.length === 0 ? (
        <Card className="p-4 sm:p-5">
          <p className="py-4 text-center text-sm text-slate-500 dark:text-slate-400">
            Nenhum lançamento na fatia “{sliceLabel}” neste mês.
          </p>
          <div className="flex justify-center">
            <button
              type="button"
              onClick={() => setSlice(null)}
              className="text-xs font-semibold text-accent transition hover:opacity-80 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              Limpar filtro da fatia
            </button>
          </div>
        </Card>
      ) : view === 'dia' ? (
        dayGroups.map(([date, txs]) => {
          const dayTotal = txs.filter(included).reduce((s, t) => s + t.amount, 0);
          return (
            <Card key={date} className="overflow-hidden">
              <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/70 px-4 py-2 dark:border-zinc-800 dark:bg-zinc-800/50">
                <span className="text-sm font-semibold text-slate-600 dark:text-zinc-300">
                  {formatDateBR(date)}
                </span>
                <span
                  className={`text-sm font-bold tabular-nums ${
                    isReceita ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500 dark:text-rose-400'
                  }`}
                >
                  <Money value={isReceita ? dayTotal : -dayTotal} />
                </span>
              </div>
              <ul className="divide-y divide-slate-100 dark:divide-zinc-800">{txs.map(txRow)}</ul>
            </Card>
          );
        })
      ) : view === 'fatura' ? (
        invoiceGroups.map((group) => {
          const groupTotal = group.txs.filter(included).reduce((s, t) => s + t.amount, 0);
          return (
            <Card key={group.key} className="overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/70 px-4 py-2 dark:border-zinc-800 dark:bg-zinc-800/50">
                <span className="text-sm font-semibold text-slate-600 dark:text-zinc-300">
                  {group.label}
                </span>
                <span className="text-sm font-bold tabular-nums text-rose-500 dark:text-rose-400">
                  <Money value={-groupTotal} />
                </span>
              </div>
              <ul className="divide-y divide-slate-100 dark:divide-zinc-800">{group.txs.map(txRow)}</ul>
            </Card>
          );
        })
      ) : (
        <Card className="overflow-hidden">
          <ul className="divide-y divide-slate-100 dark:divide-zinc-800">{sortedVisible.map(txRow)}</ul>
        </Card>
      )}

      <CategoryDetail
        open={detailCategoryId !== null}
        onClose={() => setDetailCategoryId(null)}
        categoryId={detailCategoryId}
        year={year}
        month={month}
      />
    </div>
  );
}
