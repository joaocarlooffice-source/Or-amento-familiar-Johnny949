// ── Fechar o mês ────────────────────────────────────────────────────────
// Tela de fechamento do mês selecionado: resumo (os mesmos números do
// Resumo), revisão dos pendentes (marcar como recebido/pago), botão de
// fechar com confirmação e, se sobrar saldo, envio para uma caixinha.
// Fechar grava o mês em `state.closedMonths` (sincroniza entre os
// aparelhos); reabrir só remove o registro — os lançamentos não mudam.

import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowDownRight,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Lock,
  LockOpen,
  PiggyBank,
  Target,
} from 'lucide-react';
import { useApp } from '../store/AppContext';
import { accumulatedBalance, monthTransactions, summarizeMonthSplit } from '../lib/calc';
import { closedMonthOf, monthLabel } from '../lib/closed-months';
import { formatBRL, formatDateBR } from '../lib/format';
import { categoryIcon } from '../lib/icons';
import { ownerLabel } from '../lib/owner';
import { MONTHS_PT } from '../types';
import { Money } from '../components/ui/Money';
import { Card } from '../components/ui/Card';
import { Modal } from '../components/ui/Modal';
import { EmptyState } from '../components/ui/EmptyState';
import { MonthNav } from '../components/layout/MonthNav';
import { AppSelect } from '../components/ui/Select';

const STATUS_LABEL: Record<string, string> = {
  pendente: 'Pendente',
  atrasado: 'Atrasado',
};

const STATUS_STYLE: Record<string, string> = {
  pendente: 'bg-amber-100 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300',
  atrasado: 'bg-rose-100 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300',
};

/** "10/12/2026 às 22:40" a partir do ISO gravado no fechamento. */
function formatClosedAt(iso: string): string {
  try {
    return new Date(iso).toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return formatDateBR(iso.slice(0, 10));
  }
}

export function Fechamento() {
  const { state, dispatch, toast, closingMonth, setClosingMonth, setPage } = useApp();
  const now = new Date();
  // Mês inicial: o selecionado no Dashboard (consumo único — depois
  // volta ao mês atual quando a tela abre pelo menu).
  const [year, setYear] = useState(() => closingMonth?.year ?? now.getFullYear());
  const [month, setMonth] = useState(() => closingMonth?.month ?? now.getMonth() + 1);
  // Itens da revisão marcados como recebido/pago (só aplicados ao fechar).
  const [checked, setChecked] = useState<Set<string>>(() => new Set());
  const [confirmCloseOpen, setConfirmCloseOpen] = useState(false);
  const [confirmReopenOpen, setConfirmReopenOpen] = useState(false);
  const [confirmLeftoverOpen, setConfirmLeftoverOpen] = useState(false);
  const [leftoverGoalId, setLeftoverGoalId] = useState('');

  // Consome o mês vindo do Dashboard uma só vez, na montagem — depois
  // a tela abre pelo menu volta ao mês atual.
  useEffect(() => {
    setClosingMonth(null);
  }, [setClosingMonth]);

  const closed = closedMonthOf(state, year, month);

  // Resumo do mês — os mesmos números do Resumo (totais com realizado e
  // previsto separados). A previsão de fechamento é o saldo acumulado até
  // o mês anterior + o saldo deste mês.
  const split = useMemo(() => summarizeMonthSplit(state, year, month), [state, year, month]);
  const fechamentoPrevisto = useMemo(() => {
    const prevYear = month === 1 ? year - 1 : year;
    const prevMonth = month === 1 ? 12 : month - 1;
    return accumulatedBalance(state, prevYear, prevMonth) + split.saldoMes;
  }, [state, year, month, split.saldoMes]);

  // Pendentes do mês: receitas a receber e despesas a pagar (pendente ou
  // atrasado; transferências e ignorados ficam fora).
  const pendentes = useMemo(() => {
    const all = monthTransactions(state, year, month);
    return all
      .filter((t) => t.type !== 'transferencia' && !t.ignored && t.status !== 'pago')
      .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));
  }, [state, year, month]);

  // Valores marcados na revisão, para o resumo final.
  const checkedReceitas = useMemo(
    () =>
      pendentes
        .filter((t) => t.type === 'receita' && checked.has(t.id))
        .reduce((s, t) => s + t.amount, 0),
    [pendentes, checked],
  );
  const checkedDespesas = useMemo(
    () =>
      pendentes
        .filter((t) => t.type === 'despesa' && checked.has(t.id))
        .reduce((s, t) => s + t.amount, 0),
    [pendentes, checked],
  );
  // Resumo final (o que o fechamento vai gravar): os marcados saem do
  // previsto e entram no realizado. Sem nada marcado, é o resumo atual.
  const finalReceitasRecebidas = split.receitasRealizado + checkedReceitas;
  const finalReceitasAReceber = split.receitasPrevisto - checkedReceitas;
  const finalDespesasPagas = split.despesasRealizado + checkedDespesas;
  const finalDespesasAPagar = split.despesasPrevisto - checkedDespesas;

  const changeMonth = (y: number, m: number) => {
    setYear(y);
    setMonth(m);
    setChecked(new Set());
  };

  const toggleCheck = (id: string) =>
    setChecked((cur) => {
      const next = new Set(cur);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const markAll = () => setChecked(new Set(pendentes.map((t) => t.id)));
  const unmarkAll = () => setChecked(new Set());

  /** Fecha o mês: aplica os status marcados e grava o registro. */
  const handleClose = () => {
    const marked = pendentes.filter((t) => checked.has(t.id));
    for (const tx of marked) {
      dispatch({ type: 'UPDATE_TX', tx: { ...tx, status: 'pago' } });
    }
    dispatch({
      type: 'CLOSE_MONTH',
      record: {
        year,
        month,
        closedAt: new Date().toISOString(),
        receitas: split.receitas,
        receitasRecebidas: finalReceitasRecebidas,
        receitasAReceber: finalReceitasAReceber,
        despesas: split.despesas,
        despesasPagas: finalDespesasPagas,
        despesasAPagar: finalDespesasAPagar,
        saldoMes: split.saldoMes,
        previsaoFechamento: fechamentoPrevisto,
      },
    });
    setChecked(new Set());
    setConfirmCloseOpen(false);
    toast({
      title: `Mês de ${monthLabel(year, month)} fechado`,
      description:
        marked.length > 0
          ? `${marked.length} ${marked.length === 1 ? 'item marcado' : 'itens marcados'} como pago.`
          : 'Nada pendente — mês registrado como fechado.',
      kind: 'success',
    });
  };

  const handleReopen = () => {
    dispatch({ type: 'REOPEN_MONTH', year, month });
    setConfirmReopenOpen(false);
    toast({ title: `Mês de ${monthLabel(year, month)} reaberto`, kind: 'success' });
  };

  const handleLeftover = () => {
    if (!closed || !leftoverGoalId) return;
    const goal = state.goals.find((g) => g.id === leftoverGoalId);
    if (!goal) return;
    dispatch({
      type: 'SEND_MONTH_LEFTOVER',
      year,
      month,
      goalId: goal.id,
      goalName: goal.name,
      amount: closed.saldoMes,
    });
    setConfirmLeftoverOpen(false);
    toast({
      title: 'Sobra enviada para a caixinha',
      description: `${formatBRL(closed.saldoMes)} para ${goal.name}.`,
      kind: 'success',
    });
  };

  const leftoverGoal = state.goals.find((g) => g.id === leftoverGoalId) ?? state.goals[0];

  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-5">
      {/* ── Cabeçalho ─────────────────────────────────────────── */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Fechar o mês</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Revise os pendentes, feche o mês e, se sobrar, envie para uma caixinha.
          </p>
        </div>
        <MonthNav year={year} month={month} onChange={changeMonth} />
      </div>

      {closed ? (
        <>
          {/* ── Mês fechado ─────────────────────────────────── */}
          <Card className="border-emerald-200/80 p-4 sm:p-5 dark:border-emerald-500/30">
            <div className="flex flex-wrap items-center gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-400">
                <Lock className="h-5 w-5" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 text-base font-bold text-slate-900 dark:text-white">
                  Mês fechado
                  <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
                    Fechado
                  </span>
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Fechado em {formatClosedAt(closed.closedAt)}.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setConfirmReopenOpen(true)}
                className="flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent active:scale-[0.98] dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
              >
                <LockOpen className="h-4 w-4" /> Reabrir o mês
              </button>
            </div>

            {/* Resumo registrado no fechamento */}
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <SummaryCell
                label="Receitas"
                main={<Money value={closed.receitas} />}
                sub={`${formatBRL(closed.receitasRecebidas)} recebidas · ${formatBRL(closed.receitasAReceber)} a receber`}
                tone="receita"
              />
              <SummaryCell
                label="Despesas"
                main={<Money value={closed.despesas} />}
                sub={`${formatBRL(closed.despesasPagas)} pagas · ${formatBRL(closed.despesasAPagar)} a pagar`}
                tone="despesa"
              />
              <SummaryCell
                label="Saldo do mês"
                main={<Money value={closed.saldoMes} />}
                sub={closed.saldoMes >= 0 ? 'Sobrou no mês' : 'Gastou mais do que entrou'}
                tone={closed.saldoMes >= 0 ? 'receita' : 'despesa'}
              />
              <SummaryCell
                label="Previsão de fechamento"
                main={<Money value={closed.previsaoFechamento} />}
                sub="Saldo acumulado ao fechar o mês"
                tone="neutro"
              />
            </div>
            <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
              Resumo registrado no fechamento — os lançamentos podem mudar depois, mas este resumo
              fica como estava ao fechar.
            </p>
          </Card>

          {/* ── O que sobrou ────────────────────────────────── */}
          {closed.leftover ? (
            <Card className="p-4 sm:p-5">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-accent-soft text-accent">
                  <PiggyBank className="h-5 w-5" />
                </span>
                <p className="text-sm text-slate-700 dark:text-zinc-200">
                  <strong>
                    <Money value={closed.leftover.amount} />
                  </strong>{' '}
                  enviados para a meta <strong>{closed.leftover.goalName}</strong> em{' '}
                  {formatClosedAt(closed.leftover.sentAt)}.
                </p>
              </div>
            </Card>
          ) : closed.saldoMes > 0 ? (
            <Card className="space-y-3 p-4 sm:p-5">
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-accent-soft text-accent">
                  <PiggyBank className="h-5 w-5" />
                </span>
                <div>
                  <h2 className="font-semibold text-slate-900 dark:text-white">O que sobrou</h2>
                  <p className="text-sm text-slate-500 dark:text-slate-400">
                    Sobraram <strong className="text-emerald-600 dark:text-emerald-400"><Money value={closed.saldoMes} /></strong> neste
                    mês. Envie para uma caixinha — o valor vai para o progresso da meta, sem criar
                    despesa nova.
                  </p>
                </div>
              </div>
              {state.goals.length === 0 ? (
                <EmptyState
                  icon={Target}
                  title="Nenhuma meta cadastrada"
                  description="Crie uma meta (caixinha) para enviar o que sobrou do mês."
                  actionLabel="Criar meta"
                  onAction={() => setPage('metas')}
                />
              ) : (
                <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                  <div className="min-w-0 flex-1">
                    <label htmlFor="fechamento-meta" className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-zinc-400">
                      Para qual caixinha
                    </label>
                    <AppSelect
                      id="fechamento-meta"
                      label="Para qual caixinha"
                      value={leftoverGoal?.id ?? ''}
                      onChange={setLeftoverGoalId}
                      options={state.goals.map((g) => ({
                        value: g.id,
                        label: g.name,
                        icon: <Target />,
                      }))}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setConfirmLeftoverOpen(true)}
                    disabled={!leftoverGoal}
                    className="shrink-0 rounded-xl bg-accent px-5 py-3 text-sm font-semibold text-white transition hover:bg-accent-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-accent active:scale-[0.98] disabled:opacity-40"
                  >
                    Enviar o que sobrou
                  </button>
                </div>
              )}
            </Card>
          ) : null}
        </>
      ) : (
        <>
          {/* ── Resumo do mês ───────────────────────────────── */}
          <Card className="p-4 sm:p-5">
            <h2 className="font-semibold text-slate-900 dark:text-white">
              Resumo de {MONTHS_PT[month - 1].toLowerCase()}/{year}
            </h2>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <SummaryCell
                label="Receitas"
                main={<Money value={split.receitas} />}
                sub={`${formatBRL(finalReceitasRecebidas)} recebidas · ${formatBRL(finalReceitasAReceber)} a receber`}
                tone="receita"
              />
              <SummaryCell
                label="Despesas"
                main={<Money value={split.despesas} />}
                sub={`${formatBRL(finalDespesasPagas)} pagas · ${formatBRL(finalDespesasAPagar)} a pagar`}
                tone="despesa"
              />
              <SummaryCell
                label="Saldo do mês"
                main={<Money value={split.saldoMes} />}
                sub={split.saldoMes >= 0 ? 'Sobrou no mês' : 'Gastou mais do que entrou'}
                tone={split.saldoMes >= 0 ? 'receita' : 'despesa'}
              />
              <SummaryCell
                label="Previsão de fechamento"
                main={<Money value={fechamentoPrevisto} />}
                sub="Saldo acumulado se tudo se confirmar"
                tone="neutro"
              />
            </div>
            {checked.size > 0 && (
              <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
                Valores já com os {checked.size} {checked.size === 1 ? 'item marcado' : 'itens marcados'} na
                revisão — é o resumo que vai ficar registrado ao fechar.
              </p>
            )}
          </Card>

          {/* ── Revisão dos pendentes ───────────────────────── */}
          <Card className="p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-semibold text-slate-900 dark:text-white">Revisão dos pendentes</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {pendentes.length === 0
                    ? 'Nada pendente neste mês.'
                    : `${checked.size} de ${pendentes.length} marcados como recebido/pago.`}
                </p>
              </div>
              {pendentes.length > 0 && (
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={markAll}
                    className="rounded-full border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
                  >
                    Marcar todas
                  </button>
                  <button
                    type="button"
                    onClick={unmarkAll}
                    className="rounded-full border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
                  >
                    Desmarcar todas
                  </button>
                </div>
              )}
            </div>

            {pendentes.length === 0 ? (
              <div className="py-4">
                <EmptyState
                  icon={CheckCircle2}
                  title="Nada pendente neste mês"
                  description="Tudo já foi recebido ou pago — pode fechar o mês."
                />
              </div>
            ) : (
              <ul className="mt-4 divide-y divide-slate-100 dark:divide-zinc-800">
                {pendentes.map((tx) => {
                  const cat = state.categories.find((c) => c.id === tx.categoryId);
                  const Icon = categoryIcon(cat?.icon ?? 'Tag');
                  const isReceita = tx.type === 'receita';
                  const isChecked = checked.has(tx.id);
                  return (
                    <li key={tx.id}>
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={isChecked}
                        aria-label={`Marcar ${tx.description} como ${isReceita ? 'recebido' : 'pago'}`}
                        onClick={() => toggleCheck(tx.id)}
                        className="flex w-full items-center gap-3 py-3 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded-xl"
                      >
                        <span
                          aria-hidden
                          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md border-2 transition ${
                            isChecked
                              ? 'border-accent bg-accent text-white'
                              : 'border-slate-300 bg-white dark:border-zinc-600 dark:bg-zinc-900'
                          }`}
                        >
                          {isChecked && <Check className="h-4 w-4" strokeWidth={3} />}
                        </span>
                        <span
                          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full"
                          style={{ backgroundColor: `${cat?.color ?? '#94a3b8'}22`, color: cat?.color ?? '#94a3b8' }}
                        >
                          <Icon className="h-5 w-5" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="line-clamp-2 block break-words text-sm font-medium text-slate-900 dark:text-white">
                            {tx.description}
                          </span>
                          <span className="block text-xs text-slate-500 dark:text-slate-400">
                            {cat?.name ?? 'Sem categoria'} · {formatDateBR(tx.date)} ·{' '}
                            {ownerLabel(tx.owner, state.memberNames)}
                          </span>
                        </span>
                        <span
                          className={`hidden shrink-0 rounded-full px-2 py-0.5 text-xs font-medium sm:inline-block ${STATUS_STYLE[tx.status]}`}
                        >
                          {STATUS_LABEL[tx.status]}
                        </span>
                        <span
                          className={`flex shrink-0 items-center text-sm font-bold tabular-nums ${
                            isReceita ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {isReceita ? (
                            <ArrowUpRight className="mr-0.5 h-4 w-4" />
                          ) : (
                            <ArrowDownRight className="mr-0.5 h-4 w-4" />
                          )}
                          <Money value={tx.amount} />
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>

          {/* ── Fechar ──────────────────────────────────────── */}
          <button
            type="button"
            onClick={() => setConfirmCloseOpen(true)}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-accent px-5 py-3.5 text-base font-semibold text-white shadow-sm transition hover:bg-accent-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-accent active:scale-[0.99]"
          >
            <Lock className="h-5 w-5" /> Fechar o mês
          </button>
          <p className="text-center text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            Fechar não apaga nem altera nada além dos status que você marcou na revisão. Dá para
            reabrir depois, se precisar corrigir algo.
          </p>
        </>
      )}

      {/* ── Confirmar fechamento ──────────────────────────── */}
      <Modal open={confirmCloseOpen} onClose={() => setConfirmCloseOpen(false)} title={`Fechar ${monthLabel(year, month)}?`}>
        <div className="space-y-4">
          <p className="text-sm leading-relaxed text-slate-600 dark:text-zinc-300">
            {checked.size > 0
              ? `${checked.size} ${checked.size === 1 ? 'item será marcado' : 'itens serão marcados'} como pago/recebido e o mês ficará registrado como fechado.`
              : 'O mês ficará registrado como fechado.'}{' '}
            Dá para reabrir depois, se precisar corrigir algo.
          </p>
          <div className="rounded-xl bg-slate-50 px-3 py-2.5 text-sm text-slate-700 dark:bg-zinc-800/70 dark:text-zinc-200">
            <p>
              Receitas: <strong><Money value={split.receitas} /></strong> · Despesas:{' '}
              <strong><Money value={split.despesas} /></strong> · Saldo:{' '}
              <strong><Money value={split.saldoMes} /></strong>
            </p>
          </div>
          <div className="space-y-2">
            <button
              type="button"
              onClick={handleClose}
              className="w-full rounded-xl bg-accent px-4 py-3 text-sm font-semibold text-white transition hover:bg-accent-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-accent active:scale-[0.98]"
            >
              Fechar o mês
            </button>
            <button
              type="button"
              onClick={() => setConfirmCloseOpen(false)}
              className="w-full rounded-xl px-4 py-2.5 text-sm font-semibold text-slate-500 transition hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:text-slate-400 dark:hover:bg-zinc-800"
            >
              Cancelar
            </button>
          </div>
        </div>
      </Modal>

      {/* ── Confirmar reabertura ──────────────────────────── */}
      <Modal open={confirmReopenOpen} onClose={() => setConfirmReopenOpen(false)} title={`Reabrir ${monthLabel(year, month)}?`}>
        <div className="space-y-4">
          <p className="text-sm leading-relaxed text-slate-600 dark:text-zinc-300">
            O mês voltará a ficar aberto. Os lançamentos não mudam — nem os status marcados no
            fechamento.
          </p>
          <div className="space-y-2">
            <button
              type="button"
              onClick={handleReopen}
              className="w-full rounded-xl bg-accent px-4 py-3 text-sm font-semibold text-white transition hover:bg-accent-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-accent active:scale-[0.98]"
            >
              Reabrir o mês
            </button>
            <button
              type="button"
              onClick={() => setConfirmReopenOpen(false)}
              className="w-full rounded-xl px-4 py-2.5 text-sm font-semibold text-slate-500 transition hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:text-slate-400 dark:hover:bg-zinc-800"
            >
              Cancelar
            </button>
          </div>
        </div>
      </Modal>

      {/* ── Confirmar envio do que sobrou ─────────────────── */}
      <Modal
        open={confirmLeftoverOpen}
        onClose={() => setConfirmLeftoverOpen(false)}
        title="Enviar o que sobrou?"
      >
        <div className="space-y-4">
          <p className="text-sm leading-relaxed text-slate-600 dark:text-zinc-300">
            Enviar <strong><Money value={closed?.saldoMes ?? 0} /></strong> para a meta{' '}
            <strong>{leftoverGoal?.name ?? ''}</strong>? O progresso da meta aumenta e nenhum
            lançamento novo é criado.
          </p>
          <div className="space-y-2">
            <button
              type="button"
              onClick={handleLeftover}
              className="w-full rounded-xl bg-accent px-4 py-3 text-sm font-semibold text-white transition hover:bg-accent-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-accent active:scale-[0.98]"
            >
              Enviar para a caixinha
            </button>
            <button
              type="button"
              onClick={() => setConfirmLeftoverOpen(false)}
              className="w-full rounded-xl px-4 py-2.5 text-sm font-semibold text-slate-500 transition hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:text-slate-400 dark:hover:bg-zinc-800"
            >
              Cancelar
            </button>
          </div>
        </div>
      </Modal>
    </motion.div>
  );
}

/** Uma célula do resumo (rótulo + valor grande + detalhe). */
function SummaryCell({
  label,
  main,
  sub,
  tone,
}: {
  label: string;
  main: React.ReactNode;
  sub: string;
  tone: 'receita' | 'despesa' | 'neutro';
}) {
  const toneCls =
    tone === 'receita'
      ? 'text-emerald-600 dark:text-emerald-400'
      : tone === 'despesa'
        ? 'text-rose-600 dark:text-rose-400'
        : 'text-slate-900 dark:text-white';
  return (
    <div className="rounded-2xl bg-slate-50 px-4 py-3 dark:bg-zinc-800/50">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-zinc-400">{label}</p>
      <p className={`mt-1 text-xl font-extrabold tabular-nums ${toneCls}`}>{main}</p>
      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{sub}</p>
    </div>
  );
}
