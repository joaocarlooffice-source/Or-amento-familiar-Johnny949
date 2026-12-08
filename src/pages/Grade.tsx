import { useMemo, useState, type ReactNode } from 'react';
import { motion } from 'framer-motion';
import { CalendarDays, ChevronLeft, ChevronRight, Info, Table2 } from 'lucide-react';
import { useApp } from '../store/AppContext';
import { formatBRL } from '../lib/format';
import { accumulatedBalance, plannedAmount, totalReserva } from '../lib/calc';
import { MONTHS_SHORT } from '../types';
import type { Category, CategoryKind } from '../types';
import { Money } from '../components/ui/Money';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';

type BlockKey = 'receitas' | 'fixas' | 'cartoes' | 'eventuais';

const BLOCKS: { key: BlockKey; title: string; kinds: CategoryKind[] }[] = [
  { key: 'receitas', title: 'RECEITAS', kinds: ['receita'] },
  { key: 'fixas', title: 'DESPESAS FIXAS', kinds: ['fixa'] },
  { key: 'cartoes', title: 'CARTÕES', kinds: ['cartao'] },
  { key: 'eventuais', title: 'EVENTUAIS', kinds: ['eventual'] },
];

const EXPENSE_KINDS: CategoryKind[] = ['fixa', 'cartao', 'eventual'];
const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);

function keyOf(categoryId: string, month: number): string {
  return `${categoryId}|${month}`;
}

/** Célula editável inline: valor grande = planejado, valor pequeno = realizado. */
function PlannedCell({
  categoryId,
  month,
  planned,
  realized,
  onCommit,
}: {
  categoryId: string;
  year: number;
  month: number;
  planned: number;
  realized: number;
  onCommit: (categoryId: string, month: number, amount: number) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');

  const startEditing = () => {
    setDraft(planned > 0 ? String(planned).replace('.', ',') : '');
    setEditing(true);
  };

  const commit = () => {
    setEditing(false);
    const normalized = draft.trim().replace(/\./g, '').replace(',', '.');
    const amount = normalized === '' ? 0 : Number(normalized);
    if (Number.isFinite(amount) && amount >= 0 && amount !== planned) {
      onCommit(categoryId, month, amount);
    }
  };

  return (
    <td className="min-w-[104px] border-b border-slate-100 px-2 py-2 text-right align-top dark:border-slate-800">
      {editing ? (
        <input
          type="number"
          min={0}
          step="0.01"
          inputMode="decimal"
          autoFocus
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commit();
            if (e.key === 'Escape') setEditing(false);
          }}
          className="w-full rounded-md border border-accent bg-white px-1.5 py-1 text-right text-sm font-semibold text-slate-900 outline-none dark:bg-slate-900 dark:text-white"
          aria-label={`Valor planejado de ${MONTHS_SHORT[month - 1]}`}
        />
      ) : (
        <button
          type="button"
          onClick={startEditing}
          title="Clique para editar o valor planejado"
          className="block w-full rounded-md px-1 py-0.5 text-right transition hover:bg-accent-soft dark:hover:bg-accent-soft"
        >
          <span
            className={`block text-sm font-semibold ${
              planned > 0 ? 'text-slate-900 dark:text-white' : 'text-slate-300 dark:text-slate-600'
            }`}
          >
            {planned > 0 ? <Money value={planned} /> : '—'}
          </span>
          <span className="block text-[11px] leading-tight text-slate-400 dark:text-slate-500">
            {realized > 0 ? formatBRL(realized) : '—'}
          </span>
        </button>
      )}
    </td>
  );
}

export function Grade() {
  const { state, dispatch, toast, setPage } = useApp();
  const currentYear = new Date().getFullYear();
  const [year, setYear] = useState(currentYear);
  const reserva = useMemo(() => totalReserva(state), [state]);

  const years = useMemo(
    () => Array.from({ length: 7 }, (_, i) => currentYear - 3 + i),
    [currentYear],
  );

  /** Mapas de planejado e realizado por categoria/mês, do ano selecionado. */
  const { plannedMap, realizedMap } = useMemo(() => {
    const planned = new Map<string, number>();
    for (const cat of state.categories) {
      for (let m = 1; m <= 12; m++) {
        const amount = plannedAmount(state, cat.id, year, m);
        if (amount > 0) planned.set(keyOf(cat.id, m), amount);
      }
    }
    const realized = new Map<string, number>();
    for (const tx of state.transactions) {
      // Transferências e lançamentos ignorados não entram no realizado.
      if (tx.type === 'transferencia' || tx.ignored) continue;
      const [y, m] = tx.date.split('-').map(Number);
      if (y !== year) continue;
      const k = keyOf(tx.categoryId, m);
      realized.set(k, (realized.get(k) ?? 0) + tx.amount);
    }
    return { plannedMap: planned, realizedMap: realized };
  }, [state, year]);

  const plannedOf = (categoryId: string, month: number) => plannedMap.get(keyOf(categoryId, month)) ?? 0;
  const realizedOf = (categoryId: string, month: number) => realizedMap.get(keyOf(categoryId, month)) ?? 0;

  const blockCategories = (kinds: CategoryKind[]) =>
    state.categories.filter((c) => kinds.includes(c.kind));

  const blockPlanned = (kinds: CategoryKind[], month: number) =>
    blockCategories(kinds).reduce((s, c) => s + plannedOf(c.id, month), 0);
  const blockRealized = (kinds: CategoryKind[], month: number) =>
    blockCategories(kinds).reduce((s, c) => s + realizedOf(c.id, month), 0);

  const receitasPlanned = (month: number) => blockPlanned(['receita'], month);
  const receitasRealized = (month: number) => blockRealized(['receita'], month);
  const despesasPlanned = (month: number) => blockPlanned(EXPENSE_KINDS, month);
  const despesasRealized = (month: number) => blockRealized(EXPENSE_KINDS, month);

  /** Saldo acumulado planejado até o fim do mês (partindo do saldo inicial). */
  const saldoAcumuladoPlanejado = (month: number) => {
    let acc = state.openingBalance;
    for (let m = 1; m <= month; m++) acc += receitasPlanned(m) - despesasPlanned(m);
    return acc;
  };

  const handleCommit = (categoryId: string, month: number, amount: number) => {
    dispatch({ type: 'SET_PLANNED', cell: { categoryId, year, month, amount } });
    const cat = state.categories.find((c) => c.id === categoryId);
    toast({
      title: 'Planejado atualizado',
      description: `${cat?.name ?? 'Categoria'} · ${MONTHS_SHORT[month - 1]}/${year}: ${formatBRL(amount)}`,
      kind: 'info',
    });
  };

  const sum12 = (fn: (m: number) => number) => MONTHS.reduce((s, m) => s + fn(m), 0);

  if (state.categories.length === 0) {
    return (
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
        <Card className="p-6">
          <EmptyState
            icon={Table2}
            title="Nenhuma categoria cadastrada"
            description="Cadastre categorias de receitas e despesas para montar a projeção anual."
            actionLabel="Ir para configurações"
            onAction={() => setPage('config')}
          />
        </Card>
      </motion.div>
    );
  }

  const categoryRow = (cat: Category): ReactNode => (
    <tr key={cat.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40">
      <th
        scope="row"
        className="sticky left-0 z-10 min-w-[168px] border-b border-slate-100 bg-white px-3 py-2 text-left align-top dark:border-slate-800 dark:bg-slate-900"
      >
        <span className="flex items-center gap-2 text-sm font-medium text-slate-800 dark:text-slate-100">
          <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: cat.color }} />
          {cat.name}
        </span>
      </th>
      {MONTHS.map((m) => (
        <PlannedCell
          key={m}
          categoryId={cat.id}
          year={year}
          month={m}
          planned={plannedOf(cat.id, m)}
          realized={realizedOf(cat.id, m)}
          onCommit={handleCommit}
        />
      ))}
      <td className="min-w-[104px] border-b border-slate-100 px-2 py-2 text-right align-top dark:border-slate-800">
        <span className="block text-sm font-bold text-slate-900 dark:text-white">
          <Money value={sum12((m) => plannedOf(cat.id, m))} />
        </span>
        <span className="block text-[11px] leading-tight text-slate-400 dark:text-slate-500">
          {formatBRL(sum12((m) => realizedOf(cat.id, m)))}
        </span>
      </td>
    </tr>
  );

  const subtotalRow = (block: (typeof BLOCKS)[number]): ReactNode => (
    <tr key={`subtotal-${block.key}`} className="bg-slate-50 dark:bg-slate-800/60">
      <th
        scope="row"
        className="sticky left-0 z-10 min-w-[168px] border-b border-slate-200 bg-slate-50 px-3 py-2 text-left dark:border-slate-700 dark:bg-slate-800"
      >
        <span className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
          Subtotal · {block.title}
        </span>
      </th>
      {MONTHS.map((m) => (
        <td key={m} className="min-w-[104px] border-b border-slate-200 px-2 py-2 text-right align-top dark:border-slate-700">
          <span className="block text-sm font-bold text-slate-900 dark:text-white">
            <Money value={blockPlanned(block.kinds, m)} />
          </span>
          <span className="block text-[11px] leading-tight text-slate-400 dark:text-slate-500">
            {formatBRL(blockRealized(block.kinds, m))}
          </span>
        </td>
      ))}
      <td className="min-w-[104px] border-b border-slate-200 px-2 py-2 text-right align-top dark:border-slate-700">
        <span className="block text-sm font-bold text-slate-900 dark:text-white">
          <Money value={sum12((m) => blockPlanned(block.kinds, m))} />
        </span>
        <span className="block text-[11px] leading-tight text-slate-400 dark:text-slate-500">
          {formatBRL(sum12((m) => blockRealized(block.kinds, m)))}
        </span>
      </td>
    </tr>
  );

  /** Linha final: valor planejado em destaque + realizado pequeno (ou '—'). */
  const finalRow = (
    label: string,
    plannedFn: (m: number) => number,
    realizedFn: ((m: number) => number) | null,
    opts?: { negativeRed?: boolean; totalOverride?: number },
  ): ReactNode => (
    <tr key={label} className="bg-accent-soft dark:bg-accent-soft">
      <th
        scope="row"
        className="sticky left-0 z-10 min-w-[168px] border-b border-slate-200 bg-accent-soft px-3 py-2 text-left dark:border-slate-700 dark:bg-accent-soft"
      >
        <span className="text-sm font-bold text-slate-900 dark:text-white">{label}</span>
      </th>
      {MONTHS.map((m) => {
        const v = plannedFn(m);
        const negative = opts?.negativeRed && v < 0;
        return (
          <td key={m} className="min-w-[104px] border-b border-slate-200 px-2 py-2 text-right align-top dark:border-slate-700">
            <span
              className={`block text-sm font-bold ${
                negative ? 'text-rose-600 dark:text-rose-400' : 'text-slate-900 dark:text-white'
              }`}
            >
              <Money value={v} />
            </span>
            <span className="block text-[11px] leading-tight text-slate-400 dark:text-slate-500">
              {realizedFn ? formatBRL(realizedFn(m)) : '—'}
            </span>
          </td>
        );
      })}
      <td className="min-w-[104px] border-b border-slate-200 px-2 py-2 text-right align-top dark:border-slate-700">
        <span
          className={`block text-sm font-bold ${
            opts?.negativeRed && (opts?.totalOverride ?? sum12(plannedFn)) < 0
              ? 'text-rose-600 dark:text-rose-400'
              : 'text-slate-900 dark:text-white'
          }`}
        >
          <Money value={opts?.totalOverride ?? sum12(plannedFn)} />
        </span>
        <span className="block text-[11px] leading-tight text-slate-400 dark:text-slate-500">
          {realizedFn ? formatBRL(sum12(realizedFn)) : '—'}
        </span>
      </td>
    </tr>
  );

  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
      {/* ── Cabeçalho ─────────────────────────────────────────── */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Grade anual</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Projeção planejada do ano — clique numa célula para editar o valor do mês.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setYear((y) => y - 1)}
            aria-label="Ano anterior"
            className="rounded-lg border border-slate-200 bg-white p-2 text-slate-600 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <select
            value={year}
            onChange={(e) => setYear(Number(e.target.value))}
            aria-label="Selecionar ano"
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-900 outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
          >
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setYear((y) => y + 1)}
            aria-label="Próximo ano"
            className="rounded-lg border border-slate-200 bg-white p-2 text-slate-600 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setYear(currentYear)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            Este ano
          </button>
        </div>
      </div>

      {/* ── Tabela ────────────────────────────────────────────── */}
      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/60">
                <th
                  scope="col"
                  className="sticky left-0 z-10 min-w-[168px] border-b border-slate-200 bg-slate-50 px-3 py-3 text-left text-xs font-bold uppercase tracking-wide text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400"
                >
                  <span className="flex items-center gap-1.5">
                    <CalendarDays className="h-4 w-4" />
                    Categoria
                  </span>
                </th>
                {MONTHS_SHORT.map((label) => (
                  <th
                    key={label}
                    scope="col"
                    className="min-w-[104px] border-b border-slate-200 px-2 py-3 text-right text-xs font-bold uppercase tracking-wide text-slate-500 dark:border-slate-700 dark:text-slate-400"
                  >
                    {label}
                  </th>
                ))}
                <th
                  scope="col"
                  className="min-w-[104px] border-b border-slate-200 px-2 py-3 text-right text-xs font-bold uppercase tracking-wide text-slate-500 dark:border-slate-700 dark:text-slate-400"
                >
                  Total
                </th>
              </tr>
            </thead>
            <tbody>
              {BLOCKS.flatMap((block) => [
                <tr key={`header-${block.key}`}>
                  <td
                    colSpan={14}
                    className="border-b border-slate-200 bg-slate-100 px-3 py-2 text-xs font-bold uppercase tracking-wider text-slate-600 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-300"
                  >
                    {block.title}
                  </td>
                </tr>,
                ...blockCategories(block.kinds).map((cat) => categoryRow(cat)),
                subtotalRow(block),
              ])}
              {finalRow(
                'Total de Despesas',
                (m) => despesasPlanned(m),
                (m) => despesasRealized(m),
              )}
              {finalRow(
                'Saldo do Mês',
                (m) => receitasPlanned(m) - despesasPlanned(m),
                (m) => receitasRealized(m) - despesasRealized(m),
                { negativeRed: true },
              )}
              {finalRow(
                'Saldo Acumulado',
                (m) => saldoAcumuladoPlanejado(m),
                (m) => accumulatedBalance(state, year, m),
                { negativeRed: true, totalOverride: saldoAcumuladoPlanejado(12) },
              )}
              {finalRow('Reserva', () => reserva, null)}
            </tbody>
          </table>
        </div>
      </Card>

      {/* ── Legenda ───────────────────────────────────────────── */}
      <Card className="p-4 sm:p-5">
        <div className="flex items-start gap-2">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
          <div className="text-sm text-slate-600 dark:text-slate-300">
            <p>
              <strong className="text-slate-900 dark:text-white">Como ler a grade:</strong> o valor em
              destaque de cada célula é o <strong>planejado</strong> — clique nele para editar. O valor
              pequeno em cinza logo abaixo é o <strong>realizado</strong> (soma dos lançamentos da
              categoria naquele mês).
            </p>
            <p className="mt-1">
              O <strong>Saldo Acumulado</strong> parte do saldo inicial e soma os saldos planejados dos
              meses anteriores; valores negativos aparecem em vermelho. A <strong>Reserva</strong> é o
              total acumulado nas metas e se repete igual em todos os meses.
            </p>
          </div>
        </div>
      </Card>
    </motion.div>
  );
}
