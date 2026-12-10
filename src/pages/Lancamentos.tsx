import { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowLeftRight, Check, Pencil, Plus, Receipt, Search, Trash2 } from 'lucide-react';
import { useApp } from '../store/AppContext';
import { formatDateBR, toISODate } from '../lib/format';
import { monthTransactions } from '../lib/calc';
import { endpointLabel } from '../lib/invoice';
import { categoryIcon } from '../lib/icons';
import { OWNER_LABELS } from '../data/seed-categories';
import type { Owner, Transaction, TxStatus } from '../types';
import { Money } from '../components/ui/Money';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { OwnerBadge, StatusBadge } from '../components/ui/Badge';
import { MonthNav } from '../components/layout/MonthNav';

const inputCls =
  'rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 shadow-sm outline-none transition focus:border-accent focus-visible:ring-2 focus-visible:ring-accent dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100';

const iconBtnCls =
  'rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:hover:bg-zinc-800 dark:hover:text-zinc-200';

/** Dias entre a data de vencimento (YYYY-MM-DD) e hoje. Negativo = ainda não venceu. */
function daysOverdue(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  const due = new Date(y, m - 1, d);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.floor((today.getTime() - due.getTime()) / 86400000);
}

export function Lancamentos() {
  const { state, dispatch, toast, setQuickOpen, setEditingTx } = useApp();
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [search, setSearch] = useState('');
  const [owner, setOwner] = useState<'all' | Owner>('all');
  const [categoryId, setCategoryId] = useState<string>('all');
  const [status, setStatus] = useState<'all' | TxStatus>('all');

  const catById = useMemo(
    () => new Map(state.categories.map((c) => [c.id, c])),
    [state.categories],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return monthTransactions(state, year, month)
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
  }, [state, year, month, search, owner, categoryId, status]);

  const groups = useMemo(() => {
    const map = new Map<string, Transaction[]>();
    for (const tx of filtered) {
      const list = map.get(tx.date) ?? [];
      list.push(tx);
      map.set(tx.date, list);
    }
    return [...map.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  }, [filtered]);

  const totalReceitas = filtered.filter((t) => t.type === 'receita' && !t.ignored).reduce((s, t) => s + t.amount, 0);
  const totalDespesas = filtered.filter((t) => t.type === 'despesa' && !t.ignored).reduce((s, t) => s + t.amount, 0);

  const handleDelete = (tx: Transaction) => {
    if (!window.confirm(`Excluir o lançamento "${tx.description}"?`)) return;
    dispatch({ type: 'DELETE_TX', id: tx.id });
    toast({ title: 'Lançamento excluído', description: tx.description, kind: 'success' });
  };

  const handleMarkPaid = (tx: Transaction) => {
    dispatch({ type: 'UPDATE_TX', tx: { ...tx, status: 'pago' } });
    toast({ title: 'Marcado como pago', description: tx.description, kind: 'success' });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-800 dark:text-zinc-100">Lançamentos</h1>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-zinc-400">
            {filtered.length} {filtered.length === 1 ? 'lançamento' : 'lançamentos'} no mês ·{' '}
            <span className="text-emerald-600 dark:text-emerald-400">
              + <Money value={totalReceitas} />
            </span>{' '}
            ·{' '}
            <span className="text-rose-500 dark:text-rose-400">
              − <Money value={totalDespesas} />
            </span>
          </p>
        </div>
        <button
          type="button"
          onClick={() => setQuickOpen(true)}
          className="inline-flex items-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-accent-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <Plus className="h-4 w-4" /> Novo lançamento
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
          <MonthNav year={year} month={month} onChange={(y, m) => { setYear(y); setMonth(m); }} />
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
            <select
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className={`${inputCls} w-full`}
            >
              <option value="all">Todas</option>
              {state.categories.filter((c) => !c.archived).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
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
      </Card>

      {groups.length === 0 ? (
        <Card>
          <EmptyState
            icon={Receipt}
            title="Nenhum lançamento encontrado"
            description={
              state.transactions.length === 0
                ? 'Você ainda não registrou lançamentos. Toque em "Novo lançamento" para começar.'
                : 'Nenhum lançamento corresponde aos filtros deste mês. Ajuste os filtros ou registre um novo lançamento.'
            }
            actionLabel="Novo lançamento"
            onAction={() => setQuickOpen(true)}
          />
        </Card>
      ) : (
        groups.map(([date, txs]) => (
          <Card key={date} className="overflow-hidden">
            <div className="border-b border-slate-100 bg-slate-50/70 px-4 py-2 text-sm font-semibold text-slate-600 dark:border-zinc-800 dark:bg-zinc-800/50 dark:text-zinc-300">
              {formatDateBR(date)}
            </div>
            <ul className="divide-y divide-slate-100 dark:divide-zinc-800">
              {txs.map((tx) => {
                const cat = catById.get(tx.categoryId);
                const Icon = categoryIcon(cat?.icon ?? 'Tag');
                const overdue = tx.status !== 'pago' ? daysOverdue(tx.date) : 0;
                // Transferência: exibição neutra — sem + nem −, com selo.
                const isTransfer = tx.type === 'transferencia';
                const transferLabel = isTransfer
                  ? `${endpointLabel(state, tx.transferFrom)} → ${endpointLabel(state, tx.transferTo)}`
                  : null;
                return (
                  <motion.li
                    key={tx.id}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    className="flex flex-wrap items-center gap-3 px-4 py-3"
                  >
                    {isTransfer ? (
                      <span
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-500 dark:bg-zinc-800 dark:text-zinc-400"
                        aria-hidden
                      >
                        <ArrowLeftRight className="h-5 w-5" />
                      </span>
                    ) : (
                      <span
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white"
                        style={{ backgroundColor: cat?.color ?? '#94a3b8' }}
                        aria-hidden
                      >
                        <Icon className="h-5 w-5" />
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-slate-800 dark:text-zinc-100">
                        {transferLabel ?? tx.description}
                      </p>
                      <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-zinc-400">
                        {isTransfer ? (
                          <span>Transferência</span>
                        ) : (
                          <span>
                            {cat?.name ?? 'Sem categoria'}
                            {tx.subcategory ? ` · ${tx.subcategory}` : ''}
                          </span>
                        )}
                        <span aria-hidden>·</span>
                        <span>{formatDateBR(tx.date)}</span>
                        {tx.recurring?.installmentsTotal && (
                          <>
                            <span aria-hidden>·</span>
                            <span>
                              Parcela {tx.recurring.installmentNumber}/{tx.recurring.installmentsTotal}
                            </span>
                          </>
                        )}
                      </p>
                      {overdue > 0 && (
                        <p className="mt-1 text-xs font-semibold text-rose-600 dark:text-rose-400">
                          Vencido há {overdue} {overdue === 1 ? 'dia' : 'dias'}
                        </p>
                      )}
                      {overdue === 0 && tx.status !== 'pago' && tx.date === toISODate(new Date()) && (
                        <p className="mt-1 text-xs font-semibold text-amber-600 dark:text-amber-400">
                          Vence hoje
                        </p>
                      )}
                      {((tx.tags && tx.tags.length > 0) || tx.ignored) && (
                        <p className="mt-1.5 flex flex-wrap items-center gap-1">
                          {(tx.tags ?? []).map((tag) => (
                            <span
                              key={tag}
                              className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500 dark:bg-zinc-800 dark:text-zinc-400"
                            >
                              #{tag}
                            </span>
                          ))}
                          {tx.ignored && (
                            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-500 dark:bg-zinc-800 dark:text-zinc-400">
                              Ignorado nos totais
                            </span>
                          )}
                        </p>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {isTransfer && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600 ring-1 ring-inset ring-slate-500/20 dark:bg-zinc-800 dark:text-zinc-300 dark:ring-zinc-500/20">
                          <ArrowLeftRight className="h-3 w-3" /> Transferência
                        </span>
                      )}
                      <OwnerBadge owner={tx.owner} />
                      <StatusBadge status={tx.status} />
                    </div>
                    <Money
                      value={isTransfer ? tx.amount : tx.type === 'receita' ? tx.amount : -tx.amount}
                      className={`w-28 text-right text-sm font-bold tabular-nums ${
                        isTransfer
                          ? 'text-slate-700 dark:text-zinc-200'
                          : tx.type === 'receita'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-500 dark:text-rose-400'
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
                  </motion.li>
                );
              })}
            </ul>
          </Card>
        ))
      )}
    </div>
  );
}
