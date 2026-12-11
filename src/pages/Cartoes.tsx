import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { motion } from 'framer-motion';
import { ChevronDown, CreditCard, Pencil, Plus, Trash2, Zap } from 'lucide-react';
import { useApp } from '../store/AppContext';
import { formatBRL, formatDateBR, toISODate } from '../lib/format';
import { monthTransactions } from '../lib/calc';
import { anticipationTargets, groupByDate, invoiceTotal, nextMonths } from '../lib/invoice';
import { MONTHS_PT } from '../types';
import { CATEGORY_COLORS } from '../data/seed-categories';
import { ownerLabel } from '../lib/owner';
import type { Card as CardType, Owner, Transaction } from '../types';
import { Money } from '../components/ui/Money';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { ProgressBar } from '../components/ui/ProgressBar';
import { OwnerBadge, StatusBadge } from '../components/ui/Badge';
import { Modal } from '../components/ui/Modal';
import { MonthNav } from '../components/layout/MonthNav';
import { TransactionForm } from '../components/transactions/TransactionForm';

const inputCls =
  'w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 shadow-sm outline-none transition focus:border-accent focus-visible:ring-2 focus-visible:ring-accent dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100';

const labelCls = 'mb-1 block text-xs font-medium text-slate-500 dark:text-zinc-400';

const btnPrimary =
  'inline-flex items-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-accent-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-accent';

interface CardFormState {
  name: string;
  holder: Owner;
  limit: string;
  closingDay: string;
  dueDay: string;
  color: string;
}

const EMPTY_FORM: CardFormState = {
  name: '',
  holder: 'casal',
  limit: '',
  closingDay: '10',
  dueDay: '15',
  color: CATEGORY_COLORS[12] ?? '#ec4899',
};

function toForm(card: CardType): CardFormState {
  return {
    name: card.name,
    holder: card.holder,
    limit: String(card.limit),
    closingDay: String(card.closingDay),
    dueDay: String(card.dueDay),
    color: card.color,
  };
}

function clampDay(v: string): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return 1;
  return Math.max(1, Math.min(31, Math.round(n)));
}

/** Recolhimento da página de Cartões: tudo começa fechado; a escolha fica guardada no aparelho. */
const EXPANDED_KEY = 'orcamento-familiar:cartoes-expandidos';

interface ExpandedState {
  invoice: boolean;
  cards: string[];
}

function loadExpandedState(): ExpandedState {
  try {
    const raw = localStorage.getItem(EXPANDED_KEY);
    if (!raw) return { invoice: false, cards: [] };
    const parsed = JSON.parse(raw) as Partial<ExpandedState>;
    return {
      invoice: parsed.invoice === true,
      cards: Array.isArray(parsed.cards)
        ? parsed.cards.filter((c): c is string => typeof c === 'string')
        : [],
    };
  } catch {
    return { invoice: false, cards: [] };
  }
}

export function Cartoes() {
  const { state, dispatch, toast } = useApp();
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [editing, setEditing] = useState<CardType | 'new' | null>(null);
  const [form, setForm] = useState<CardFormState>(EMPTY_FORM);
  const [buyCard, setBuyCard] = useState<CardType | null>(null);
  /** null = soma de todos os cartões na fatura exibida. */
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  /** Modal "quais despesas foram consideradas nesta fatura". */
  const [showInvoiceDetail, setShowInvoiceDetail] = useState(false);
  /** Recolhimento: tudo começa fechado (fatura do mês e cada cartão). */
  const [expanded, setExpanded] = useState<ExpandedState>(loadExpandedState);
  useEffect(() => {
    try {
      localStorage.setItem(EXPANDED_KEY, JSON.stringify(expanded));
    } catch {
      /* armazenamento indisponível — o recolhimento só vale para a sessão */
    }
  }, [expanded]);
  const toggleInvoice = () => setExpanded((e) => ({ ...e, invoice: !e.invoice }));
  const toggleCard = (id: string) =>
    setExpanded((e) => ({
      ...e,
      cards: e.cards.includes(id) ? e.cards.filter((c) => c !== id) : [...e.cards, id],
    }));

  const monthTxs = useMemo(() => monthTransactions(state, year, month), [state, year, month]);

  // ── Fatura: chips dos próximos 6 meses a partir do mês exibido ────────
  const chips = useMemo(() => nextMonths(year, month, 6), [year, month]);
  const chipTotals = useMemo(
    () =>
      chips.map((c) => invoiceTotal(state, c.year, c.month, selectedCardId)),
    [state, chips, selectedCardId],
  );

  // Lançamentos da fatura exibida (só despesas com cartão, sem ignorados),
  // agrupados por data, mais recente primeiro.
  const invoiceTxs = useMemo(
    () =>
      monthTxs
        .filter((t) => t.type === 'despesa' && t.cardId && !t.ignored)
        .filter((t) => (selectedCardId ? t.cardId === selectedCardId : true))
        .sort((a, b) => b.date.localeCompare(a.date)),
    [monthTxs, selectedCardId],
  );
  const invoiceGroups = useMemo(() => groupByDate(invoiceTxs), [invoiceTxs]);
  const invoiceTotalMes = invoiceTxs.reduce((s, t) => s + t.amount, 0);
  const selectedCard = selectedCardId ? state.cards.find((c) => c.id === selectedCardId) ?? null : null;

  // Parcelas que a antecipação marcaria como pagas, por cartão.
  const anticipateByCard = useMemo(() => {
    const map = new Map<string, Transaction[]>();
    for (const card of state.cards) {
      map.set(card.id, anticipationTargets(state, card.id, year, month));
    }
    return map;
  }, [state, year, month]);

  const handleAnticipate = (card: CardType) => {
    const targets = anticipateByCard.get(card.id) ?? [];
    if (targets.length === 0) return;
    const total = targets.reduce((s, t) => s + t.amount, 0);
    const groups = new Set(targets.map((t) => t.recurring?.groupId)).size;
    const ok = window.confirm(
      `Antecipar o pagamento de ${targets.length} ${targets.length === 1 ? 'parcela' : 'parcelas'} ` +
        `(${groups} ${groups === 1 ? 'compra' : 'compras'}) no cartão "${card.name}"?\n` +
        `Total: ${formatBRL(total)}\nAs parcelas passam para o status Pago.`,
    );
    if (!ok) return;
    for (const tx of targets) {
      dispatch({ type: 'UPDATE_TX', tx: { ...tx, status: 'pago' } });
    }
    toast({
      title: 'Pagamento antecipado',
      description: `${targets.length} ${targets.length === 1 ? 'parcela marcada' : 'parcelas marcadas'} como pagas no cartão ${card.name}.`,
      kind: 'success',
    });
  };

  const openNew = () => {
    setForm(EMPTY_FORM);
    setEditing('new');
  };

  const openEdit = (card: CardType) => {
    setForm(toForm(card));
    setEditing(card);
  };

  const closeModal = () => setEditing(null);

  const handleSave = (e: FormEvent) => {
    e.preventDefault();
    const name = form.name.trim();
    if (!name) {
      toast({ title: 'Informe o nome do cartão', kind: 'error' });
      return;
    }
    const limit = Number(form.limit);
    if (!Number.isFinite(limit) || limit < 0) {
      toast({ title: 'Informe um limite válido', kind: 'error' });
      return;
    }
    const payload = {
      name,
      holder: form.holder,
      limit,
      closingDay: clampDay(form.closingDay),
      dueDay: clampDay(form.dueDay),
      color: form.color,
    };
    if (editing && editing !== 'new') {
      dispatch({ type: 'UPDATE_CARD', card: { ...editing, ...payload } });
      toast({ title: 'Cartão atualizado', description: name, kind: 'success' });
    } else {
      dispatch({ type: 'ADD_CARD', card: payload });
      toast({ title: 'Cartão adicionado', description: name, kind: 'success' });
    }
    closeModal();
  };

  const handleDelete = (card: CardType) => {
    if (!window.confirm(`Excluir o cartão "${card.name}"? As transações dele permanecem na lista geral de lançamentos.`)) return;
    dispatch({ type: 'DELETE_CARD', id: card.id });
    toast({ title: 'Cartão excluído', description: card.name, kind: 'success' });
  };

  const totalFaturaMes = monthTxs
    .filter((t) => t.type === 'despesa' && t.cardId && !t.ignored)
    .reduce((s, t) => s + t.amount, 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-800 dark:text-zinc-100">Cartões</h1>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-zinc-400">
            Fatura total no mês: <Money value={totalFaturaMes} className="font-semibold text-slate-700 dark:text-zinc-200" />
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <MonthNav year={year} month={month} onChange={(y, m) => { setYear(y); setMonth(m); }} />
          <button type="button" onClick={openNew} className={btnPrimary}>
            <Plus className="h-4 w-4" /> Adicionar cartão
          </button>
        </div>
      </div>

      {/* ── Fatura: chips dos próximos 6 meses + lista agrupada por data ── */}
      {state.cards.length > 0 && (
        <section aria-label="Fatura do mês" className="space-y-3">
          <div
            className="flex gap-2 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            role="tablist"
            aria-label="Meses da fatura"
          >
            {chips.map((chip, i) => {
              const activeChip = chip.year === year && chip.month === month;
              return (
                <motion.button
                  key={`${chip.year}-${chip.month}`}
                  type="button"
                  role="tab"
                  aria-selected={activeChip}
                  whileTap={{ scale: 0.96 }}
                  onClick={() => {
                    setYear(chip.year);
                    setMonth(chip.month);
                  }}
                  className={`shrink-0 rounded-2xl border px-3.5 py-2 text-left transition focus:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                    activeChip
                      ? 'border-accent bg-accent text-white shadow-sm'
                      : 'border-slate-200/80 bg-white text-slate-700 hover:border-slate-300 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:border-zinc-700'
                  }`}
                >
                  <span className="block text-sm font-bold leading-tight">{chip.label}</span>
                  <span
                    className={`block text-xs tabular-nums leading-tight ${
                      activeChip ? 'text-white/80' : 'text-slate-400 dark:text-zinc-500'
                    }`}
                  >
                    <Money value={chipTotals[i]} />
                  </span>
                </motion.button>
              );
            })}
          </div>

          {/* Filtro por cartão (a fatura soma todos quando nenhum é escolhido) */}
          <div className="flex gap-2 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="group" aria-label="Filtrar fatura por cartão">
            <button
              type="button"
              onClick={() => setSelectedCardId(null)}
              aria-pressed={selectedCardId === null}
              className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold transition active:scale-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                selectedCardId === null
                  ? 'border-slate-900 bg-slate-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900'
                  : 'border-slate-200/80 bg-white text-slate-600 hover:border-slate-300 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300'
              }`}
            >
              Todos os cartões
            </button>
            {state.cards.map((card) => (
              <button
                key={card.id}
                type="button"
                onClick={() => setSelectedCardId(card.id)}
                aria-pressed={selectedCardId === card.id}
                className={`flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition active:scale-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                  selectedCardId === card.id
                    ? 'border-slate-900 bg-slate-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900'
                    : 'border-slate-200/80 bg-white text-slate-600 hover:border-slate-300 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300'
                }`}
              >
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: card.color }} aria-hidden />
                {card.name}
              </button>
            ))}
          </div>

          <motion.div
            key={`${year}-${month}-${selectedCardId ?? 'todos'}`}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2 }}
          >
            <Card className="overflow-hidden">
              <div
                role="button"
                tabIndex={0}
                aria-expanded={expanded.invoice}
                aria-label={
                  expanded.invoice
                    ? 'Recolher compras da fatura'
                    : `Ver compras da fatura (${invoiceTxs.length})`
                }
                onClick={toggleInvoice}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    toggleInvoice();
                  }
                }}
                className="cursor-pointer border-b border-slate-100 px-4 py-4 transition hover:bg-slate-50/60 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent dark:border-zinc-800 dark:hover:bg-zinc-800/40"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-400 dark:text-zinc-500">
                      Fatura · {MONTHS_PT[month - 1]} de {year}
                    </p>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setShowInvoiceDetail(true);
                      }}
                      title="Toque para ver quais despesas foram consideradas nesta fatura"
                      aria-label="Ver despesas consideradas nesta fatura"
                      className="mt-1 rounded-lg text-left text-2xl font-extrabold tabular-nums tracking-tight text-slate-900 underline decoration-slate-300 decoration-dotted underline-offset-4 transition hover:text-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:text-white dark:decoration-zinc-600"
                    >
                      <Money value={invoiceTotalMes} />
                    </button>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-zinc-400">
                      {selectedCard ? `Cartão ${selectedCard.name}` : 'Soma de todos os cartões'}
                      {selectedCard ? ` · fecha dia ${selectedCard.closingDay} · vence dia ${selectedCard.dueDay}` : ''}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-2">
                    {selectedCard && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleAnticipate(selectedCard);
                        }}
                        disabled={(anticipateByCard.get(selectedCard.id) ?? []).length === 0}
                        title={
                          (anticipateByCard.get(selectedCard.id) ?? []).length === 0
                            ? 'Nenhuma parcela restante para antecipar neste cartão'
                            : 'Marcar como pagas as parcelas restantes das compras desta fatura'
                        }
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-40 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
                      >
                        <Zap className="h-3.5 w-3.5" /> Antecipar pagamento
                      </button>
                    )}
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-accent">
                      {expanded.invoice ? 'Ocultar compras' : `Ver compras (${invoiceTxs.length})`}
                      <ChevronDown
                        className={`h-4 w-4 transition-transform ${expanded.invoice ? 'rotate-180' : ''}`}
                      />
                    </span>
                  </div>
                </div>
              </div>
              {expanded.invoice && (
                <>
              {invoiceGroups.length === 0 ? (
                <p className="px-4 py-6 text-center text-sm text-slate-500 dark:text-zinc-400">
                  Nenhuma despesa {selectedCard ? `no cartão ${selectedCard.name}` : 'nos cartões'} em {MONTHS_PT[month - 1].toLowerCase()} de {year}.
                </p>
              ) : (
                invoiceGroups.map(([date, txs]) => {
                  const dayTotal = txs.reduce((s, t) => s + t.amount, 0);
                  return (
                    <div key={date}>
                      <div className="flex items-baseline justify-between border-b border-slate-100 bg-slate-50/70 px-4 py-2 dark:border-zinc-800 dark:bg-zinc-800/50">
                        <span className="text-sm font-semibold text-slate-600 dark:text-zinc-300">
                          {formatDateBR(date)}
                        </span>
                        <span className="text-xs font-semibold tabular-nums text-slate-500 dark:text-zinc-400">
                          <Money value={dayTotal} />
                        </span>
                      </div>
                      <ul className="divide-y divide-slate-100 dark:divide-zinc-800">
                        {txs.map((tx) => (
                          <li key={tx.id} className="flex items-center gap-3 px-4 py-2.5">
                            <div className="min-w-0 flex-1">
                              <p className="line-clamp-2 break-words text-sm font-medium text-slate-800 dark:text-zinc-100">
                                {tx.description}
                              </p>
                              <p className="text-xs text-slate-500 dark:text-zinc-400">
                                {state.cards.find((c) => c.id === tx.cardId)?.name ?? 'Cartão'}
                                {tx.recurring?.installmentsTotal &&
                                  ` · Parcela ${tx.recurring.installmentNumber} de ${tx.recurring.installmentsTotal}`}
                              </p>
                            </div>
                            <StatusBadge status={tx.status} />
                            <Money
                              value={tx.amount}
                              className="w-24 text-right text-sm font-semibold tabular-nums text-rose-500 dark:text-rose-400"
                            />
                          </li>
                        ))}
                      </ul>
                    </div>
                  );
                })
                  )}
                </>
              )}
            </Card>
          </motion.div>
        </section>
      )}

      {state.cards.length === 0 ? (
        <Card>
          <EmptyState
            icon={CreditCard}
            title="Nenhum cartão cadastrado ainda"
            description="Cadastre um cartão de crédito para acompanhar o uso do limite e a fatura de cada mês."
            actionLabel="Adicionar primeiro cartão"
            onAction={openNew}
          />
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {state.cards.map((card) => {
            const txs = monthTxs
              .filter((t) => t.cardId === card.id)
              .sort((a, b) => b.date.localeCompare(a.date));
            const spent = txs.filter((t) => t.type === 'despesa' && !t.ignored).reduce((s, t) => s + t.amount, 0);
            const pct = card.limit > 0 ? (spent / card.limit) * 100 : 0;
            const tone = pct >= 90 ? 'red' : pct >= 70 ? 'amber' : 'green';
            const isOpen = expanded.cards.includes(card.id);
            return (
              <motion.div key={card.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
                <Card className="overflow-hidden">
                  <div className="h-1.5 w-full" style={{ backgroundColor: card.color }} aria-hidden />
                  {/* Resumo do cartão — toque para expandir/recolher as compras */}
                  <div
                    role="button"
                    tabIndex={0}
                    aria-expanded={isOpen}
                    aria-label={
                      isOpen
                        ? `Recolher compras do cartão ${card.name}`
                        : `Ver compras do cartão ${card.name} (${txs.length})`
                    }
                    onClick={() => toggleCard(card.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        toggleCard(card.id);
                      }
                    }}
                    className="cursor-pointer space-y-4 p-4 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h2 className="truncate text-base font-bold text-slate-800 dark:text-zinc-100">
                          {card.name}
                        </h2>
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-zinc-400">
                          Fecha dia {card.closingDay} · Vence dia {card.dueDay}
                        </p>
                        <div className="mt-2">
                          <OwnerBadge owner={card.holder} />
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openEdit(card);
                          }}
                          title="Editar cartão"
                          aria-label={`Editar cartão ${card.name}`}
                          className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDelete(card);
                          }}
                          title="Excluir cartão"
                          aria-label={`Excluir cartão ${card.name}`}
                          className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-rose-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:hover:bg-zinc-800"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    <div>
                      <div className="mb-1.5 flex items-baseline justify-between text-sm">
                        <span className="text-slate-500 dark:text-zinc-400">
                          Uso do limite · <Money value={spent} className="font-semibold text-slate-700 dark:text-zinc-200" />
                        </span>
                        <span className="text-slate-500 dark:text-zinc-400">
                          Limite <Money value={card.limit} className="font-semibold text-slate-700 dark:text-zinc-200" />
                        </span>
                      </div>
                      <ProgressBar value={pct} tone={tone} />
                      <p className="mt-1 text-right text-xs text-slate-500 dark:text-zinc-400">
                        {card.limit > 0 ? `${Math.min(100, pct).toFixed(0)}% usado` : 'Sem limite definido'}
                      </p>
                    </div>

                    <div className="flex items-center justify-between gap-3">
                      <h3 className="text-sm font-semibold text-slate-700 dark:text-zinc-200">
                        Fatura do mês · <Money value={spent} />
                      </h3>
                      <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-accent">
                        {isOpen ? 'Ocultar compras' : `Ver compras (${txs.length})`}
                        <ChevronDown
                          className={`h-4 w-4 transition-transform ${isOpen ? 'rotate-180' : ''}`}
                        />
                      </span>
                    </div>
                  </div>

                  {isOpen && (
                    <motion.div
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      transition={{ duration: 0.15 }}
                      className="border-t border-slate-100 px-4 pb-4 pt-3 dark:border-zinc-800"
                    >
                      <div className="mb-2 flex items-center justify-between">
                        <h3 className="text-sm font-semibold text-slate-700 dark:text-zinc-200">
                          Compras do mês
                        </h3>
                        <button
                          type="button"
                          onClick={() => setBuyCard(card)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-accent-soft px-3 py-1.5 text-xs font-semibold text-accent transition hover:bg-accent-soft focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                        >
                          <Plus className="h-3.5 w-3.5" /> Nova compra no cartão
                        </button>
                      </div>
                      {(() => {
                        const targets = anticipateByCard.get(card.id) ?? [];
                        return (
                          <button
                            type="button"
                            onClick={() => handleAnticipate(card)}
                            disabled={targets.length === 0}
                            title={
                              targets.length === 0
                                ? 'Nenhuma parcela restante para antecipar neste cartão'
                                : `Marcar como pagas ${targets.length} ${targets.length === 1 ? 'parcela restante' : 'parcelas restantes'}`
                            }
                            className="mb-2 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 active:scale-[0.99] focus:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-40 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
                          >
                            <Zap className="h-3.5 w-3.5" />
                            {targets.length === 0
                              ? 'Antecipar pagamento — nenhuma parcela restante'
                              : `Antecipar pagamento · ${targets.length} ${targets.length === 1 ? 'parcela' : 'parcelas'}`}
                          </button>
                        );
                      })()}
                      {txs.length === 0 ? (
                        <p className="rounded-lg bg-slate-50 px-3 py-2.5 text-xs text-slate-500 dark:bg-zinc-800/60 dark:text-zinc-400">
                          Nenhuma transação neste cartão neste mês.
                        </p>
                      ) : (
                        <ul className="divide-y divide-slate-100 dark:divide-zinc-800">
                          {txs.map((tx) => (
                            <li key={tx.id} className="flex items-center gap-3 py-2">
                              <div className="min-w-0 flex-1">
                                <p className="line-clamp-2 break-words text-sm font-medium text-slate-800 dark:text-zinc-100">
                                  {tx.description}
                                </p>
                                <p className="text-xs text-slate-500 dark:text-zinc-400">
                                  {formatDateBR(tx.date)}
                                  {tx.recurring?.installmentsTotal &&
                                    ` · Parcela ${tx.recurring.installmentNumber}/${tx.recurring.installmentsTotal}`}
                                </p>
                              </div>
                              <StatusBadge status={tx.status} />
                              <Money
                                value={tx.type === 'receita' ? tx.amount : -tx.amount}
                                className={`w-24 text-right text-sm font-semibold ${
                                  tx.type === 'receita'
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : 'text-rose-500 dark:text-rose-400'
                                }`}
                              />
                            </li>
                          ))}
                        </ul>
                      )}
                    </motion.div>
                  )}
                </Card>
              </motion.div>
            );
          })}
        </div>
      )}

      {/* Modal de cadastro/edição do cartão */}
      <Modal
        open={editing !== null}
        onClose={closeModal}
        title={editing && editing !== 'new' ? 'Editar cartão' : 'Adicionar cartão'}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <label className="block">
            <span className={labelCls}>Nome do cartão</span>
            <input
              type="text"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="Ex.: Nubank, Inter, Itaú…"
              className={inputCls}
              autoFocus
            />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className={labelCls}>Titular</span>
              <select
                value={form.holder}
                onChange={(e) => setForm({ ...form, holder: e.target.value as Owner })}
                className={inputCls}
              >
                <option value="eu">{ownerLabel('eu', state.memberNames)}</option>
                <option value="conjuge">{ownerLabel('conjuge', state.memberNames)}</option>
                <option value="casal">Casal</option>
              </select>
            </label>
            <label className="block">
              <span className={labelCls}>Limite (R$)</span>
              <input
                type="number"
                min="0"
                step="0.01"
                inputMode="decimal"
                value={form.limit}
                onChange={(e) => setForm({ ...form, limit: e.target.value })}
                placeholder="0,00"
                className={inputCls}
              />
            </label>
            <label className="block">
              <span className={labelCls}>Dia de fechamento (1–31)</span>
              <input
                type="number"
                min="1"
                max="31"
                inputMode="numeric"
                value={form.closingDay}
                onChange={(e) => setForm({ ...form, closingDay: e.target.value })}
                className={inputCls}
              />
            </label>
            <label className="block">
              <span className={labelCls}>Dia de vencimento (1–31)</span>
              <input
                type="number"
                min="1"
                max="31"
                inputMode="numeric"
                value={form.dueDay}
                onChange={(e) => setForm({ ...form, dueDay: e.target.value })}
                className={inputCls}
              />
            </label>
          </div>
          <fieldset>
            <legend className={labelCls}>Cor</legend>
            <div className="flex flex-wrap gap-2">
              {CATEGORY_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setForm({ ...form, color: c })}
                  aria-label={`Cor ${c}`}
                  aria-pressed={form.color === c}
                  className={`h-8 w-8 rounded-full transition focus:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 dark:focus-visible:ring-offset-zinc-900 ${
                    form.color === c ? 'ring-2 ring-slate-800 ring-offset-2 dark:ring-zinc-100' : ''
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
          </fieldset>
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={closeModal}
              className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-600 transition hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              Cancelar
            </button>
            <button type="submit" className={btnPrimary}>
              Salvar cartão
            </button>
          </div>
        </form>
      </Modal>

      {/* Nova compra no cartão */}
      <Modal
        open={buyCard !== null}
        onClose={() => setBuyCard(null)}
        title={buyCard ? `Nova compra · ${buyCard.name}` : 'Nova compra no cartão'}
      >
        {buyCard && (
          <TransactionForm
            defaultCardId={buyCard.id}
            defaultDate={toISODate(new Date())}
            onDone={() => setBuyCard(null)}
          />
        )}
      </Modal>

      {/* Despesas consideradas na fatura exibida */}
      <Modal
        open={showInvoiceDetail}
        onClose={() => setShowInvoiceDetail(false)}
        title={`Fatura · ${MONTHS_PT[month - 1]} de ${year}${selectedCard ? ` · ${selectedCard.name}` : ''}`}
      >
        <p className="text-sm text-slate-500 dark:text-zinc-400">
          Estas são as despesas consideradas no valor em aberto
          {selectedCard ? ` do cartão ${selectedCard.name}` : ' de todos os cartões'}.
        </p>
        {invoiceTxs.length === 0 ? (
          <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2.5 text-sm text-slate-500 dark:bg-zinc-800/60 dark:text-zinc-400">
            Nenhuma despesa nesta fatura.
          </p>
        ) : (
          <>
            <ul className="mt-3 divide-y divide-slate-100 dark:divide-zinc-800">
              {invoiceTxs.map((tx) => (
                <li key={tx.id} className="flex items-center gap-3 py-2">
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-2 break-words text-sm font-medium text-slate-800 dark:text-zinc-100">
                      {tx.description}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-zinc-400">
                      {formatDateBR(tx.date)}
                      {tx.recurring?.installmentsTotal &&
                        ` · Parcela ${tx.recurring.installmentNumber}/${tx.recurring.installmentsTotal}`}
                    </p>
                  </div>
                  <StatusBadge status={tx.status} />
                  <Money value={-tx.amount} className="w-24 text-right text-sm font-semibold text-rose-500 dark:text-rose-400" />
                </li>
              ))}
            </ul>
            <div className="mt-3 flex items-baseline justify-between border-t border-slate-100 pt-3 text-sm dark:border-zinc-800">
              <span className="font-semibold text-slate-700 dark:text-zinc-200">
                Total da fatura ({invoiceTxs.length} {invoiceTxs.length === 1 ? 'despesa' : 'despesas'})
              </span>
              <Money value={invoiceTotalMes} className="text-base font-bold text-slate-900 dark:text-white" />
            </div>
          </>
        )}
      </Modal>
    </div>
  );
}
