import { useMemo, useState } from 'react';
import {
  Banknote,
  CreditCard,
  Info,
  Landmark,
  MoreVertical,
  Pencil,
  PiggyBank,
  QrCode,
  ReceiptText,
  Wallet,
} from 'lucide-react';
import { useApp } from '../store/AppContext';
import {
  accountBalances,
  accountMonthMovement,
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
  const { state, dispatch, toast } = useApp();
  const now = new Date();
  // Mês de referência só para a fatura do cartão; o saldo das contas é
  // acumulado (todos os lançamentos, sem filtro de mês).
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [selected, setSelected] = useState<AccountBalance | null>(null);
  const [filter, setFilter] = useState<TxFilterState>(EMPTY_TX_FILTER);
  // Menu (•••) aberto por conta, modal de detalhes e de reajuste.
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [details, setDetails] = useState<AccountBalance | null>(null);
  const [adjustFor, setAdjustFor] = useState<AccountBalance | null>(null);
  const [adjustValue, setAdjustValue] = useState('');
  // Opções de exibição (só desta página, sem persistência).
  const [onlyWithBalance, setOnlyWithBalance] = useState(false);
  const [includeOpening, setIncludeOpening] = useState(true);

  const balances = useMemo(
    () => accountBalances(state, year, month),
    [state, year, month],
  );
  const accounts = balances.filter((b) => b.kind === 'conta');
  const cards = balances.filter((b) => b.kind === 'cartao');
  const reserva = balances.find((b) => b.kind === 'reserva');
  // "Apenas com saldo": esconde contas/cartões zerados (a reserva segue
  // a mesma regra — zerada, some da lista).
  const visibleAccounts = onlyWithBalance ? accounts.filter((a) => a.balance !== 0) : accounts;
  const visibleCards = onlyWithBalance ? cards.filter((c) => c.balance !== 0) : cards;
  const visibleReserva = !onlyWithBalance || (reserva && reserva.balance !== 0) ? reserva : undefined;

  // Cada conta é um "lugar onde o dinheiro fica" (espécie, banco, Pix).
  // O saldo inicial é um valor único do orçamento — não pertence a uma
  // conta específica — por isso aparece separado aqui, somado ao
  // movimento dos lançamentos: total em contas = inicial + movimento.
  // "Considerar saldo inicial" desligado: o total passa a ser só o
  // movimento (o saldo inicial continua exibido, mas fora do total).
  const movimento = accounts.reduce((s, a) => s + a.balance, 0);
  const totalEmContas = (includeOpening ? state.openingBalance : 0) + movimento;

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
    setMenuFor(null);
    setSelected(acc);
  };
  const closeModal = () => setSelected(null);

  // Reajustar saldo: edita o SALDO INICIAL DO ORÇAMENTO (único, não é
  // por conta) — o menu fica na conta, mas o valor é o global. O modal
  // deixa isso explícito para não parecer saldo da conta.
  const openAdjust = (acc: AccountBalance) => {
    setMenuFor(null);
    setAdjustValue(String(state.openingBalance));
    setAdjustFor(acc);
  };
  const handleAdjustSave = () => {
    const value = Number(adjustValue.replace(',', '.'));
    if (!Number.isFinite(value)) {
      toast({ title: 'Informe um valor válido para o saldo inicial', kind: 'error' });
      return;
    }
    dispatch({ type: 'SET_OPENING_BALANCE', value });
    toast({ title: 'Saldo inicial atualizado', description: 'Vale para todo o orçamento, não só para esta conta.', kind: 'success' });
    setAdjustFor(null);
  };
  const detailsMovement = useMemo(
    () => (details ? accountMonthMovement(state, details.key, year, month) : null),
    [state, details, year, month],
  );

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
            {!includeOpening && ' Não incluído no total abaixo (ver opções de exibição).'}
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
            {includeOpening
              ? 'Saldo inicial + movimento. A reserva é uma alocação desse total, não um valor a mais.'
              : 'Só o movimento — o saldo inicial está fora do total (ver opções de exibição).'}
          </p>
        </div>
      </Card>
      <p className="-mt-2 text-xs text-slate-500 dark:text-zinc-400">
        O mês acima só muda a fatura exibida nos cartões — o saldo das contas é acumulado, sem filtro de mês.
      </p>

      {/* ── Opções de exibição ── */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setOnlyWithBalance((v) => !v)}
          aria-pressed={onlyWithBalance}
          className={`rounded-xl border px-3.5 py-2 text-sm font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
            onlyWithBalance
              ? 'border-accent bg-accent-soft text-accent'
              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800'
          }`}
        >
          Apenas com saldo
        </button>
        <button
          type="button"
          onClick={() => setIncludeOpening((v) => !v)}
          aria-pressed={includeOpening}
          className={`rounded-xl border px-3.5 py-2 text-sm font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
            includeOpening
              ? 'border-accent bg-accent-soft text-accent'
              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800'
          }`}
        >
          Considerar saldo inicial
        </button>
      </div>

      {/* ── Contas ── */}
      <h2 className="pt-1 text-sm font-bold uppercase tracking-wide text-slate-500 dark:text-zinc-400">
        Contas
      </h2>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {visibleAccounts.map((acc) => {
          const Icon = ACCOUNT_ICONS[acc.key] ?? Wallet;
          return (
            <div key={acc.key} className="relative">
              <button
                type="button"
                onClick={() => openAccount(acc)}
                className="block w-full text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded-2xl"
              >
                <Card className="space-y-3 p-4 pr-11 transition hover:border-accent/50">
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
              <AccountMenu
                acc={acc}
                open={menuFor === acc.key}
                onToggle={() => setMenuFor(menuFor === acc.key ? null : acc.key)}
                onClose={() => setMenuFor(null)}
                onExtrato={() => openAccount(acc)}
                onAdjust={() => openAdjust(acc)}
                onDetalhes={() => {
                  setMenuFor(null);
                  setDetails(acc);
                }}
              />
            </div>
          );
        })}
      </div>
      {visibleAccounts.length === 0 && (
        <p className="text-sm text-slate-500 dark:text-zinc-400">
          {onlyWithBalance
            ? 'Nenhuma conta com saldo — desative "Apenas com saldo" para ver as zeradas.'
            : 'Nenhuma conta.'}
        </p>
      )}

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
          {visibleCards.map((card) => (
            <div key={card.key} className="relative">
              <button
                type="button"
                onClick={() => openAccount(card)}
                className="block w-full text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded-2xl"
              >
                <Card className="space-y-3 p-4 pr-11 transition hover:border-accent/50">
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
              {/* Cartão não tem "Reajustar saldo": o saldo inicial é do
                  orçamento, não do cartão — o pendente é só a soma das
                  despesas não pagas. */}
              <AccountMenu
                acc={card}
                open={menuFor === card.key}
                onToggle={() => setMenuFor(menuFor === card.key ? null : card.key)}
                onClose={() => setMenuFor(null)}
                onExtrato={() => openAccount(card)}
                onDetalhes={() => {
                  setMenuFor(null);
                  setDetails(card);
                }}
              />
            </div>
          ))}
        </div>
      )}
      {cards.length > 0 && visibleCards.length === 0 && (
        <p className="text-sm text-slate-500 dark:text-zinc-400">
          Nenhum cartão com saldo pendente — desative "Apenas com saldo" para ver os zerados.
        </p>
      )}

      {/* ── Reserva ── */}
      <h2 className="pt-1 text-sm font-bold uppercase tracking-wide text-slate-500 dark:text-zinc-400">
        Reserva
      </h2>
      {visibleReserva && (
        <div className="relative">
          <button
            type="button"
            onClick={() => openAccount(visibleReserva)}
            className="block w-full text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded-2xl"
          >
            <Card className="space-y-3 p-4 pr-11 transition hover:border-accent/50">
              <div className="flex items-center gap-4">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-accent-soft text-accent">
                  <PiggyBank className="h-6 w-6" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-zinc-400">
                    Total em reserva
                  </p>
                  <Money value={visibleReserva.balance} className="text-xl font-bold text-slate-800 dark:text-zinc-100" />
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
          {/* Reserva também não tem "Reajustar saldo" (ver comentário no cartão). */}
          <AccountMenu
            acc={visibleReserva}
            open={menuFor === visibleReserva.key}
            onToggle={() => setMenuFor(menuFor === visibleReserva.key ? null : visibleReserva.key)}
            onClose={() => setMenuFor(null)}
            onExtrato={() => openAccount(visibleReserva)}
            onDetalhes={() => {
              setMenuFor(null);
              setDetails(visibleReserva);
            }}
          />
        </div>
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

      {/* ── Detalhes da conta ── */}
      <Modal
        open={details !== null}
        onClose={() => setDetails(null)}
        title={details ? `Detalhes — ${details.label}` : 'Detalhes'}
      >
        {details && (
          <div className="space-y-4">
            <ul className="divide-y divide-slate-100 rounded-xl border border-slate-100 text-sm dark:divide-zinc-800 dark:border-zinc-800">
              <li className="flex items-center justify-between px-3 py-2.5">
                <span className="text-slate-600 dark:text-zinc-300">
                  {details.kind === 'cartao' ? 'Total pendente' : 'Saldo'}
                </span>
                <Money value={details.balance} className="font-bold text-slate-800 tabular-nums dark:text-zinc-100" />
              </li>
              <li className="flex items-center justify-between px-3 py-2.5">
                <span className="text-slate-600 dark:text-zinc-300">
                  Entradas em {MONTHS_PT[month - 1]} de {year}
                </span>
                <Money value={detailsMovement?.income ?? 0} className="font-semibold text-emerald-600 tabular-nums dark:text-emerald-400" />
              </li>
              <li className="flex items-center justify-between px-3 py-2.5">
                <span className="text-slate-600 dark:text-zinc-300">
                  Saídas em {MONTHS_PT[month - 1]} de {year}
                </span>
                <Money value={detailsMovement?.expense ?? 0} className="font-semibold text-rose-500 tabular-nums dark:text-rose-400" />
              </li>
              <li className="flex items-center justify-between px-3 py-2.5">
                <span className="text-slate-600 dark:text-zinc-300">
                  Movimento em {MONTHS_PT[month - 1]} de {year}
                </span>
                <Money value={detailsMovement?.balance ?? 0} className="font-bold text-slate-800 tabular-nums dark:text-zinc-100" />
              </li>
              <li className="flex items-center justify-between px-3 py-2.5">
                <span className="text-slate-600 dark:text-zinc-300">Lançamentos no mês</span>
                <span className="font-semibold tabular-nums text-slate-800 dark:text-zinc-100">
                  {detailsMovement?.count ?? 0}
                </span>
              </li>
              <li className="flex items-center justify-between px-3 py-2.5">
                <span className="text-slate-600 dark:text-zinc-300">Lançamentos no total</span>
                <span className="font-semibold tabular-nums text-slate-800 dark:text-zinc-100">
                  {details.txCount}
                </span>
              </li>
            </ul>
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              O mês acima é o de referência da página — ele só muda a fatura exibida nos cartões.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  const acc = details;
                  setDetails(null);
                  openAccount(acc);
                }}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-600 transition hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
              >
                <ReceiptText className="h-4 w-4" /> Ver extrato
              </button>
              <button type="button" onClick={() => setDetails(null)} className={btnPrimary}>
                Fechar
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* ── Reajustar saldo (saldo inicial do orçamento) ──
          O saldo inicial é ÚNICO do orçamento — não existe saldo inicial
          por conta no modelo. O menu fica na conta por praticidade, mas o
          valor editado aqui é o global, e o modal deixa isso explícito. */}
      <Modal
        open={adjustFor !== null}
        onClose={() => setAdjustFor(null)}
        title={adjustFor ? `Reajustar saldo — ${adjustFor.label}` : 'Reajustar saldo'}
      >
        {adjustFor && (
          <div className="space-y-4">
            <p className="text-sm leading-relaxed text-slate-600 dark:text-zinc-300">
              Este é o <strong>saldo inicial do orçamento</strong> — um valor único, que não
              pertence a nenhuma conta específica. Ele soma ao movimento de todas as contas no
              total exibido no topo da página.
            </p>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-500 dark:text-zinc-400">
                Saldo inicial (R$)
              </span>
              <input
                type="number"
                step="0.01"
                inputMode="decimal"
                value={adjustValue}
                onChange={(e) => setAdjustValue(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 shadow-sm outline-none transition focus:border-accent focus-visible:ring-2 focus-visible:ring-accent dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                autoFocus
              />
            </label>
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              Valor atual: <Money value={state.openingBalance} className="font-semibold" /> · O
              saldo das contas em si não muda — ele é a soma dos lançamentos.
            </p>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setAdjustFor(null)}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-600 transition hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
              >
                Cancelar
              </button>
              <button type="button" onClick={handleAdjustSave} className={btnPrimary}>
                Salvar saldo inicial
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

// ── Menu (•••) por conta ──────────────────────────────────────────────────
// Extrato abre o modal que já existia; Reajustar saldo só aparece nas
// contas (dinheiro/conta-corrente/Pix) — cartão e reserva não têm saldo
// inicial próprio. Conciliação bancária e calculadora de conta ficaram
// FORA desta leva: não há dados de extrato bancário no app para conciliar,
// nem demanda registrada para a calculadora.

function AccountMenu({
  acc,
  open,
  onToggle,
  onClose,
  onExtrato,
  onAdjust,
  onDetalhes,
}: {
  acc: AccountBalance;
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
  onExtrato: () => void;
  /** Ausente em cartões e na reserva (sem saldo inicial próprio). */
  onAdjust?: () => void;
  onDetalhes: () => void;
}) {
  const itemCls =
    'flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left text-sm font-medium text-slate-700 transition hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent dark:text-zinc-200 dark:hover:bg-zinc-800';
  return (
    <div className="absolute right-2 top-2 z-10">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onToggle();
        }}
        aria-label={`Opções de ${acc.label}`}
        aria-expanded={open}
        aria-haspopup="menu"
        className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
      >
        <MoreVertical className="h-4 w-4" />
      </button>
      {open && (
        <>
          <button
            type="button"
            aria-label="Fechar menu"
            onClick={onClose}
            className="fixed inset-0 z-10 cursor-default"
          />
          <div
            role="menu"
            className="absolute right-0 top-full z-20 mt-1 w-52 overflow-hidden rounded-2xl border border-slate-200 bg-white py-1 shadow-xl dark:border-zinc-700 dark:bg-zinc-900 dark:shadow-black/60"
          >
            <button type="button" role="menuitem" onClick={onExtrato} className={itemCls}>
              <ReceiptText className="h-4 w-4 text-slate-400" /> Extrato
            </button>
            {onAdjust && (
              <button type="button" role="menuitem" onClick={onAdjust} className={itemCls}>
                <Pencil className="h-4 w-4 text-slate-400" /> Reajustar saldo
              </button>
            )}
            <button type="button" role="menuitem" onClick={onDetalhes} className={itemCls}>
              <Info className="h-4 w-4 text-slate-400" /> Detalhes
            </button>
          </div>
        </>
      )}
    </div>
  );
}
