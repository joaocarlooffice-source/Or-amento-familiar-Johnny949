import { useMemo, useState } from 'react';
import { ArrowLeftRight, CalendarDays, Pencil } from 'lucide-react';
import { useApp } from '../store/AppContext';
import { monthTransactions, summarizeMonth } from '../lib/calc';
import { endpointLabel } from '../lib/invoice';
import { formatBRLShort, formatDateBR } from '../lib/format';
import { categoryIcon } from '../lib/icons';
import { Money } from '../components/ui/Money';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { Modal } from '../components/ui/Modal';
import { StatusBadge } from '../components/ui/Badge';
import { MonthNav } from '../components/layout/MonthNav';
import {
  EMPTY_TX_FILTER,
  TxFilters,
  filterTransactions,
  type TxFilterState,
} from '../components/transactions/TxFilters';

const WEEKDAYS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];

const btnPrimary =
  'inline-flex items-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-accent-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-accent';

const btnOutline =
  'inline-flex items-center gap-2 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-600 transition hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800';

function toISO(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function Calendario() {
  const { state, setEditingTx, setPage } = useApp();
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [filter, setFilter] = useState<TxFilterState>(EMPTY_TX_FILTER);

  const summary = useMemo(() => summarizeMonth(state, year, month), [state, year, month]);

  // Totais por dia (só receitas/despesas; transferências e ignorados fora).
  const dayTotals = useMemo(() => {
    const map = new Map<string, { receitas: number; despesas: number }>();
    for (const t of monthTransactions(state, year, month)) {
      if (t.ignored || t.type === 'transferencia') continue;
      const entry = map.get(t.date) ?? { receitas: 0, despesas: 0 };
      if (t.type === 'receita') entry.receitas += t.amount;
      else entry.despesas += t.amount;
      map.set(t.date, entry);
    }
    return map;
  }, [state, year, month]);

  // Grade: semanas começando na segunda-feira.
  const cells = useMemo(() => {
    const firstDow = (new Date(year, month - 1, 1).getDay() + 6) % 7; // 0 = segunda
    const dim = new Date(year, month, 0).getDate();
    const list: (string | null)[] = Array(firstDow).fill(null);
    for (let d = 1; d <= dim; d++) list.push(toISO(year, month, d));
    while (list.length % 7 !== 0) list.push(null);
    return list;
  }, [year, month]);

  const todayISO = toISO(now.getFullYear(), now.getMonth() + 1, now.getDate());

  const dayTxs = useMemo(
    () =>
      selectedDay
        ? filterTransactions(
            state.transactions
              .filter((t) => t.date === selectedDay && !t.ignored)
              .sort((a, b) => b.description.localeCompare(a.description)),
            filter,
          )
        : [],
    [state, selectedDay, filter],
  );
  const dayTxCount = useMemo(
    () => (selectedDay ? state.transactions.filter((t) => t.date === selectedDay && !t.ignored).length : 0),
    [state, selectedDay],
  );

  const openDay = (iso: string) => {
    setFilter(EMPTY_TX_FILTER);
    setSelectedDay(iso);
  };
  const closeModal = () => setSelectedDay(null);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-800 dark:text-zinc-100">Calendário</h1>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-zinc-400">
            Receitas e despesas de cada dia do mês. Toque num dia para ver os lançamentos.
          </p>
        </div>
        <MonthNav year={year} month={month} onChange={(y, m) => { setYear(y); setMonth(m); }} />
      </div>

      <Card className="flex flex-wrap items-center gap-x-6 gap-y-2 p-4 text-sm">
        <span>
          Receitas no mês{' '}
          <Money value={summary.receitas} className="font-bold text-emerald-600 dark:text-emerald-400" />
        </span>
        <span>
          Despesas no mês{' '}
          <Money value={summary.despesas} className="font-bold text-rose-500 dark:text-rose-400" />
        </span>
        <span>
          Saldo do mês{' '}
          <Money
            value={summary.saldoMes}
            className={`font-bold ${summary.saldoMes < 0 ? 'text-rose-500 dark:text-rose-400' : 'text-slate-800 dark:text-zinc-100'}`}
          />
        </span>
      </Card>

      <Card className="overflow-hidden">
        <div className="grid grid-cols-7 border-b border-slate-100 bg-slate-50/70 dark:border-zinc-800 dark:bg-zinc-800/50">
          {WEEKDAYS.map((d) => (
            <div
              key={d}
              className="px-1 py-2 text-center text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-zinc-400"
            >
              {d}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7">
          {cells.map((iso, i) => {
            if (!iso) return <div key={`blank-${i}`} className="min-h-16 bg-slate-50/40 sm:min-h-20 dark:bg-zinc-900/40" />;
            const totals = dayTotals.get(iso);
            const receitas = totals?.receitas ?? 0;
            const despesas = totals?.despesas ?? 0;
            const saldo = receitas - despesas;
            const hasMovement = receitas > 0 || despesas > 0;
            const isToday = iso === todayISO;
            const [, , day] = iso.split('-');
            return (
              <button
                key={iso}
                type="button"
                onClick={() => openDay(iso)}
                aria-label={`${formatDateBR(iso)}${hasMovement ? ` — receitas ${formatBRLShort(receitas)}, despesas ${formatBRLShort(despesas)}` : ' — sem lançamentos'}`}
                className={`flex min-h-16 flex-col items-stretch gap-0.5 border-b border-r border-slate-100 p-1.5 text-left transition hover:bg-accent-soft/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent sm:min-h-20 sm:p-2 dark:border-zinc-800 ${
                  isToday ? 'bg-accent-soft/50' : ''
                }`}
              >
                <span
                  className={`text-xs font-bold tabular-nums sm:text-sm ${
                    isToday
                      ? 'text-accent'
                      : hasMovement
                        ? 'text-slate-800 dark:text-zinc-100'
                        : 'text-slate-400 dark:text-zinc-500'
                  }`}
                >
                  {Number(day)}
                </span>
                {hasMovement && (
                  <>
                    {receitas > 0 && (
                      <span className="truncate text-[10px] font-semibold tabular-nums text-emerald-600 sm:text-[11px] dark:text-emerald-400">
                        + {formatBRLShort(receitas)}
                      </span>
                    )}
                    {despesas > 0 && (
                      <span className="truncate text-[10px] font-semibold tabular-nums text-rose-500 sm:text-[11px] dark:text-rose-400">
                        − {formatBRLShort(despesas)}
                      </span>
                    )}
                    <span
                      className={`mt-auto hidden truncate border-t border-slate-100 pt-0.5 text-[11px] font-bold tabular-nums sm:block dark:border-zinc-800 ${
                        saldo < 0 ? 'text-rose-500 dark:text-rose-400' : 'text-slate-700 dark:text-zinc-200'
                      }`}
                    >
                      {formatBRLShort(saldo)}
                    </span>
                  </>
                )}
              </button>
            );
          })}
        </div>
      </Card>
      <p className="text-xs text-slate-500 dark:text-zinc-400">
        Os valores do dia somam receitas e despesas (transferências e lançamentos ignorados ficam fora). O saldo do
        dia é receitas − despesas.
      </p>

      {/* ── Lançamentos do dia ── */}
      <Modal
        open={selectedDay !== null}
        onClose={closeModal}
        title={selectedDay ? formatDateBR(selectedDay) : 'Dia'}
      >
        {selectedDay && (
          <div className="space-y-4">
            <TxFilters
              txs={state.transactions.filter((t) => t.date === selectedDay && !t.ignored)}
              categories={state.categories}
              value={filter}
              onChange={setFilter}
            />
            {dayTxs.length === 0 ? (
              <EmptyState
                icon={CalendarDays}
                title={dayTxCount === 0 ? 'Nenhum lançamento neste dia' : 'Nada com esses filtros'}
                description={
                  dayTxCount === 0
                    ? 'Nenhuma receita, despesa ou transferência registrada nesta data.'
                    : 'Nenhum lançamento deste dia corresponde à tag ou categoria selecionada.'
                }
              />
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-zinc-800">
                {dayTxs.map((tx) => {
                  const cat = state.categories.find((c) => c.id === tx.categoryId);
                  const Icon = categoryIcon(cat?.icon ?? 'Tag');
                  const isTransfer = tx.type === 'transferencia';
                  const label = isTransfer
                    ? `${endpointLabel(state, tx.transferFrom)} → ${endpointLabel(state, tx.transferTo)}`
                    : tx.description;
                  return (
                    <li key={tx.id} className="flex flex-wrap items-center gap-3 py-3">
                      {isTransfer ? (
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-500 dark:bg-zinc-800 dark:text-zinc-400" aria-hidden>
                          <ArrowLeftRight className="h-4 w-4" />
                        </span>
                      ) : (
                        <span
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white"
                          style={{ backgroundColor: cat?.color ?? '#94a3b8' }}
                          aria-hidden
                        >
                          <Icon className="h-4 w-4" />
                        </span>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-slate-800 dark:text-zinc-100">{label}</p>
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-zinc-400">
                          {isTransfer ? 'Transferência' : (cat?.name ?? 'Sem categoria')}
                          {tx.subcategory ? ` · ${tx.subcategory}` : ''}
                          {tx.recurring?.installmentsTotal ? ` · Parcela ${tx.recurring.installmentNumber}/${tx.recurring.installmentsTotal}` : ''}
                        </p>
                        {(tx.tags ?? []).length > 0 && (
                          <p className="mt-1 flex flex-wrap gap-1">
                            {(tx.tags ?? []).map((tag) => (
                              <span
                                key={tag}
                                className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500 dark:bg-zinc-800 dark:text-zinc-400"
                              >
                                #{tag}
                              </span>
                            ))}
                          </p>
                        )}
                      </div>
                      <StatusBadge status={tx.status} />
                      <Money
                        value={isTransfer ? tx.amount : tx.type === 'receita' ? tx.amount : -tx.amount}
                        className={`w-24 text-right text-sm font-bold tabular-nums ${
                          isTransfer
                            ? 'text-slate-700 dark:text-zinc-200'
                            : tx.type === 'receita'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-rose-500 dark:text-rose-400'
                        }`}
                      />
                      <button
                        type="button"
                        onClick={() => setEditingTx(tx)}
                        title="Editar lançamento"
                        aria-label={`Editar "${tx.description}"`}
                        className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => {
                  closeModal();
                  setPage('lancamentos');
                }}
                className={btnOutline}
              >
                Ver em Lançamentos
              </button>
              <button type="button" onClick={closeModal} className={btnPrimary}>
                Fechar
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
