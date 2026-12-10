import { useMemo, useState, type FormEvent } from 'react';
import {
  Archive,
  ArchiveRestore,
  ArrowRightLeft,
  MoreVertical,
  Pencil,
  Plus,
  Tags,
  Trash2,
} from 'lucide-react';
import { useApp } from '../store/AppContext';
import { monthTransactions } from '../lib/calc';
import {
  moveCategoryTransactions,
  sortCategories,
  type CategorySortMode,
} from '../lib/categorias';
import { CATEGORY_COLORS } from '../data/seed-categories';
import { categoryIcon, ICON_OPTIONS } from '../lib/icons';
import type { Category, CategoryKind } from '../types';
import { Money } from '../components/ui/Money';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { Modal } from '../components/ui/Modal';
import { ProgressBar } from '../components/ui/ProgressBar';
import { MonthNav } from '../components/layout/MonthNav';
import { AppSelect } from '../components/ui/Select';

const inputCls =
  'w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 shadow-sm outline-none transition focus:border-accent focus-visible:ring-2 focus-visible:ring-accent dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100';

const labelCls = 'mb-1 block text-xs font-medium text-slate-500 dark:text-zinc-400';

const btnPrimary =
  'inline-flex items-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-accent-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-accent';

const btnOutline =
  'inline-flex items-center gap-2 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-600 transition hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800';

const btnDanger =
  'inline-flex items-center gap-2 rounded-xl bg-rose-500 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-rose-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500';

const KIND_LABELS: Record<CategoryKind, string> = {
  receita: 'Receita',
  fixa: 'Despesa fixa',
  cartao: 'Cartão',
  eventual: 'Despesa eventual',
};

const KIND_ORDER: CategoryKind[] = ['receita', 'fixa', 'cartao', 'eventual'];

// Abas da lista: Despesas (fixa + eventual), Receitas e Contas (cartão).
// "Contas" aqui mostra as categorias de cartão — não as contas
// (dinheiro/conta-corrente/Pix), que vivem na página Contas.
type CategoryTab = 'despesas' | 'receitas' | 'contas';
const TAB_LABELS: Record<CategoryTab, string> = {
  despesas: 'Despesas',
  receitas: 'Receitas',
  contas: 'Contas',
};
const TAB_KINDS: Record<CategoryTab, CategoryKind[]> = {
  despesas: ['fixa', 'eventual'],
  receitas: ['receita'],
  contas: ['cartao'],
};

/**
 * Destino da exclusão com lançamentos: a categoria "Outros" de cada tipo.
 * Excluir uma categoria NUNCA apaga os lançamentos dela — eles (e os
 * valores planejados) são movidos para a "Outros" do mesmo tipo. Se a
 * "Outros" do tipo não existir, o usuário escolhe outra categoria do
 * mesmo tipo; se não houver nenhuma, a exclusão fica bloqueada.
 */
const FALLBACK_NAMES: Record<CategoryKind, string> = {
  receita: 'Outras Receitas',
  fixa: 'Outros Fixos',
  cartao: 'Cartão de Crédito',
  eventual: 'Outros Eventuais',
};

// ── Arquivar ──────────────────────────────────────────────────────────────
// O tipo Category não tem campo `archived` (types/index.ts não é desta
// frente), então o sinalizador viaja como propriedade extra no objeto
// salvo via UPDATE_CATEGORY — persiste no JSON como qualquer outro campo.
// Arquivada: some das listas (formulário de lançamento, filtros) sem ser
// apagada; pode ser restaurada. As outras frentes precisam filtrar
// `archived` nos seletores/listas — fora do escopo desta página.
type CategoryWithArchive = Category & { archived?: boolean };

function isArchived(cat: Category): boolean {
  return (cat as CategoryWithArchive).archived === true;
}

interface CategoryFormState {
  name: string;
  kind: CategoryKind;
  color: string;
  icon: string;
  budget: string;
}

const EMPTY_FORM: CategoryFormState = {
  name: '',
  kind: 'eventual',
  color: CATEGORY_COLORS[0] ?? '#10b981',
  icon: ICON_OPTIONS[0] ?? 'Tag',
  budget: '',
};

function toForm(cat: Category): CategoryFormState {
  return {
    name: cat.name,
    kind: cat.kind,
    color: cat.color,
    icon: cat.icon,
    budget: cat.budgetMonthly ? String(cat.budgetMonthly) : '',
  };
}

export function Categorias() {
  const { state, dispatch, toast } = useApp();
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [editing, setEditing] = useState<Category | 'new' | null>(null);
  const [form, setForm] = useState<CategoryFormState>(EMPTY_FORM);
  const [deleting, setDeleting] = useState<Category | null>(null);
  const [moveTarget, setMoveTarget] = useState<string>('');
  const [tab, setTab] = useState<CategoryTab>('despesas');
  const [sortMode, setSortMode] = useState<CategorySortMode>('alfabetica');
  // Menu (•••) por categoria e modal "Mover transações".
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [moving, setMoving] = useState<Category | null>(null);
  const [moveTxTarget, setMoveTxTarget] = useState<string>('');

  // Total do mês por categoria (receitas p/ kind receita, despesas p/ resto).
  const monthTotals = useMemo(() => {
    const map = new Map<string, number>();
    for (const t of monthTransactions(state, year, month)) {
      if (t.ignored || t.type === 'transferencia') continue;
      map.set(t.categoryId, (map.get(t.categoryId) ?? 0) + t.amount);
    }
    return map;
  }, [state, year, month]);

  // Subcategorias em uso por categoria (campo livre do formulário),
  // com quantidade de lançamentos — a gestão mostra o que já existe.
  const subcats = useMemo(() => {
    const map = new Map<string, Map<string, number>>();
    for (const t of state.transactions) {
      if (t.ignored || !t.subcategory) continue;
      const m = map.get(t.categoryId) ?? new Map<string, number>();
      m.set(t.subcategory, (m.get(t.subcategory) ?? 0) + 1);
      map.set(t.categoryId, m);
    }
    return map;
  }, [state]);

  const active = state.categories.filter((c) => !isArchived(c));
  const archived = state.categories.filter((c) => isArchived(c));

  // ── Mover transações ──
  // Move TODOS os lançamentos da categoria para outra do mesmo tipo
  // (UPDATE_TX por lançamento). Os valores planejados NÃO são movidos
  // (ver lib/categorias.ts). O item "Gráfico" ficou fora do menu: o
  // gráfico por categoria já existe na página Gráficos.
  const movingTxCount = moving
    ? state.transactions.filter((t) => t.categoryId === moving.id).length
    : 0;
  const moveTxOptions = moving
    ? state.categories.filter((c) => c.kind === moving.kind && c.id !== moving.id && !isArchived(c))
    : [];

  const openMove = (cat: Category) => {
    setMenuFor(null);
    const options = state.categories.filter(
      (c) => c.kind === cat.kind && c.id !== cat.id && !isArchived(c),
    );
    setMoveTxTarget(options[0]?.id ?? '');
    setMoving(cat);
  };

  const handleMoveTx = () => {
    if (!moving) return;
    const target = moveTxOptions.find((c) => c.id === moveTxTarget);
    if (!target) {
      toast({ title: 'Escolha a categoria que vai receber os lançamentos', kind: 'error' });
      return;
    }
    const moved = moveCategoryTransactions(state.transactions, moving.id, target.id).filter(
      (t, i) => t !== state.transactions[i],
    );
    for (const tx of moved) {
      dispatch({ type: 'UPDATE_TX', tx });
    }
    toast({
      title: 'Lançamentos movidos',
      description: `${moved.length} ${moved.length === 1 ? 'lançamento movido' : 'lançamentos movidos'} de ${moving.name} para ${target.name}.`,
      kind: 'success',
    });
    setMoving(null);
  };

  const tabCats = sortCategories(
    active.filter((c) => TAB_KINDS[tab].includes(c.kind)),
    sortMode,
    monthTotals,
  );
  const tabArchived = sortCategories(
    archived.filter((c) => TAB_KINDS[tab].includes(c.kind)),
    sortMode,
    monthTotals,
  );

  const openNew = () => {
    setForm(EMPTY_FORM);
    setEditing('new');
  };

  const openEdit = (cat: Category) => {
    setForm(toForm(cat));
    setEditing(cat);
  };

  const closeForm = () => setEditing(null);

  const handleSave = (e: FormEvent) => {
    e.preventDefault();
    const name = form.name.trim();
    if (!name) {
      toast({ title: 'Informe o nome da categoria', kind: 'error' });
      return;
    }
    const budget = Number(form.budget);
    const payload = {
      name,
      kind: form.kind,
      color: form.color,
      icon: form.icon,
      budgetMonthly: form.budget.trim() !== '' && Number.isFinite(budget) && budget > 0 ? budget : undefined,
    };
    if (editing && editing !== 'new') {
      // Preserva o `archived` ao editar (o formulário não o toca).
      dispatch({ type: 'UPDATE_CATEGORY', category: { ...editing, ...payload } });
      toast({ title: 'Categoria atualizada', description: name, kind: 'success' });
    } else {
      dispatch({ type: 'ADD_CATEGORY', category: payload });
      toast({ title: 'Categoria criada', description: name, kind: 'success' });
    }
    closeForm();
  };

  const handleArchiveToggle = (cat: Category) => {
    const archivedNow = isArchived(cat);
    dispatch({
      type: 'UPDATE_CATEGORY',
      category: { ...cat, archived: !archivedNow },
    });
    toast({
      title: archivedNow ? 'Categoria restaurada' : 'Categoria arquivada',
      description: archivedNow
        ? `${cat.name} volta a aparecer nas listas.`
        : `${cat.name} some das listas, sem apagar nada.`,
      kind: 'success',
    });
  };

  // ── Exclusão ──
  const deletingTxCount = deleting
    ? state.transactions.filter((t) => t.categoryId === deleting.id).length
    : 0;
  const deletingPlannedCount = deleting
    ? state.planned.filter((p) => p.categoryId === deleting.id).length
    : 0;
  const moveOptions = deleting
    ? state.categories.filter((c) => c.kind === deleting.kind && c.id !== deleting.id)
    : [];
  const defaultTarget = deleting
    ? moveOptions.find((c) => c.name === FALLBACK_NAMES[deleting.kind]) ?? moveOptions[0]
    : undefined;

  const openDelete = (cat: Category) => {
    const options = state.categories.filter((c) => c.kind === cat.kind && c.id !== cat.id);
    const fallback = options.find((c) => c.name === FALLBACK_NAMES[cat.kind]) ?? options[0];
    setMoveTarget(fallback?.id ?? '');
    setDeleting(cat);
  };

  const handleDelete = () => {
    if (!deleting) return;
    if (deletingTxCount > 0 || deletingPlannedCount > 0) {
      if (moveOptions.length === 0) {
        toast({ title: 'Não há outra categoria deste tipo para receber os lançamentos', kind: 'error' });
        return;
      }
      const target = moveOptions.find((c) => c.id === moveTarget) ?? defaultTarget;
      if (!target) {
        toast({ title: 'Escolha a categoria que vai receber os lançamentos', kind: 'error' });
        return;
      }
      for (const tx of state.transactions.filter((t) => t.categoryId === deleting.id)) {
        dispatch({ type: 'UPDATE_TX', tx: { ...tx, categoryId: target.id } });
      }
      for (const p of state.planned.filter((p) => p.categoryId === deleting.id)) {
        dispatch({ type: 'SET_PLANNED', cell: { ...p, categoryId: target.id } });
      }
      dispatch({ type: 'DELETE_CATEGORY', id: deleting.id });
      toast({
        title: 'Categoria excluída',
        description: `${deletingTxCount} ${deletingTxCount === 1 ? 'lançamento movido' : 'lançamentos movidos'} para ${target.name}.`,
        kind: 'success',
      });
    } else {
      dispatch({ type: 'DELETE_CATEGORY', id: deleting.id });
      toast({ title: 'Categoria excluída', description: deleting.name, kind: 'success' });
    }
    setDeleting(null);
  };

  const renderCategoryRow = (cat: Category) => {
    const Icon = categoryIcon(cat.icon);
    const total = monthTotals.get(cat.id) ?? 0;
    const isReceita = cat.kind === 'receita';
    const budget = cat.budgetMonthly;
    const pct = budget && budget > 0 ? (total / budget) * 100 : null;
    const subs = [...(subcats.get(cat.id)?.entries() ?? [])].sort((a, b) => b[1] - a[1]);
    return (
      <li key={cat.id} className="px-3 py-3">
        <div className="flex flex-wrap items-center gap-3">
          <span
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-white"
            style={{ backgroundColor: cat.color }}
            aria-hidden
          >
            <Icon className="h-4 w-4" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-slate-800 dark:text-zinc-100">
              {cat.name}
              {isArchived(cat) && (
                <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-500 dark:bg-zinc-800 dark:text-zinc-400">
                  Arquivada
                </span>
              )}
            </p>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-zinc-400">
              {isReceita ? 'Recebido no mês: ' : 'Gasto no mês: '}
              <Money
                value={total}
                className={`font-semibold ${isReceita ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500 dark:text-rose-400'}`}
              />
              {budget ? (
                <>
                  {' '}· Teto: <Money value={budget} className="font-semibold text-slate-700 dark:text-zinc-200" />
                </>
              ) : (
                ' · Sem teto mensal'
              )}
            </p>
          </div>
          <CategoryMenu
            cat={cat}
            open={menuFor === cat.id}
            onToggle={() => setMenuFor(menuFor === cat.id ? null : cat.id)}
            onClose={() => setMenuFor(null)}
            onMove={() => openMove(cat)}
            onEdit={() => {
              setMenuFor(null);
              openEdit(cat);
            }}
            onArchiveToggle={() => {
              setMenuFor(null);
              handleArchiveToggle(cat);
            }}
            onDelete={() => {
              setMenuFor(null);
              openDelete(cat);
            }}
          />
        </div>
        {pct !== null && (
          <div className="mt-2.5 pl-12">
            <ProgressBar value={pct} tone={pct > 100 ? 'red' : pct >= 80 ? 'amber' : 'green'} />
            <p className="mt-1 text-right text-xs text-slate-500 dark:text-zinc-400">
              {Math.round(pct)}% do teto mensal
            </p>
          </div>
        )}
        {subs.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5 pl-12">
            {subs.map(([name, count]) => (
              <span
                key={name}
                className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-zinc-800 dark:text-zinc-300"
                title={`${count} ${count === 1 ? 'lançamento' : 'lançamentos'} com esta subcategoria`}
              >
                {name} · {count}
              </span>
            ))}
          </div>
        )}
      </li>
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-800 dark:text-zinc-100">Categorias</h1>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-zinc-400">
            Organize as categorias, o teto mensal e as subcategorias em uso.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <MonthNav year={year} month={month} onChange={(y, m) => { setYear(y); setMonth(m); }} />
          <button type="button" onClick={openNew} className={btnPrimary}>
            <Plus className="h-4 w-4" /> Nova categoria
          </button>
        </div>
      </div>

      {active.length === 0 && archived.length === 0 ? (
        <Card>
          <EmptyState
            icon={Tags}
            title="Nenhuma categoria"
            description="Crie a primeira categoria para organizar receitas e despesas."
            actionLabel="Criar categoria"
            onAction={openNew}
          />
        </Card>
      ) : (
        <>
          {/* ── Abas + ordenação ── */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div
              role="tablist"
              aria-label="Filtrar categorias por tipo"
              className="flex rounded-xl border border-slate-200 bg-white p-1 dark:border-zinc-700 dark:bg-zinc-900"
            >
              {(Object.keys(TAB_LABELS) as CategoryTab[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  role="tab"
                  aria-selected={tab === t}
                  onClick={() => setTab(t)}
                  className={`rounded-lg px-3 py-2 text-sm font-semibold transition ${
                    tab === t
                      ? 'bg-accent text-white'
                      : 'text-slate-600 hover:bg-slate-100 dark:text-zinc-300 dark:hover:bg-zinc-800'
                  }`}
                >
                  {TAB_LABELS[t]}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white p-1 dark:border-zinc-700 dark:bg-zinc-900">
              <span className="px-2 text-xs font-semibold text-slate-500 dark:text-zinc-400">
                Ordenar:
              </span>
              {(
                [
                  { value: 'alfabetica', label: 'Alfabética' },
                  { value: 'valor', label: 'Por valor' },
                ] as const
              ).map((o) => (
                <button
                  key={o.value}
                  type="button"
                  onClick={() => setSortMode(o.value)}
                  aria-pressed={sortMode === o.value}
                  className={`rounded-lg px-3 py-2 text-sm font-semibold transition ${
                    sortMode === o.value
                      ? 'bg-accent text-white'
                      : 'text-slate-600 hover:bg-slate-100 dark:text-zinc-300 dark:hover:bg-zinc-800'
                  }`}
                >
                  {o.label}
                </button>
              ))}
            </div>
          </div>

          <Card className="p-4 sm:p-5">
            <h2 className="mb-3 text-sm font-bold text-slate-700 dark:text-zinc-200">
              {TAB_LABELS[tab]} · {tabCats.length} {tabCats.length === 1 ? 'categoria' : 'categorias'}
            </h2>
            {tabCats.length === 0 ? (
              <p className="py-2 text-sm text-slate-500 dark:text-zinc-400">
                Nenhuma categoria de {TAB_LABELS[tab].toLowerCase()} cadastrada.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100 rounded-xl border border-slate-100 dark:divide-zinc-800 dark:border-zinc-800">
                {tabCats.map(renderCategoryRow)}
              </ul>
            )}
          </Card>
        </>
      )}

      {tabArchived.length > 0 && (
        <Card className="p-4 sm:p-5">
          <h2 className="mb-1 text-sm font-bold text-slate-700 dark:text-zinc-200">
            Arquivadas · {tabArchived.length} {tabArchived.length === 1 ? 'categoria' : 'categorias'}
          </h2>
          <p className="mb-3 text-xs text-slate-500 dark:text-zinc-400">
            Escondidas das listas sem apagar nada — dá para restaurar quando quiser.
          </p>
          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-100 dark:divide-zinc-800 dark:border-zinc-800">
            {tabArchived.map(renderCategoryRow)}
          </ul>
        </Card>
      )}

      {/* ── Criar / editar ── */}
      <Modal
        open={editing !== null}
        onClose={closeForm}
        title={editing && editing !== 'new' ? 'Editar categoria' : 'Nova categoria'}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <label className="block">
            <span className={labelCls}>Nome</span>
            <input
              type="text"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="Ex.: Mercado, Assinaturas…"
              className={inputCls}
              autoFocus
            />
          </label>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <span className={labelCls}>Tipo</span>
              <AppSelect
                label="Tipo da categoria"
                value={form.kind}
                onChange={(v) => setForm({ ...form, kind: v as CategoryKind })}
                options={KIND_ORDER.map((k) => ({ value: k, label: KIND_LABELS[k] }))}
              />
            </div>
            <label className="block">
              <span className={labelCls}>Teto mensal (R$) — opcional</span>
              <input
                type="number"
                min="0"
                step="0.01"
                inputMode="decimal"
                value={form.budget}
                onChange={(e) => setForm({ ...form, budget: e.target.value })}
                placeholder="Sem teto"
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
          <div>
            <span className={labelCls}>Ícone</span>
            <AppSelect
              label="Ícone da categoria"
              value={form.icon}
              onChange={(v) => setForm({ ...form, icon: v })}
              options={ICON_OPTIONS.map((iconName) => {
                const Icon = categoryIcon(iconName);
                return { value: iconName, label: iconName, icon: <Icon className="h-4 w-4" /> };
              })}
            />
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <button type="button" onClick={closeForm} className={btnOutline}>
              Cancelar
            </button>
            <button type="submit" className={btnPrimary}>
              Salvar categoria
            </button>
          </div>
        </form>
      </Modal>

      {/* ── Excluir (move lançamentos p/ "Outros") ── */}
      <Modal open={deleting !== null} onClose={() => setDeleting(null)} title="Excluir categoria?">
        {deleting && (
          <div className="space-y-4">
            <p className="text-sm leading-relaxed text-slate-600 dark:text-zinc-300">
              A categoria <strong>{deleting.name}</strong> será excluída.
              {deletingTxCount > 0 || deletingPlannedCount > 0 ? (
                <>
                  {' '}Os lançamentos dela <strong>não são apagados</strong>: eles são movidos para outra
                  categoria do mesmo tipo, junto com os valores planejados.
                </>
              ) : (
                ' Ela não tem lançamentos nem valores planejados.'
              )}
            </p>
            {(deletingTxCount > 0 || deletingPlannedCount > 0) && (
              <ul className="divide-y divide-slate-100 rounded-xl border border-slate-100 text-sm dark:divide-zinc-800 dark:border-zinc-800">
                <li className="flex items-center justify-between px-3 py-2.5">
                  <span className="text-slate-600 dark:text-zinc-300">Lançamentos a mover</span>
                  <span className="font-semibold tabular-nums text-slate-800 dark:text-zinc-100">{deletingTxCount}</span>
                </li>
                <li className="flex items-center justify-between px-3 py-2.5">
                  <span className="text-slate-600 dark:text-zinc-300">Valores planejados a mover</span>
                  <span className="font-semibold tabular-nums text-slate-800 dark:text-zinc-100">{deletingPlannedCount}</span>
                </li>
              </ul>
            )}
            {(deletingTxCount > 0 || deletingPlannedCount > 0) && moveOptions.length > 0 && (
              <div>
                <span className={labelCls}>Mover para</span>
                <AppSelect
                  label="Categoria que vai receber os lançamentos"
                  value={moveTarget}
                  onChange={setMoveTarget}
                  options={moveOptions.map((c) => ({
                    value: c.id,
                    label: `${c.name}${c.name === FALLBACK_NAMES[deleting.kind] ? ' (Outros)' : ''}`,
                  }))}
                />
                <p className="mt-1.5 text-xs text-slate-500 dark:text-zinc-400">
                  Padrão: {FALLBACK_NAMES[deleting.kind]} — a categoria “Outros” deste tipo.
                </p>
              </div>
            )}
            {(deletingTxCount > 0 || deletingPlannedCount > 0) && moveOptions.length === 0 && (
              <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm leading-relaxed text-amber-700 dark:bg-amber-500/10 dark:text-amber-300">
                Não há outra categoria do tipo {KIND_LABELS[deleting.kind]} para receber os lançamentos. Crie uma
                antes de excluir esta.
              </p>
            )}
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button type="button" onClick={() => setDeleting(null)} className={btnOutline}>
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleDelete}
                disabled={(deletingTxCount > 0 || deletingPlannedCount > 0) && moveOptions.length === 0}
                className={`${btnDanger} disabled:cursor-not-allowed disabled:opacity-50`}
              >
                {deletingTxCount > 0 || deletingPlannedCount > 0 ? 'Mover e excluir' : 'Excluir categoria'}
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* ── Mover transações ── */}
      <Modal open={moving !== null} onClose={() => setMoving(null)} title="Mover transações">
        {moving && (
          <div className="space-y-4">
            <p className="text-sm leading-relaxed text-slate-600 dark:text-zinc-300">
              Mover <strong>todos os lançamentos</strong> de <strong>{moving.name}</strong> para
              outra categoria do mesmo tipo ({KIND_LABELS[moving.kind].toLowerCase()}). A categoria{' '}
              {moving.name} continua existindo — só os lançamentos mudam de lugar.
            </p>
            <ul className="divide-y divide-slate-100 rounded-xl border border-slate-100 text-sm dark:divide-zinc-800 dark:border-zinc-800">
              <li className="flex items-center justify-between px-3 py-2.5">
                <span className="text-slate-600 dark:text-zinc-300">Lançamentos a mover</span>
                <span className="font-semibold tabular-nums text-slate-800 dark:text-zinc-100">{movingTxCount}</span>
              </li>
            </ul>
            {moveTxOptions.length > 0 ? (
              <div>
                <span className={labelCls}>Mover para</span>
                <AppSelect
                  label="Categoria que vai receber os lançamentos"
                  value={moveTxTarget}
                  onChange={setMoveTxTarget}
                  options={moveTxOptions.map((c) => ({ value: c.id, label: c.name }))}
                />
                <p className="mt-1.5 text-xs text-slate-500 dark:text-zinc-400">
                  Só categorias do mesmo tipo aparecem aqui. Os valores planejados não são movidos.
                </p>
              </div>
            ) : (
              <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm leading-relaxed text-amber-700 dark:bg-amber-500/10 dark:text-amber-300">
                Não há outra categoria do tipo {KIND_LABELS[moving.kind]} para receber os lançamentos. Crie uma
                antes de mover.
              </p>
            )}
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button type="button" onClick={() => setMoving(null)} className={btnOutline}>
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleMoveTx}
                disabled={moveTxOptions.length === 0}
                className={`${btnPrimary} disabled:cursor-not-allowed disabled:opacity-50`}
              >
                Mover {movingTxCount} {movingTxCount === 1 ? 'lançamento' : 'lançamentos'}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

// ── Menu (•••) por categoria ──────────────────────────────────────────────
// Reúne as ações da linha (editar, arquivar/restaurar, excluir) mais
// "Mover transações". O item "Gráfico" ficou fora de propósito: o gráfico
// por categoria já existe na página Gráficos (métrica "Por categoria").

function CategoryMenu({
  cat,
  open,
  onToggle,
  onClose,
  onMove,
  onEdit,
  onArchiveToggle,
  onDelete,
}: {
  cat: Category;
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
  onMove: () => void;
  onEdit: () => void;
  onArchiveToggle: () => void;
  onDelete: () => void;
}) {
  const archived = (cat as Category & { archived?: boolean }).archived === true;
  const itemCls =
    'flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left text-sm font-medium text-slate-700 transition hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent dark:text-zinc-200 dark:hover:bg-zinc-800';
  return (
    <div className="relative shrink-0">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onToggle();
        }}
        title={`Opções de ${cat.name}`}
        aria-label={`Opções da categoria ${cat.name}`}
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
            className="absolute right-0 top-full z-20 mt-1 w-56 overflow-hidden rounded-2xl border border-slate-200 bg-white py-1 shadow-xl dark:border-zinc-700 dark:bg-zinc-900 dark:shadow-black/60"
          >
            <button type="button" role="menuitem" onClick={onMove} className={itemCls}>
              <ArrowRightLeft className="h-4 w-4 text-slate-400" /> Mover transações
            </button>
            <button type="button" role="menuitem" onClick={onEdit} className={itemCls}>
              <Pencil className="h-4 w-4 text-slate-400" /> Editar
            </button>
            <button type="button" role="menuitem" onClick={onArchiveToggle} className={itemCls}>
              {archived ? (
                <ArchiveRestore className="h-4 w-4 text-slate-400" />
              ) : (
                <Archive className="h-4 w-4 text-slate-400" />
              )}
              {archived ? 'Restaurar' : 'Arquivar'}
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={onDelete}
              className={`${itemCls} text-rose-600 dark:text-rose-400`}
            >
              <Trash2 className="h-4 w-4" /> Excluir
            </button>
          </div>
        </>
      )}
    </div>
  );
}
