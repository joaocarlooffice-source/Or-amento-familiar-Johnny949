import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import {
  ArrowLeftRight, CalendarDays, Check, Copy, Download, MoreHorizontal, Pencil,
  Plus, Receipt, Search, SlidersHorizontal, Trash2, X,
} from 'lucide-react';
import { useApp } from '../store/AppContext';
import { formatDateBR, toISODate } from '../lib/format';
import { monthTransactions } from '../lib/calc';
import { endpointLabel } from '../lib/invoice';
import { categoryIcon } from '../lib/icons';
import { safeAreaBottom } from '../lib/safe-area';
import { ownerLabel } from '../lib/owner';
import type { Owner, Transaction, TxStatus, TxType } from '../types';
import { Money } from '../components/ui/Money';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { OwnerBadge, StatusBadge } from '../components/ui/Badge';
import { Modal } from '../components/ui/Modal';
import { AppSelect } from '../components/ui/Select';
import { MonthNav } from '../components/layout/MonthNav';
import {
  applyTxListFilters,
  countActiveTxFilters,
  DEFAULT_TX_SORT,
  EMPTY_TX_LIST_FILTERS,
  overdueFromPreviousMonths,
  sortTransactions,
  todayISO,
  txListToCSV,
  type TxListFilters,
  type TxSortKey,
} from '../lib/tx-list';

const inputCls =
  'rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 shadow-sm outline-none transition focus:border-accent focus-visible:ring-2 focus-visible:ring-accent dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100';

const iconBtnCls =
  'rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:hover:bg-zinc-800 dark:hover:text-zinc-200';

const btnOutline =
  'inline-flex items-center gap-2 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-600 transition hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800';

const btnPrimary =
  'inline-flex items-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-accent-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-accent';

/** Chave do localStorage que guarda o "Não exibir novamente" do banner. */
const OVERDUE_BANNER_DISMISSED_KEY = 'orcamento-familiar:banner-vencidas-oculto';

/** Dias entre a data de vencimento (YYYY-MM-DD) e hoje. Negativo = ainda não venceu. */
function daysOverdue(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  const due = new Date(y, m - 1, d);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.floor((today.getTime() - due.getTime()) / 86400000);
}

function downloadFile(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

type TypeTab = TxType | 'extrato';

const TYPE_TABS: { key: TypeTab; label: string }[] = [
  { key: 'despesa', label: 'Despesas' },
  { key: 'receita', label: 'Receitas' },
  { key: 'transferencia', label: 'Transfs' },
  { key: 'extrato', label: 'Extrato' },
];

const SORT_OPTIONS: { value: TxSortKey; label: string }[] = [
  { value: 'descricao', label: 'Descrição (A–Z)' },
  { value: 'vencimento-asc', label: 'Vencimento (mais próximo)' },
  { value: 'vencimento-desc', label: 'Vencimento (mais distante)' },
  { value: 'lancamento-asc', label: 'Lançamento (mais antigo)' },
  { value: 'lancamento-desc', label: 'Lançamento (mais recente)' },
  { value: 'efetivacao-asc', label: 'Efetivação (mais antiga)' },
  { value: 'efetivacao-desc', label: 'Efetivação (mais recente)' },
  { value: 'valor-asc', label: 'Valor (menor)' },
  { value: 'valor-desc', label: 'Valor (maior)' },
  { value: 'categoria', label: 'Categoria (A–Z)' },
  { value: 'conta', label: 'Conta (A–Z)' },
];

const WEEKDAY_LABELS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];

const QUICK_PERIODS: { value: TxListFilters['quickPeriod']; label: string }[] = [
  { value: 'hoje', label: 'Hoje' },
  { value: 'ontem', label: 'Ontem' },
  { value: 'esta-semana', label: 'Esta semana' },
  { value: 'este-mes', label: 'Este mês' },
  { value: 'dia', label: 'Escolher dia' },
];

/** Chip de seleção múltipla (dia da semana / filtro rápido / recorrência). */
function Chip({
  active, onClick, children, ariaLabel,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
  ariaLabel?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      aria-label={ariaLabel}
      className={`rounded-full px-3 py-1.5 text-xs font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
        active
          ? 'bg-accent text-white'
          : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700'
      }`}
    >
      {children}
    </button>
  );
}

// ── Menu de ações por lançamento ("•••") ──────────────────────────────────
// Painel fixo renderizado em portal (a lista vive dentro de Cards com
// overflow-hidden, que cortariam um menu absoluto). Fecha com Esc, toque
// fora, rolagem ou ao escolher uma ação.
//
// Ações fora de escopo (documentado no relatório): "Despesa cartão" e
// "Pagamento parcial". O modelo não tem pagamento parcial, e "despesa
// cartão" é o formulário de nova compra no cartão, que já existe no "+"
// e no formulário de lançamento — não é uma ação sobre um lançamento.

function TxRowMenu({
  tx,
  anchorRect,
  onClose,
  onEdit,
  onDelete,
  onDuplicate,
  onMoveToToday,
  onChangeDate,
  onTogglePaid,
}: {
  tx: Transaction;
  anchorRect: DOMRect;
  onClose: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onDuplicate: () => void;
  onMoveToToday: () => void;
  onChangeDate: (iso: string) => void;
  onTogglePaid: () => void;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const isPaid = tx.status === 'pago';

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const onPointerDown = (e: PointerEvent) => {
      if (panelRef.current?.contains(e.target as Node)) return;
      onClose();
    };
    const onScroll = () => onClose();
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [onClose]);

  // O menu tem ~320px de altura; o teto garante que ele termine acima da
  // área de gestos (tela cheia) e da borda inferior da tela.
  const top = Math.min(anchorRect.bottom + 6, window.innerHeight - 320 - safeAreaBottom());
  const left = Math.max(8, Math.min(anchorRect.right - 220, window.innerWidth - 228));

  const itemCls =
    'flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-sm font-medium text-slate-700 transition hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:text-zinc-200 dark:hover:bg-zinc-800';

  return createPortal(
    <div
      ref={panelRef}
      role="menu"
      aria-label={`Ações de "${tx.description}"`}
      style={{ position: 'fixed', top, left, width: 220, zIndex: 70 }}
      className="rounded-2xl border border-slate-200 bg-white p-1.5 shadow-2xl dark:border-zinc-700 dark:bg-zinc-900 dark:shadow-black/60"
    >
      <button type="button" role="menuitem" onClick={onEdit} className={itemCls}>
        <Pencil className="h-4 w-4 text-slate-400" /> Editar
      </button>
      <button type="button" role="menuitem" onClick={onEdit} className={itemCls}>
        <span className="flex h-4 w-4 items-center justify-center text-sm font-bold text-slate-400" aria-hidden>R$</span>
        Alterar valor
      </button>
      <button type="button" role="menuitem" onClick={onDuplicate} className={itemCls}>
        <Copy className="h-4 w-4 text-slate-400" /> Duplicar
      </button>
      <button type="button" role="menuitem" onClick={onMoveToToday} className={itemCls}>
        <CalendarDays className="h-4 w-4 text-slate-400" /> Trocar para hoje
      </button>
      <label className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-slate-700 dark:text-zinc-200">
        <CalendarDays className="h-4 w-4 shrink-0 text-slate-400" />
        <span className="shrink-0">Selecionar data</span>
        <input
          type="date"
          value={tx.date}
          onChange={(e) => {
            if (e.target.value) onChangeDate(e.target.value);
          }}
          aria-label={`Nova data para "${tx.description}"`}
          className="min-w-0 flex-1 rounded-md border border-slate-200 bg-white px-1.5 py-1 text-xs outline-none focus:border-accent dark:border-zinc-700 dark:bg-zinc-900"
        />
      </label>
      <button type="button" role="menuitem" onClick={onTogglePaid} className={itemCls}>
        <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
        {isPaid ? 'Marcar como pendente' : 'Marcar como efetivada'}
      </button>
      <div className="mx-2 my-1 border-t border-slate-100 dark:border-zinc-800" />
      <button
        type="button"
        role="menuitem"
        onClick={onDelete}
        className={`${itemCls} text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/10`}
      >
        <Trash2 className="h-4 w-4" /> Excluir
      </button>
    </div>,
    document.body,
  );
}

export function Lancamentos() {
  const { state, dispatch, toast, setQuickOpen, setEditingTx } = useApp();
  const now = new Date();
  const today = todayISO(now);
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [search, setSearch] = useState('');
  const [owner, setOwner] = useState<'all' | Owner>('all');
  const [categoryId, setCategoryId] = useState<string>('all');
  const [status, setStatus] = useState<'all' | TxStatus>('all');
  const [typeTab, setTypeTab] = useState<TypeTab>('despesa');
  const [panelFilters, setPanelFilters] = useState<TxListFilters>(EMPTY_TX_LIST_FILTERS);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [sort, setSort] = useState<TxSortKey>(DEFAULT_TX_SORT);
  const [menu, setMenu] = useState<{ id: string; rect: DOMRect } | null>(null);
  const [bannerDismissed, setBannerDismissed] = useState(() => {
    try {
      return localStorage.getItem(OVERDUE_BANNER_DISMISSED_KEY) === '1';
    } catch {
      return false;
    }
  });

  // A categoria do painel "Filtros" é a mesma do seletor da página.
  const filters: TxListFilters = { ...panelFilters, categoryId };

  const catById = useMemo(
    () => new Map(state.categories.map((c) => [c.id, c])),
    [state.categories],
  );

  const monthTxs = useMemo(() => monthTransactions(state, year, month), [state, year, month]);

  const overduePrevious = useMemo(
    () => overdueFromPreviousMonths(state.transactions, today),
    [state, today],
  );

  const activeFilterCount = countActiveTxFilters(filters);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const base = monthTxs
      .filter((t) => (typeTab === 'extrato' ? true : t.type === typeTab))
      .filter((t) =>
        q
          ? t.description.toLowerCase().includes(q) ||
            (t.tags ?? []).some((tag) => tag.toLowerCase().includes(q))
          : true,
      )
      .filter((t) => (owner === 'all' ? true : t.owner === owner))
      .filter((t) => (status === 'all' ? true : t.status === status));
    const withPanel = applyTxListFilters(base, filters, today);
    return sortTransactions(withPanel, sort, state.categories, state.cards);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [monthTxs, typeTab, search, owner, status, filters, sort, state.categories, state.cards, today]);

  // Agrupamento por data só faz sentido na ordenação padrão (vencimento
  // decrescente); nas demais ordenações a lista é plana, sem cabeçalhos.
  const groups = useMemo(() => {
    if (sort !== 'vencimento-desc') return null;
    const map = new Map<string, Transaction[]>();
    for (const tx of filtered) {
      const list = map.get(tx.date) ?? [];
      list.push(tx);
      map.set(tx.date, list);
    }
    return [...map.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  }, [filtered, sort]);

  const totalReceitas = filtered.filter((t) => t.type === 'receita' && !t.ignored).reduce((s, t) => s + t.amount, 0);
  const totalDespesas = filtered.filter((t) => t.type === 'despesa' && !t.ignored).reduce((s, t) => s + t.amount, 0);

  const tabCounts = useMemo(() => {
    const counts: Record<TypeTab, number> = { despesa: 0, receita: 0, transferencia: 0, extrato: monthTxs.length };
    for (const t of monthTxs) counts[t.type]++;
    return counts;
  }, [monthTxs]);

  const handleDelete = (tx: Transaction) => {
    if (!window.confirm(`Excluir o lançamento "${tx.description}"?`)) return;
    dispatch({ type: 'DELETE_TX', id: tx.id });
    toast({ title: 'Lançamento excluído', description: tx.description, kind: 'success' });
  };

  const handleDuplicate = (tx: Transaction) => {
    // Cópia à vista com data de hoje: sem id/datas antigas e sem
    // `recurring`, para não regenerar as parcelas da compra original.
    const { id: _id, createdAt: _c, updatedAt: _u, recurring: _r, ...base } = tx;
    dispatch({ type: 'ADD_TX', tx: { ...base, date: today } });
    toast({ title: 'Lançamento duplicado', description: `${tx.description} · hoje`, kind: 'success' });
  };

  const handleMoveToToday = (tx: Transaction) => {
    dispatch({ type: 'UPDATE_TX', tx: { ...tx, date: today } });
    toast({ title: 'Data alterada para hoje', description: tx.description, kind: 'success' });
  };

  const handleChangeDate = (tx: Transaction, iso: string) => {
    dispatch({ type: 'UPDATE_TX', tx: { ...tx, date: iso } });
    toast({ title: 'Data alterada', description: `${tx.description} · ${formatDateBR(iso)}`, kind: 'success' });
  };

  const handleTogglePaid = (tx: Transaction) => {
    const next: TxStatus = tx.status === 'pago' ? 'pendente' : 'pago';
    dispatch({ type: 'UPDATE_TX', tx: { ...tx, status: next } });
    toast({
      title: next === 'pago' ? 'Marcado como efetivado' : 'Marcado como pendente',
      description: tx.description,
      kind: 'success',
    });
  };

  const handleExportCSV = () => {
    const filename = `lancamentos-${year}-${String(month).padStart(2, '0')}.csv`;
    downloadFile(filename, txListToCSV(filtered, state.categories, state.cards), 'text/csv;charset=utf-8');
    toast({ title: 'CSV exportado', description: `${filtered.length} lançamentos (filtros aplicados)`, kind: 'success' });
  };

  const dismissBanner = () => {
    try {
      localStorage.setItem(OVERDUE_BANNER_DISMISSED_KEY, '1');
    } catch {
      // armazenamento indisponível — o banner volta na próxima visita
    }
    setBannerDismissed(true);
  };

  const clearPanelFilters = () => {
    setPanelFilters(EMPTY_TX_LIST_FILTERS);
    setCategoryId('all');
  };

  const menuTx = menu ? filtered.find((t) => t.id === menu.id) ?? null : null;

  const renderTxRow = (tx: Transaction) => {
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
        <button
          type="button"
          onClick={(e) => {
            const rect = (e.currentTarget as HTMLButtonElement).getBoundingClientRect();
            setMenu(menu?.id === tx.id ? null : { id: tx.id, rect });
          }}
          title="Ações do lançamento"
          aria-label={`Ações de "${tx.description}"`}
          aria-haspopup="menu"
          aria-expanded={menu?.id === tx.id}
          className={iconBtnCls}
        >
          <MoreHorizontal className="h-5 w-5" />
        </button>
      </motion.li>
    );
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
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={handleExportCSV} className={btnOutline}>
            <Download className="h-4 w-4" /> Exportar CSV
          </button>
          <button
            type="button"
            onClick={() => setQuickOpen(true)}
            className={btnPrimary}
          >
            <Plus className="h-4 w-4" /> Novo lançamento
          </button>
        </div>
      </div>

      {/* Abas por tipo */}
      <div className="flex gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1 dark:bg-zinc-800" role="tablist" aria-label="Filtrar por tipo">
        {TYPE_TABS.map((tab) => (
          <button
            key={tab.key}
            type="button"
            role="tab"
            aria-selected={typeTab === tab.key}
            onClick={() => setTypeTab(tab.key)}
            className={`flex-1 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
              typeTab === tab.key
                ? 'bg-white text-slate-800 shadow-sm dark:bg-zinc-900 dark:text-zinc-100'
                : 'text-slate-500 hover:text-slate-700 dark:text-zinc-400 dark:hover:text-zinc-200'
            }`}
          >
            {tab.label} <span className="tabular-nums opacity-70">({tabCounts[tab.key]})</span>
          </button>
        ))}
      </div>

      {/* Banner: despesas vencidas de meses anteriores */}
      {overduePrevious.length > 0 && !bannerDismissed && (
        <Card className="border-amber-200 bg-amber-50 p-4 dark:border-amber-500/30 dark:bg-amber-500/10">
          <div className="flex flex-wrap items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300" aria-hidden>
              <CalendarDays className="h-5 w-5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold text-amber-800 dark:text-amber-200">
                {overduePrevious.length} {overduePrevious.length === 1 ? 'despesa vencida' : 'despesas vencidas'} de{' '}
                {overduePrevious.length === 1 ? 'mês anterior' : 'meses anteriores'}
              </p>
              <p className="mt-0.5 text-xs text-amber-700 dark:text-amber-300/90">
                Despesas pendentes com vencimento antes deste mês. Toque em "Ver vencidas" para listá-las.
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setTypeTab('despesa');
                  setPanelFilters((prev) => ({ ...prev, situation: 'vencidas' }));
                }}
                className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-amber-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
              >
                Ver vencidas
              </button>
              <button
                type="button"
                onClick={dismissBanner}
                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-amber-700 transition hover:bg-amber-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-600 dark:text-amber-300 dark:hover:bg-amber-500/20"
              >
                <X className="h-3.5 w-3.5" /> Não exibir novamente
              </button>
            </div>
          </div>
        </Card>
      )}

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
              <option value="eu">{ownerLabel('eu', state.memberNames)}</option>
              <option value="conjuge">{ownerLabel('conjuge', state.memberNames)}</option>
              <option value="casal">Casal</option>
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
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setFiltersOpen(true)}
            className={`${btnOutline} relative`}
            aria-expanded={filtersOpen}
          >
            <SlidersHorizontal className="h-4 w-4" /> Filtros
            {activeFilterCount > 0 && (
              <span className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-accent text-[11px] font-bold text-white">
                {activeFilterCount}
              </span>
            )}
          </button>
          <div className="min-w-48 flex-1 sm:max-w-72">
            <AppSelect
              label="Ordenar lançamentos"
              value={sort}
              onChange={(v) => setSort(v as TxSortKey)}
              options={SORT_OPTIONS}
            />
          </div>
          {activeFilterCount > 0 && (
            <button
              type="button"
              onClick={clearPanelFilters}
              className="inline-flex items-center gap-1 rounded-lg px-2.5 py-2 text-xs font-semibold text-slate-500 transition hover:bg-slate-100 hover:text-slate-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
            >
              <X className="h-3.5 w-3.5" /> Limpar filtros
            </button>
          )}
        </div>
      </Card>

      {filtered.length === 0 ? (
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
      ) : groups ? (
        groups.map(([date, txs]) => (
          <Card key={date} className="overflow-hidden">
            <div className="border-b border-slate-100 bg-slate-50/70 px-4 py-2 text-sm font-semibold text-slate-600 dark:border-zinc-800 dark:bg-zinc-800/50 dark:text-zinc-300">
              {formatDateBR(date)}
            </div>
            <ul className="divide-y divide-slate-100 dark:divide-zinc-800">
              {txs.map(renderTxRow)}
            </ul>
          </Card>
        ))
      ) : (
        <Card className="overflow-hidden">
          <ul className="divide-y divide-slate-100 dark:divide-zinc-800">
            {filtered.map(renderTxRow)}
          </ul>
        </Card>
      )}

      {/* Painel de filtros */}
      <Modal open={filtersOpen} onClose={() => setFiltersOpen(false)} title="Filtros">
        <div className="space-y-5">
          <div>
            <span className="mb-1.5 block text-xs font-medium text-slate-500 dark:text-zinc-400">Categoria</span>
            <AppSelect
              label="Filtrar por categoria"
              value={categoryId}
              onChange={setCategoryId}
              options={[
                { value: 'all', label: 'Todas' },
                ...state.categories.filter((c) => !c.archived).map((c) => ({ value: c.id, label: c.name })),
              ]}
            />
          </div>
          <div>
            <span className="mb-1.5 block text-xs font-medium text-slate-500 dark:text-zinc-400">Situação</span>
            <AppSelect
              label="Filtrar por situação"
              value={panelFilters.situation}
              onChange={(v) => setPanelFilters((prev) => ({ ...prev, situation: v as TxListFilters['situation'] }))}
              options={[
                { value: 'todas', label: 'Todas' },
                { value: 'nao-efetivadas', label: 'Não efetivadas' },
                { value: 'efetivadas', label: 'Efetivadas (pagas)' },
                { value: 'proximo-vencimento', label: 'Próximo do vencimento (até 7 dias)' },
                { value: 'distante-vencimento', label: 'Distante do vencimento' },
                { value: 'vencidas', label: 'Vencidas' },
              ]}
            />
            <p className="mt-1.5 text-xs text-slate-500 dark:text-zinc-400">
              Vencida = data anterior a hoje e não paga. Próximo do vencimento = vence em até 7 dias.
            </p>
          </div>
          <fieldset>
            <legend className="mb-1.5 block text-xs font-medium text-slate-500 dark:text-zinc-400">Dia da semana</legend>
            <div className="flex flex-wrap gap-1.5">
              {WEEKDAY_LABELS.map((label, i) => {
                const active = panelFilters.weekdays.includes(i);
                return (
                  <Chip
                    key={label}
                    active={active}
                    ariaLabel={`Dia da semana ${label}`}
                    onClick={() =>
                      setPanelFilters((prev) => ({
                        ...prev,
                        weekdays: active ? prev.weekdays.filter((w) => w !== i) : [...prev.weekdays, i],
                      }))
                    }
                  >
                    {label}
                  </Chip>
                );
              })}
            </div>
          </fieldset>
          <fieldset>
            <legend className="mb-1.5 block text-xs font-medium text-slate-500 dark:text-zinc-400">Filtro rápido</legend>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_PERIODS.map((p) => (
                <Chip
                  key={p.value}
                  active={panelFilters.quickPeriod === p.value}
                  onClick={() =>
                    setPanelFilters((prev) => ({
                      ...prev,
                      quickPeriod: prev.quickPeriod === p.value ? 'nenhum' : p.value,
                    }))
                  }
                >
                  {p.label}
                </Chip>
              ))}
            </div>
            {panelFilters.quickPeriod === 'dia' && (
              <input
                type="date"
                value={panelFilters.chosenDate}
                onChange={(e) => setPanelFilters((prev) => ({ ...prev, chosenDate: e.target.value }))}
                aria-label="Escolher dia"
                className={`${inputCls} mt-2 w-full`}
              />
            )}
          </fieldset>
          <fieldset>
            <legend className="mb-1.5 block text-xs font-medium text-slate-500 dark:text-zinc-400">Recorrência</legend>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { value: 'todas', label: 'Todas' },
                  { value: 'a-vista', label: 'À vista' },
                  { value: 'parceladas', label: 'Parceladas' },
                  { value: 'recorrentes', label: 'Recorrentes' },
                ] as const
              ).map((opt) => (
                <Chip
                  key={opt.value}
                  active={panelFilters.recurrence === opt.value}
                  onClick={() => setPanelFilters((prev) => ({ ...prev, recurrence: opt.value }))}
                >
                  {opt.label}
                </Chip>
              ))}
            </div>
            <p className="mt-1.5 text-xs text-slate-500 dark:text-zinc-400">
              Parcelada = compra em N vezes. Recorrente = repetição mensal sem número fixo de parcelas.
            </p>
          </fieldset>
          <div className="flex flex-wrap justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={clearPanelFilters}
              className="rounded-xl px-3 py-2.5 text-sm font-semibold text-slate-500 transition hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:text-zinc-400 dark:hover:bg-zinc-800"
            >
              Limpar filtros
            </button>
            <button type="button" onClick={() => setFiltersOpen(false)} className={btnPrimary}>
              Ver resultados ({filtered.length})
            </button>
          </div>
        </div>
      </Modal>

      {/* Menu de ações do lançamento selecionado */}
      {menu && menuTx && (
        <TxRowMenu
          tx={menuTx}
          anchorRect={menu.rect}
          onClose={() => setMenu(null)}
          onEdit={() => {
            setMenu(null);
            setEditingTx(menuTx);
          }}
          onDelete={() => {
            setMenu(null);
            handleDelete(menuTx);
          }}
          onDuplicate={() => {
            setMenu(null);
            handleDuplicate(menuTx);
          }}
          onMoveToToday={() => {
            setMenu(null);
            handleMoveToToday(menuTx);
          }}
          onChangeDate={(iso) => {
            setMenu(null);
            handleChangeDate(menuTx, iso);
          }}
          onTogglePaid={() => {
            setMenu(null);
            handleTogglePaid(menuTx);
          }}
        />
      )}
    </div>
  );
}
