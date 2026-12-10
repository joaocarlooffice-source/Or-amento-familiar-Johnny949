import { useMemo, useState } from 'react';
import { Banknote, CreditCard, Landmark, PiggyBank, QrCode, Wallet } from 'lucide-react';
import { useApp } from '../store/AppContext';
import {
  accountBalances,
  accountTransactions,
  accountTxSign,
  type AccountBalance,
} from '../lib/accounts';
import { endpointLabel } from '../lib/invoice';
import { formatDateBR } from '../lib/format';
import { MONTHS_PT } from '../types';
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

const ACCOUNT_ICONS: Record<string, typeof Wallet> = {
  dinheiro: Banknote,
  'conta-corrente': Landmark,
  pix: QrCode,
};

const btnPrimary =
  'inline-flex items-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-accent-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-accent';

export function Contas() {
  const { state } = useApp();
  const now = new Date();
  // Mês de referência só para a fatura do cartão; o saldo das contas é
  // acumulado (todos os lançamentos, sem filtro de mês).
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [selected, setSelected] = useState<AccountBalance | null>(null);
  const [filter, setFilter] = useState<TxFilterState>(EMPTY_TX_FILTER);

  const balances = useMemo(
    () => accountBalances(state, year, month),
    [state, year, month],
  );
  const accounts = balances.filter((b) => b.kind === 'conta');
  const cards = balances.filter((b) => b.kind === 'cartao');
  const reserva = balances.find((b) => b.kind === 'reserva');

  // Cada conta é um "lugar onde o dinheiro fica" (espécie, banco, Pix).
  // O saldo inicial é um valor único do orçamento — não pertence a uma
  // conta específica — por isso aparece separado aqui, somado ao
  // movimento dos lançamentos: total em contas = inicial + movimento.
  const movimento = accounts.reduce((s, a) => s + a.balance, 0);
  const totalEmContas = state.openingBalance + movimento;

  const selectedTxs = useMemo(
    () => (selected ? filterTransactions(accountTransactions(state, selected.key), filter) : []),
    [state, selected, filter],
  );
  const selectedTxCount = useMemo(
    () => (selected ? accountTransactions(state, selected.key).length : 0),
    [state, selected],
  );

  const openAccount = (acc: AccountBalance) => {
    setFilter(EMPTY_TX_FILTER);
    setSelected(acc);
  };
  const closeModal = () => setSelected(null);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-800 dark:text-zinc-100">Contas</h1>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-zinc-400">
            Cada conta é um lugar onde o dinheiro fica. Toque numa conta para ver o extrato.
          </p>
        </div>
        <MonthNav year={year} month={month} onChange={(y, m) => { setYear(y); setMonth(m); }} />
      </div>

      {/* ── Saldo inicial + movimento ── */}
      <Card className="grid grid-cols-1 gap-4 p-4 sm:grid-cols-3">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-zinc-400">
            Saldo inicial
          </p>
          <Money value={state.openingBalance} className="mt-0.5 block text-lg font-bold text-slate-800 dark:text-zinc-100" />
          <p className="mt-0.5 text-xs text-slate-500 dark:text-zinc-400">
            Acumulado anterior ao ano vigente — não pertence a uma conta específica.
          </p>
        </div>
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-zinc-400">
            Movimento (lançamentos)
          </p>
          <Money
            value={movimento}
            className={`mt-0.5 block text-lg font-bold ${movimento < 0 ? 'text-rose-500 dark:text-rose-400' : 'text-slate-800 dark:text-zinc-100'}`}
          />
          <p className="mt-0.5 text-xs text-slate-500 dark:text-zinc-400">
            Receitas − despesas + transferências, em todas as contas.
          </p>
        </div>
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-zinc-400">
            Total em contas
          </p>
          <Money
            value={totalEmContas}
            className={`mt-0.5 block text-lg font-bold ${totalEmContas < 0 ? 'text-rose-500 dark:text-rose-400' : 'text-slate-800 dark:text-zinc-100'}`}
          />
          <p className="mt-0.5 text-xs text-slate-500 dark:text-zinc-400">
            Saldo inicial + movimento. A reserva é uma alocação desse total, não um valor a mais.
          </p>
        </div>
      </Card>
      <p className="-mt-2 text-xs text-slate-500 dark:text-zinc-400">
        O mês acima só muda a fatura exibida nos cartões — o saldo das contas é acumulado, sem filtro de mês.
      </p>

      {/* ── Contas ── */}
      <h2 className="pt-1 text-sm font-bold uppercase tracking-wide text-slate-500 dark:text-zinc-400">
        Contas
      </h2>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {accounts.map((acc) => {
          const Icon = ACCOUNT_ICONS[acc.key] ?? Wallet;
          return (
            <button
              key={acc.key}
              type="button"
              onClick={() => openAccount(acc)}
              className="text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded-2xl"
            >
              <Card className="space-y-3 p-4 transition hover:border-accent/50">
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent">
                    <Icon className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-800 dark:text-zinc-100">{acc.label}</p>
                    <p className="text-xs text-slate-500 dark:text-zinc-400">
                      {acc.txCount} {acc.txCount === 1 ? 'lançamento' : 'lançamentos'}
                    </p>
                  </div>
                </div>
                <Money
                  value={acc.balance}
                  className={`block text-xl font-bold tabular-nums ${
                    acc.balance < 0 ? 'text-rose-500 dark:text-rose-400' : 'text-slate-800 dark:text-zinc-100'
                  }`}
                />
                <p className="flex flex-wrap gap-x-3 text-xs text-slate-500 dark:text-zinc-400">
                  <span>
                    Entradas{' '}
                    <Money value={acc.income} className="font-semibold text-emerald-600 dark:text-emerald-400" />
                  </span>
                  <span>
                    Saídas{' '}
                    <Money value={acc.expense} className="font-semibold text-rose-500 dark:text-rose-400" />
                  </span>
                </p>
              </Card>
            </button>
          );
        })}
      </div>

      {/* ── Cartões ── */}
      <h2 className="pt-1 text-sm font-bold uppercase tracking-wide text-slate-500 dark:text-zinc-400">
        Cartões de crédito
      </h2>
      {cards.length === 0 ? (
        <Card>
          <EmptyState
            icon={CreditCard}
            title="Nenhum cartão cadastrado"
            description="Cadastre um cartão na página de Cartões para acompanhar a fatura e o total pendente aqui."
          />
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {cards.map((card) => (
            <button
              key={card.key}
              type="button"
              onClick={() => openAccount(card)}
              className="text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded-2xl"
            >
              <Card className="space-y-3 p-4 transition hover:border-accent/50">
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-50 text-rose-500 dark:bg-rose-500/10 dark:text-rose-400">
                    <CreditCard className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-800 dark:text-zinc-100">{card.label}</p>
                    <p className="text-xs text-slate-500 dark:text-zinc-400">
                      {card.txCount} {card.txCount === 1 ? 'lançamento' : 'lançamentos'} no cartão
                    </p>
                  </div>
                </div>
                <div>
                  <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-zinc-400">
                    Total pendente
                  </p>
                  <Money value={card.balance} className="block text-xl font-bold tabular-nums text-rose-500 dark:text-rose-400" />
                </div>
                <p className="text-xs text-slate-500 dark:text-zinc-400">
                  Fatura de {MONTHS_PT[month - 1]} de {year}:{' '}
                  <Money value={card.monthInvoice ?? 0} className="font-semibold text-slate-700 dark:text-zinc-200" />
                </p>
              </Card>
            </button>
          ))}
        </div>
      )}

      {/* ── Reserva ── */}
      <h2 className="pt-1 text-sm font-bold uppercase tracking-wide text-slate-500 dark:text-zinc-400">
        Reserva
      </h2>
      {reserva && (
        <button
          type="button"
          onClick={() => openAccount(reserva)}
          className="block w-full text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded-2xl"
        >
          <Card className="space-y-3 p-4 transition hover:border-accent/50">
            <div className="flex items-center gap-4">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-accent-soft text-accent">
                <PiggyBank className="h-6 w-6" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-zinc-400">
                  Total em reserva
                </p>
                <Money value={reserva.balance} className="text-xl font-bold text-slate-800 dark:text-zinc-100" />
              </div>
              <p className="hidden text-right text-xs text-slate-500 sm:block dark:text-zinc-400">
                {state.goals.length} {state.goals.length === 1 ? 'caixinha ativa' : 'caixinhas ativas'}
              </p>
            </div>
            {state.goals.length > 0 && (
              <ul className="divide-y divide-slate-100 dark:divide-zinc-800">
                {state.goals.map((goal) => (
                  <li key={goal.id} className="flex items-center justify-between gap-3 py-1.5 text-sm">
                    <span className="flex min-w-0 items-center gap-2 text-slate-600 dark:text-zinc-300">
                      <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: goal.color }} aria-hidden />
                      <span className="truncate">{goal.name}</span>
                    </span>
                    <Money value={goal.current} className="shrink-0 font-semibold text-slate-800 dark:text-zinc-100" />
                  </li>
                ))}
              </ul>
            )}
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              Toque para ver os aportes e retiradas feitos por transferência. Aportes feitos pelo botão “Aportar” nas
              Metas não são lançamentos e não aparecem no extrato.
            </p>
          </Card>
        </button>
      )}

      {/* ── Extrato ── */}
      <Modal
        open={selected !== null}
        onClose={closeModal}
        title={selected ? `Extrato — ${selected.label}` : 'Extrato'}
      >
        {selected && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="text-sm text-slate-500 dark:text-zinc-400">
                {selected.kind === 'conta'
                  ? 'Saldo acumulado (todos os meses)'
                  : selected.kind === 'cartao'
                    ? `Total pendente · fatura de ${MONTHS_PT[month - 1]} de ${year}`
                    : 'Soma das caixinhas'}
              </p>
              <Money value={selected.balance} className="text-lg font-bold text-slate-800 dark:text-zinc-100" />
            </div>
            <TxFilters
              txs={accountTransactions(state, selected.key)}
              categories={state.categories}
              value={filter}
              onChange={setFilter}
            />
            {selectedTxs.length === 0 ? (
              <EmptyState
                icon={Wallet}
                title={selectedTxCount === 0 ? 'Nenhum lançamento nesta conta' : 'Nada com esses filtros'}
                description={
                  selectedTxCount === 0
                    ? selected.kind === 'reserva'
                      ? 'Nenhuma transferência para ou de uma meta registrada. Aportes feitos pelo botão “Aportar” nas Metas não geram lançamento.'
                      : 'Ainda não há lançamentos nesta conta.'
                    : 'Nenhum lançamento desta conta corresponde à tag ou categoria selecionada.'
                }
              />
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-zinc-800">
                {selectedTxs.map((tx) => {
                  const isTransfer = tx.type === 'transferencia';
                  const sign = accountTxSign(tx, selected.key);
                  const label = isTransfer
                    ? `${endpointLabel(state, tx.transferFrom)} → ${endpointLabel(state, tx.transferTo)}`
                    : tx.description;
                  return (
                    <li key={tx.id} className="flex flex-wrap items-center gap-3 py-3">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-slate-800 dark:text-zinc-100">{label}</p>
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-zinc-400">
                          {formatDateBR(tx.date)}
                          {isTransfer ? ' · Transferência' : ''}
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
                        value={sign * tx.amount}
                        className={`w-24 text-right text-sm font-bold tabular-nums ${
                          sign > 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : sign < 0
                              ? 'text-rose-500 dark:text-rose-400'
                              : 'text-slate-700 dark:text-zinc-200'
                        }`}
                      />
                    </li>
                  );
                })}
              </ul>
            )}
            <div className="flex justify-end">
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
