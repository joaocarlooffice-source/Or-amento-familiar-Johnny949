import { useMemo, useState, type FormEvent } from 'react';
import { useApp, type NewTransactionInput } from '../../store/AppContext';
import { toISODate } from '../../lib/format';
import type { Owner, Transaction, TxStatus, TxType } from '../../types';

const OWNER_OPTIONS: { value: Owner; label: string }[] = [
  { value: 'eu', label: 'Meu' },
  { value: 'conjuge', label: 'Cônjuge' },
  { value: 'casal', label: 'Casal' },
];

const STATUS_OPTIONS: { value: TxStatus; label: string }[] = [
  { value: 'pago', label: 'Pago' },
  { value: 'pendente', label: 'Pendente' },
  { value: 'atrasado', label: 'Atrasado' },
];

/** Aceita "1.234,56", "1234,56" ou "1234.56" (com ou sem "R$"). */
function parseAmount(raw: string): number {
  const s = raw.trim().replace(/[R$\s]/g, '');
  if (!s) return NaN;
  const normalized = s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s;
  const n = Number(normalized);
  return Number.isFinite(n) ? n : NaN;
}

const inputCls =
  'w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 dark:border-slate-700 dark:bg-slate-900 dark:text-white';

const labelCls = 'mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400';

export function TransactionForm({
  initial,
  defaultDate,
  defaultCardId,
  onDone,
}: {
  initial?: Transaction | null;
  defaultDate?: string;
  defaultCardId?: string;
  onDone: () => void;
}) {
  const { state, dispatch, toast } = useApp();
  const isEditing = !!initial;

  const [type, setType] = useState<TxType>(initial?.type ?? 'despesa');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [amountStr, setAmountStr] = useState(
    initial ? initial.amount.toFixed(2).replace('.', ',') : '',
  );
  const [categoryId, setCategoryId] = useState(initial?.categoryId ?? '');
  const [owner, setOwner] = useState<Owner>(initial?.owner ?? 'eu');
  const [date, setDate] = useState(initial?.date ?? defaultDate ?? toISODate(new Date()));
  const [status, setStatus] = useState<TxStatus>(initial?.status ?? 'pago');
  const [cardId, setCardId] = useState(initial?.cardId ?? defaultCardId ?? '');
  const [installments, setInstallments] = useState(1);
  const [repeatMonths, setRepeatMonths] = useState(1);
  const [notes, setNotes] = useState(initial?.notes ?? '');

  /** Categorias filtradas pelo tipo: receita → só receitas; despesa → fixa/cartão/eventual. */
  const visibleCategories = useMemo(
    () =>
      type === 'receita'
        ? state.categories.filter((c) => c.kind === 'receita')
        : state.categories.filter((c) => c.kind !== 'receita'),
    [state.categories, type],
  );

  const effectiveCategoryId = visibleCategories.some((c) => c.id === categoryId)
    ? categoryId
    : visibleCategories[0]?.id ?? '';

  const changeType = (next: TxType) => {
    setType(next);
    const nextList =
      next === 'receita'
        ? state.categories.filter((c) => c.kind === 'receita')
        : state.categories.filter((c) => c.kind !== 'receita');
    if (!nextList.some((c) => c.id === categoryId)) {
      setCategoryId(nextList[0]?.id ?? '');
    }
    if (next === 'receita') setInstallments(1);
  };

  const amount = parseAmount(amountStr);
  const showRepeat = !isEditing && installments === 1;
  const parcelValue = amount > 0 && installments > 1 ? amount / installments : 0;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!description.trim() || !(amount > 0)) {
      toast({
        title: 'Dados incompletos',
        description: 'Informe a descrição e um valor maior que zero.',
        kind: 'error',
      });
      return;
    }
    if (!effectiveCategoryId) {
      toast({
        title: 'Categoria obrigatória',
        description: 'Selecione uma categoria para o lançamento.',
        kind: 'error',
      });
      return;
    }

    const cleanCardId = type === 'despesa' && cardId ? cardId : undefined;
    const cleanNotes = notes.trim() || undefined;

    if (initial) {
      dispatch({
        type: 'UPDATE_TX',
        tx: {
          ...initial,
          description: description.trim(),
          amount,
          type,
          categoryId: effectiveCategoryId,
          owner,
          date,
          status,
          cardId: cleanCardId,
          notes: cleanNotes,
        },
      });
      toast({ title: 'Lançamento atualizado', description: description.trim(), kind: 'success' });
    } else {
      const input: NewTransactionInput = {
        description: description.trim(),
        amount,
        type,
        categoryId: effectiveCategoryId,
        owner,
        date,
        status,
        cardId: cleanCardId,
        notes: cleanNotes,
        installments: type === 'despesa' && installments > 1 ? installments : undefined,
        repeatMonths: installments === 1 && repeatMonths > 1 ? repeatMonths : undefined,
      };
      dispatch({ type: 'ADD_TX', tx: input });
      const extra =
        installments > 1
          ? ` em ${installments}x`
          : repeatMonths > 1
            ? ` repetido por ${repeatMonths} meses`
            : '';
      toast({
        title: 'Lançamento registrado',
        description: `${description.trim()}${extra}`,
        kind: 'success',
      });
    }
    onDone();
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {/* Tipo */}
      <div>
        <span className={labelCls}>Tipo</span>
        <div className="grid grid-cols-2 gap-2" role="group" aria-label="Tipo de lançamento">
          <button
            type="button"
            onClick={() => changeType('receita')}
            aria-pressed={type === 'receita'}
            className={`rounded-lg border px-3 py-2 text-sm font-semibold transition ${
              type === 'receita'
                ? 'border-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                : 'border-slate-200 text-slate-500 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800'
            }`}
          >
            Receita
          </button>
          <button
            type="button"
            onClick={() => changeType('despesa')}
            aria-pressed={type === 'despesa'}
            className={`rounded-lg border px-3 py-2 text-sm font-semibold transition ${
              type === 'despesa'
                ? 'border-rose-500 bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300'
                : 'border-slate-200 text-slate-500 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800'
            }`}
          >
            Despesa
          </button>
        </div>
      </div>

      {/* Descrição + Valor */}
      <div className="grid gap-4 sm:grid-cols-5">
        <div className="sm:col-span-3">
          <label htmlFor="tx-desc" className={labelCls}>
            Descrição
          </label>
          <input
            id="tx-desc"
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Ex.: Supermercado, Salário, Aluguel"
            autoFocus
            className={inputCls}
          />
        </div>
        <div className="sm:col-span-2">
          <label htmlFor="tx-amount" className={labelCls}>
            Valor (R$)
          </label>
          <input
            id="tx-amount"
            type="text"
            inputMode="decimal"
            value={amountStr}
            onChange={(e) => setAmountStr(e.target.value)}
            placeholder="0,00"
            className={inputCls}
          />
        </div>
      </div>

      {/* Categoria + Titular */}
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="tx-category" className={labelCls}>
            Categoria
          </label>
          <select
            id="tx-category"
            value={effectiveCategoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            className={inputCls}
          >
            {visibleCategories.length === 0 && <option value="">Nenhuma categoria</option>}
            {visibleCategories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="tx-owner" className={labelCls}>
            Titular
          </label>
          <select
            id="tx-owner"
            value={owner}
            onChange={(e) => setOwner(e.target.value as Owner)}
            className={inputCls}
          >
            {OWNER_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Data + Status */}
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="tx-date" className={labelCls}>
            Data
          </label>
          <input
            id="tx-date"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className={inputCls}
          />
        </div>
        <div>
          <label htmlFor="tx-status" className={labelCls}>
            Status
          </label>
          <select
            id="tx-status"
            value={status}
            onChange={(e) => setStatus(e.target.value as TxStatus)}
            className={inputCls}
          >
            {STATUS_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Cartão (só despesa) */}
      {type === 'despesa' && (
        <div>
          <label htmlFor="tx-card" className={labelCls}>
            Cartão <span className="normal-case text-slate-400">(opcional)</span>
          </label>
          <select
            id="tx-card"
            value={cardId}
            onChange={(e) => setCardId(e.target.value)}
            className={inputCls}
          >
            <option value="">Sem cartão (débito / dinheiro / Pix)</option>
            {state.cards.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          {state.cards.length === 0 && (
            <p className="mt-1 text-xs text-slate-400">
              Nenhum cartão cadastrado — cadastre um na página de Cartões para parcelar no crédito.
            </p>
          )}
        </div>
      )}

      {/* Parcelas e repetição (só na criação) */}
      {!isEditing && type === 'despesa' && (
        <div>
          <label htmlFor="tx-installments" className={labelCls}>
            Parcelas
          </label>
          <input
            id="tx-installments"
            type="number"
            min={1}
            max={48}
            value={installments}
            onChange={(e) => setInstallments(Math.max(1, Math.min(48, Number(e.target.value) || 1)))}
            className={inputCls}
          />
          {installments > 1 && amount > 0 && (
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Serão geradas {installments} parcelas mensais de{' '}
              {parcelValue.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}.
            </p>
          )}
        </div>
      )}

      {showRepeat && (
        <div>
          <label htmlFor="tx-repeat" className={labelCls}>
            Repetir por quantos meses? <span className="normal-case text-slate-400">(recorrência mensal)</span>
          </label>
          <input
            id="tx-repeat"
            type="number"
            min={1}
            max={24}
            value={repeatMonths}
            onChange={(e) => setRepeatMonths(Math.max(1, Math.min(24, Number(e.target.value) || 1)))}
            className={inputCls}
          />
          {repeatMonths > 1 && (
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              O lançamento se repetirá por {repeatMonths} meses, a partir desta data.
            </p>
          )}
        </div>
      )}

      {/* Observações */}
      <div>
        <label htmlFor="tx-notes" className={labelCls}>
          Observações <span className="normal-case text-slate-400">(opcional)</span>
        </label>
        <textarea
          id="tx-notes"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={2}
          placeholder="Detalhes do lançamento…"
          className={`${inputCls} resize-none`}
        />
      </div>

      {/* Ações */}
      <div className="flex justify-end gap-2 pt-1">
        <button
          type="button"
          onClick={onDone}
          className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          Cancelar
        </button>
        <button
          type="submit"
          className="rounded-lg bg-emerald-600 px-5 py-2 text-sm font-semibold text-white transition hover:bg-emerald-700"
        >
          {isEditing ? 'Salvar alterações' : 'Salvar lançamento'}
        </button>
      </div>
    </form>
  );
}
