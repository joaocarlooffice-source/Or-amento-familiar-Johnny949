import { useMemo, useState, type FormEvent } from 'react';
import { motion } from 'framer-motion';
import { Minus, Pencil, PiggyBank, Plus, Target, Trash2 } from 'lucide-react';
import { useApp } from '../store/AppContext';
import { formatDateBR } from '../lib/format';
import { goalForecast, totalReserva } from '../lib/calc';
import { isGoalDone } from '../lib/tx-list';
import { CATEGORY_COLORS } from '../data/seed-categories';
import type { Goal } from '../types';
import { Money } from '../components/ui/Money';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { ProgressBar } from '../components/ui/ProgressBar';
import { Modal } from '../components/ui/Modal';

const inputCls =
  'w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 shadow-sm outline-none transition focus:border-accent focus-visible:ring-2 focus-visible:ring-accent dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100';

const labelCls = 'mb-1 block text-xs font-medium text-slate-500 dark:text-zinc-400';

const btnPrimary =
  'inline-flex items-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-accent-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-accent';

interface GoalFormState {
  name: string;
  target: string;
  monthlyContribution: string;
  deadline: string;
  color: string;
}

const EMPTY_FORM: GoalFormState = {
  name: '',
  target: '',
  monthlyContribution: '',
  deadline: '',
  color: CATEGORY_COLORS[0] ?? '#10b981',
};

function toForm(goal: Goal): GoalFormState {
  return {
    name: goal.name,
    target: String(goal.target),
    monthlyContribution: goal.monthlyContribution ? String(goal.monthlyContribution) : '',
    deadline: goal.deadline ?? '',
    color: goal.color,
  };
}

export function Metas() {
  const { state, dispatch, toast } = useApp();
  const [editing, setEditing] = useState<Goal | 'new' | null>(null);
  const [form, setForm] = useState<GoalFormState>(EMPTY_FORM);
  const [moveAmounts, setMoveAmounts] = useState<Record<string, string>>({});
  // Aba: realizada = valor guardado atingiu (ou passou) o alvo.
  const [tab, setTab] = useState<'andamento' | 'realizados'>('andamento');

  const reserva = useMemo(() => totalReserva(state), [state]);

  const inProgress = useMemo(() => state.goals.filter((g) => !isGoalDone(g)), [state.goals]);
  const done = useMemo(() => state.goals.filter(isGoalDone), [state.goals]);
  const visibleGoals = tab === 'andamento' ? inProgress : done;

  const openNew = () => {
    setForm(EMPTY_FORM);
    setEditing('new');
  };

  const openEdit = (goal: Goal) => {
    setForm(toForm(goal));
    setEditing(goal);
  };

  const closeModal = () => setEditing(null);

  const handleSave = (e: FormEvent) => {
    e.preventDefault();
    const name = form.name.trim();
    if (!name) {
      toast({ title: 'Informe o nome da caixinha', kind: 'error' });
      return;
    }
    const target = Number(form.target);
    if (!Number.isFinite(target) || target <= 0) {
      toast({ title: 'Informe um valor-alvo maior que zero', kind: 'error' });
      return;
    }
    const monthly = Number(form.monthlyContribution);
    const payload = {
      name,
      target,
      monthlyContribution: Number.isFinite(monthly) && monthly > 0 ? monthly : undefined,
      deadline: form.deadline ? form.deadline : undefined,
      color: form.color,
    };
    if (editing && editing !== 'new') {
      dispatch({ type: 'UPDATE_GOAL', goal: { ...editing, ...payload } });
      toast({ title: 'Meta atualizada', description: name, kind: 'success' });
    } else {
      dispatch({ type: 'ADD_GOAL', goal: { ...payload, current: 0 } });
      toast({ title: 'Caixinha criada', description: name, kind: 'success' });
    }
    closeModal();
  };

  const handleDelete = (goal: Goal) => {
    if (!window.confirm(`Excluir a caixinha "${goal.name}"? O valor guardado nela será perdido.`)) return;
    dispatch({ type: 'DELETE_GOAL', id: goal.id });
    toast({ title: 'Meta excluída', description: goal.name, kind: 'success' });
  };

  const handleMove = (goal: Goal, sign: 1 | -1) => {
    const raw = moveAmounts[goal.id] ?? '';
    const value = Number(raw);
    if (!Number.isFinite(value) || value <= 0) {
      toast({ title: 'Informe um valor maior que zero para o aporte/retirada', kind: 'error' });
      return;
    }
    dispatch({ type: 'GOAL_MOVE', id: goal.id, delta: sign * value });
    toast({
      title: sign > 0 ? 'Aporte registrado' : 'Retirada registrada',
      description: `${goal.name} · ${value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}`,
      kind: 'success',
    });
    setMoveAmounts((prev) => ({ ...prev, [goal.id]: '' }));
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-800 dark:text-zinc-100">Metas</h1>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-zinc-400">
            Caixinhas de economia da família
          </p>
        </div>
        <button type="button" onClick={openNew} className={btnPrimary}>
          <Plus className="h-4 w-4" /> Criar caixinha
        </button>
      </div>

      <Card className="flex items-center gap-4 p-4">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-accent-soft text-accent dark:bg-accent-soft">
          <PiggyBank className="h-6 w-6" />
        </span>
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-zinc-400">
            Total em reserva
          </p>
          <Money value={reserva} className="text-xl font-bold text-slate-800 dark:text-zinc-100" />
        </div>
        <p className="ml-auto hidden text-right text-xs text-slate-500 sm:block dark:text-zinc-400">
          {state.goals.length} {state.goals.length === 1 ? 'caixinha ativa' : 'caixinhas ativas'}
        </p>
      </Card>

      {/* Abas por situação da meta */}
      <div className="flex gap-1 rounded-xl bg-slate-100 p-1 dark:bg-zinc-800" role="tablist" aria-label="Filtrar metas por situação">
        {(
          [
            { key: 'andamento', label: 'Em andamento' },
            { key: 'realizados', label: 'Realizados' },
          ] as const
        ).map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => setTab(t.key)}
            className={`flex-1 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
              tab === t.key
                ? 'bg-white text-slate-800 shadow-sm dark:bg-zinc-900 dark:text-zinc-100'
                : 'text-slate-500 hover:text-slate-700 dark:text-zinc-400 dark:hover:text-zinc-200'
            }`}
          >
            {t.label}{' '}
            <span className="tabular-nums opacity-70">
              ({t.key === 'andamento' ? inProgress.length : done.length})
            </span>
          </button>
        ))}
      </div>

      {state.goals.length === 0 ? (
        <Card>
          <EmptyState
            icon={Target}
            title="Nenhuma meta criada ainda"
            description="Crie caixinhas para guardar dinheiro para um objetivo: viagem, reserva de emergência, um novo eletrodoméstico…"
            actionLabel="Criar primeira caixinha"
            onAction={openNew}
          />
        </Card>
      ) : visibleGoals.length === 0 ? (
        <Card>
          <EmptyState
            icon={Target}
            title={tab === 'andamento' ? 'Nenhuma meta em andamento' : 'Nenhuma meta realizada ainda'}
            description={
              tab === 'andamento'
                ? 'Todas as suas caixinhas atingiram o objetivo. Crie uma nova para continuar guardando.'
                : 'Quando uma caixinha atingir o valor-alvo, ela aparece aqui.'
            }
            actionLabel={tab === 'andamento' ? 'Criar caixinha' : undefined}
            onAction={tab === 'andamento' ? openNew : undefined}
          />
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {visibleGoals.map((goal) => {
            const pct = goal.target > 0 ? (goal.current / goal.target) * 100 : 0;
            const forecast = goalForecast(goal);
            const forecastText = forecast.done
              ? 'Meta atingida!'
              : forecast.monthsLeft === null
                ? 'Defina um aporte mensal para ver a previsão'
                : `Conclusão em ~${forecast.monthsLeft} ${forecast.monthsLeft === 1 ? 'mês' : 'meses'}`;
            return (
              <motion.div key={goal.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
                <Card className="overflow-hidden">
                  <div className="h-1.5 w-full" style={{ backgroundColor: goal.color }} aria-hidden />
                  <div className="space-y-4 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h2 className="truncate text-base font-bold text-slate-800 dark:text-zinc-100">
                          {goal.name}
                        </h2>
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-zinc-400">
                          {forecastText}
                          {goal.deadline ? ` · Prazo até ${formatDateBR(goal.deadline)}` : ''}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEdit(goal)}
                          title="Editar meta"
                          aria-label={`Editar meta ${goal.name}`}
                          className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(goal)}
                          title="Excluir meta"
                          aria-label={`Excluir meta ${goal.name}`}
                          className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-rose-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:hover:bg-zinc-800"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    <div>
                      <div className="mb-1.5 flex items-baseline justify-between text-sm">
                        <span className="text-slate-500 dark:text-zinc-400">
                          <Money value={goal.current} className="font-bold text-slate-800 dark:text-zinc-100" />
                          {' '}guardado
                        </span>
                        <span className="text-slate-500 dark:text-zinc-400">
                          de <Money value={goal.target} className="font-semibold text-slate-700 dark:text-zinc-200" />
                        </span>
                      </div>
                      <ProgressBar value={pct} tone={forecast.done ? 'green' : pct >= 75 ? 'green' : pct >= 40 ? 'amber' : 'red'} />
                      <p className="mt-1 text-right text-xs text-slate-500 dark:text-zinc-400">
                        {Math.min(100, pct).toFixed(0)}% da meta
                        {goal.monthlyContribution ? ` · Aporte mensal planejado: ` : ''}
                        {goal.monthlyContribution && <Money value={goal.monthlyContribution} />}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 rounded-xl bg-slate-50 p-2 dark:bg-zinc-800/60">
                      <label htmlFor={`move-${goal.id}`} className="sr-only">
                        Valor do aporte ou retirada para {goal.name}
                      </label>
                      <input
                        id={`move-${goal.id}`}
                        type="number"
                        min="0"
                        step="0.01"
                        inputMode="decimal"
                        value={moveAmounts[goal.id] ?? ''}
                        onChange={(e) => setMoveAmounts((prev) => ({ ...prev, [goal.id]: e.target.value }))}
                        placeholder="Valor (R$)"
                        className={`${inputCls} min-w-0 flex-1`}
                      />
                      <button
                        type="button"
                        onClick={() => handleMove(goal, 1)}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-accent px-3 py-2 text-xs font-semibold text-white transition hover:bg-accent-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                      >
                        <Plus className="h-3.5 w-3.5" /> Aportar
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMove(goal, -1)}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-rose-500 px-3 py-2 text-xs font-semibold text-white transition hover:bg-rose-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                      >
                        <Minus className="h-3.5 w-3.5" /> Retirar
                      </button>
                    </div>
                  </div>
                </Card>
              </motion.div>
            );
          })}
        </div>
      )}

      <Modal
        open={editing !== null}
        onClose={closeModal}
        title={editing && editing !== 'new' ? 'Editar meta' : 'Criar caixinha'}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <label className="block">
            <span className={labelCls}>Nome da caixinha</span>
            <input
              type="text"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="Ex.: Viagem, Reserva de emergência…"
              className={inputCls}
              autoFocus
            />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className={labelCls}>Valor-alvo (R$)</span>
              <input
                type="number"
                min="0"
                step="0.01"
                inputMode="decimal"
                value={form.target}
                onChange={(e) => setForm({ ...form, target: e.target.value })}
                placeholder="0,00"
                className={inputCls}
              />
            </label>
            <label className="block">
              <span className={labelCls}>Aporte mensal planejado (R$)</span>
              <input
                type="number"
                min="0"
                step="0.01"
                inputMode="decimal"
                value={form.monthlyContribution}
                onChange={(e) => setForm({ ...form, monthlyContribution: e.target.value })}
                placeholder="Opcional"
                className={inputCls}
              />
            </label>
          </div>
          <label className="block">
            <span className={labelCls}>Prazo (opcional)</span>
            <input
              type="date"
              value={form.deadline}
              onChange={(e) => setForm({ ...form, deadline: e.target.value })}
              className={inputCls}
            />
          </label>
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
              Salvar meta
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
