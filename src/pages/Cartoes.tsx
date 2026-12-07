import { useMemo, useState, type FormEvent } from 'react';
import { motion } from 'framer-motion';
import { CreditCard, Pencil, Plus, Trash2 } from 'lucide-react';
import { useApp } from '../store/AppContext';
import { formatDateBR, toISODate } from '../lib/format';
import { monthTransactions } from '../lib/calc';
import { OWNER_LABELS, CATEGORY_COLORS } from '../data/seed-categories';
import type { Card as CardType, Owner } from '../types';
import { Money } from '../components/ui/Money';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { ProgressBar } from '../components/ui/ProgressBar';
import { OwnerBadge, StatusBadge } from '../components/ui/Badge';
import { Modal } from '../components/ui/Modal';
import { MonthNav } from '../components/layout/MonthNav';
import { TransactionForm } from '../components/transactions/TransactionForm';

const inputCls =
  'w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 shadow-sm outline-none transition focus:border-emerald-500 focus-visible:ring-2 focus-visible:ring-emerald-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100';

const labelCls = 'mb-1 block text-xs font-medium text-slate-500 dark:text-zinc-400';

const btnPrimary =
  'inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500';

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

export function Cartoes() {
  const { state, dispatch, toast } = useApp();
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [editing, setEditing] = useState<CardType | 'new' | null>(null);
  const [form, setForm] = useState<CardFormState>(EMPTY_FORM);
  const [buyCard, setBuyCard] = useState<CardType | null>(null);

  const monthTxs = useMemo(() => monthTransactions(state, year, month), [state, year, month]);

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
    .filter((t) => t.type === 'despesa' && t.cardId)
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
            const spent = txs.filter((t) => t.type === 'despesa').reduce((s, t) => s + t.amount, 0);
            const pct = card.limit > 0 ? (spent / card.limit) * 100 : 0;
            const tone = pct >= 90 ? 'red' : pct >= 70 ? 'amber' : 'green';
            return (
              <motion.div key={card.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
                <Card className="overflow-hidden">
                  <div className="h-1.5 w-full" style={{ backgroundColor: card.color }} aria-hidden />
                  <div className="space-y-4 p-4">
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
                          onClick={() => openEdit(card)}
                          title="Editar cartão"
                          aria-label={`Editar cartão ${card.name}`}
                          className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(card)}
                          title="Excluir cartão"
                          aria-label={`Excluir cartão ${card.name}`}
                          className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-rose-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 dark:hover:bg-zinc-800"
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

                    <div>
                      <div className="mb-2 flex items-center justify-between">
                        <h3 className="text-sm font-semibold text-slate-700 dark:text-zinc-200">
                          Fatura do mês · <Money value={spent} />
                        </h3>
                        <button
                          type="button"
                          onClick={() => setBuyCard(card)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-500/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 dark:text-emerald-300"
                        >
                          <Plus className="h-3.5 w-3.5" /> Nova compra no cartão
                        </button>
                      </div>
                      {txs.length === 0 ? (
                        <p className="rounded-lg bg-slate-50 px-3 py-2.5 text-xs text-slate-500 dark:bg-zinc-800/60 dark:text-zinc-400">
                          Nenhuma transação neste cartão neste mês.
                        </p>
                      ) : (
                        <ul className="divide-y divide-slate-100 dark:divide-zinc-800">
                          {txs.map((tx) => (
                            <li key={tx.id} className="flex items-center gap-3 py-2">
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-sm font-medium text-slate-800 dark:text-zinc-100">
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
                    </div>
                  </div>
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
                <option value="eu">{OWNER_LABELS.eu}</option>
                <option value="conjuge">{OWNER_LABELS.conjuge}</option>
                <option value="casal">{OWNER_LABELS.casal}</option>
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
                  className={`h-8 w-8 rounded-full transition focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-zinc-900 ${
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
              className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-600 transition hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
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
    </div>
  );
}
