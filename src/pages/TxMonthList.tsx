import { useMemo, useState } from 'react';
import { Check, Pencil, Plus, Receipt, Search, Trash2 } from 'lucide-react';
import { useApp } from '../store/AppContext';
import { formatDateBR } from '../lib/format';
import { monthTransactions } from '../lib/calc';
import { groupByDate, invoiceDueMonth } from '../lib/invoice';
import { categoryIcon } from '../lib/icons';
import { OWNER_LABELS } from '../data/seed-categories';
import { MONTHS_SHORT } from '../types';
import type { Owner, Transaction, TxStatus, TxType } from '../types';
import { Money } from '../components/ui/Money';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { OwnerBadge, StatusBadge } from '../components/ui/Badge';
import { AppSelect } from '../components/ui/Select';
import { MonthNav } from '../components/layout/MonthNav';

const inputCls =
  'rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 shadow-sm outline-none transition focus:border-accent focus-visible:ring-2 focus-visible:ring-accent dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100';

const iconBtnCls =
  'rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:hover:bg-zinc-800 dark:hover:text-zinc-200';

type ViewMode = 'linear' | 'dia' | 'fatura';

/**
 * Lista mensal de um só tipo de lançamento (receita ou despesa), usada
 * pelas páginas Receitas e Despesas. Mesmo padrão de Lancamentos: busca
 * por descrição/tags, filtros de titular/categoria/status, edição via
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
  const { state, dispatch, toast, openQuickAdd, setEditingTx } = useApp();
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [search, setSearch] = useState('');
  const [owner, setOwner] = useState<'all' | Owner>('all');
  const [categoryId, setCategoryId] = useState<string>('all');
  const [status, setStatus] = useState<'all' | TxStatus>('all');
  const [view, setView] = useState<ViewMode>('linear');
  const [pendentesIncluidos, setPendentesIncluidos] = useState(true);
  const [ignoradosIncluidos, setIgnoradosIncluidos] = useState(false);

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
    const q = search.trim().toLowerCase();
    return monthTransactions(state, year, month)
      .filter((t) => t.type === type)
      .filter((t) =>
        q
          ? t.description.toLowerCase().includes(q) ||
            (t.tags ?? []).some((tag) => tag.toLowerCase().includes(q))
          : true,
      )
      .filter((t) => (owner === 'all' ? true : t.owner === owner))
      .filter((t) => (categoryId === 'all' ? true : t.categoryId === categoryId))
      .filter((t) => (status === 'all' ? true : t.status === status))
      .sort((a, b) => b.date.localeCompare(a.date) || b.description.localeCompare(a.description));
  }, [state, year, month, type, search, owner, categoryId, status]);

  /** Entra no total do topo, conforme as chaves de pendentes/ignorados. */
  const included = (t: Transaction) =>
    (t.status === 'pago' || pendentesIncluidos) && (!t.ignored || ignoradosIncluidos);
  const total = filtered.filter(included).reduce((s, t) => s + t.amount, 0);
  const excluded = filtered.filter((t) => !included(t));
  const excludedTotal = excluded.reduce((s, t) => s + t.amount, 0);

  const dayGroups = useMemo(
    () => (view === 'dia' ? groupByDate(filtered) : []),
    [filtered, view],
  );

  const invoiceGroups = useMemo(() => {
    if (view !== 'fatura') return [];
    const map = new Map<string, { key: string; label: string; sort: number; txs: Transaction[] }>();
    for (const t of filtered) {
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
    return [...map.values()].sort((a, b) => a.sort - b.sort);
  }, [filtered, view, cardById]);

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

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-800 dark:text-zinc-100">{title}</h1>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-zinc-400">
            {subtitle} · {filtered.length} {filtered.length === 1 ? 'lançamento' : 'lançamentos'} no mês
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
              placeholder="Buscar por descrição…"
              aria-label="Buscar por descrição"
              className={`${inputCls} w-full pl-9`}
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
              onChange={(e) => setStatus(e.target.value as 'all' | TxStatus)}
              className={`${inputCls} w-full`}
            >
              <option value="all">Todos</option>
              <option value="pago">Pago</option>
              <option value="pendente">Pendente</option>
              <option value="atrasado">Atrasado</option>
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
          <ul className="divide-y divide-slate-100 dark:divide-zinc-800">{filtered.map(txRow)}</ul>
        </Card>
      )}
    </div>
  );
}
