import { useRef, useState, type FormEvent } from 'react';
import {
  Cloud,
  CloudOff,
  Database,
  Download,
  Pencil,
  Plus,
  Tags,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import { useApp, transactionsToCSV } from '../store/AppContext';
import { formatBRL } from '../lib/format';
import { categoryIcon, ICON_OPTIONS } from '../lib/icons';
import { CATEGORY_COLORS } from '../data/seed-categories';
import { exportJSON, importJSON } from '../lib/storage';
import { isSupabaseConfigured } from '../lib/supabase';
import type { Category, CategoryKind } from '../types';
import { Money } from '../components/ui/Money';
import { Card } from '../components/ui/Card';
import { Modal } from '../components/ui/Modal';

const inputCls =
  'w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 shadow-sm outline-none transition focus:border-emerald-500 focus-visible:ring-2 focus-visible:ring-emerald-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100';

const labelCls = 'mb-1 block text-xs font-medium text-slate-500 dark:text-zinc-400';

const btnPrimary =
  'inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500';

const btnOutline =
  'inline-flex items-center gap-2 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-600 transition hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800';

const btnDanger =
  'inline-flex items-center gap-2 rounded-xl bg-rose-500 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-rose-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500';

const KIND_LABELS: Record<CategoryKind, string> = {
  receita: 'Receita',
  fixa: 'Despesa fixa',
  cartao: 'Cartão',
  eventual: 'Despesa eventual',
};

const KIND_ORDER: CategoryKind[] = ['receita', 'fixa', 'cartao', 'eventual'];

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

function SectionTitle({ icon: Icon, title, description }: { icon: typeof Users; title: string; description?: string }) {
  return (
    <div className="flex items-start gap-3">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-400">
        <Icon className="h-5 w-5" />
      </span>
      <div>
        <h2 className="text-base font-bold text-slate-800 dark:text-zinc-100">{title}</h2>
        {description && <p className="mt-0.5 text-sm text-slate-500 dark:text-zinc-400">{description}</p>}
      </div>
    </div>
  );
}

export function Config() {
  const { state, dispatch, toast } = useApp();
  const fileInputRef = useRef<HTMLInputElement>(null);

  // ── Família ──
  const [householdName, setHouseholdName] = useState(state.householdName);
  const [euName, setEuName] = useState(state.memberNames.eu);
  const [conjugeName, setConjugeName] = useState(state.memberNames.conjuge);
  const [openingBalance, setOpeningBalance] = useState(state.openingBalance.toString());

  // ── Categorias ──
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [newCatName, setNewCatName] = useState('');
  const [newCatKind, setNewCatKind] = useState<CategoryKind>('eventual');
  const [newCatColor, setNewCatColor] = useState(CATEGORY_COLORS[0] ?? '#10b981');
  const [newCatIcon, setNewCatIcon] = useState(ICON_OPTIONS[0] ?? 'Tag');
  const [confirmReset, setConfirmReset] = useState(false);

  const supabaseConfigured = isSupabaseConfigured();

  const handleSaveHousehold = (e: FormEvent) => {
    e.preventDefault();
    const balance = Number(openingBalance);
    if (!Number.isFinite(balance)) {
      toast({ title: 'Informe um saldo inicial válido', kind: 'error' });
      return;
    }
    dispatch({
      type: 'SET_HOUSEHOLD',
      name: householdName.trim() || 'Nossa Família',
      eu: euName.trim() || 'Eu',
      conjuge: conjugeName.trim() || 'Cônjuge',
    });
    dispatch({ type: 'SET_OPENING_BALANCE', value: balance });
    toast({ title: 'Dados da família salvos', kind: 'success' });
  };

  const handleBudgetChange = (cat: Category, raw: string) => {
    const value = Number(raw);
    dispatch({
      type: 'UPDATE_CATEGORY',
      category: { ...cat, budgetMonthly: raw === '' || !Number.isFinite(value) ? undefined : value },
    });
  };

  const handleRenameSave = (cat: Category) => {
    const name = renameValue.trim();
    if (!name) {
      toast({ title: 'Informe um nome para a categoria', kind: 'error' });
      return;
    }
    dispatch({ type: 'UPDATE_CATEGORY', category: { ...cat, name } });
    toast({ title: 'Categoria renomeada', description: name, kind: 'success' });
    setRenamingId(null);
  };

  const handleDeleteCategory = (cat: Category) => {
    if (
      !window.confirm(
        `Excluir a categoria "${cat.name}"? Os lançamentos e valores planejados dessa categoria também serão removidos.`,
      )
    )
      return;
    dispatch({ type: 'DELETE_CATEGORY', id: cat.id });
    toast({ title: 'Categoria excluída', description: cat.name, kind: 'success' });
  };

  const handleAddCategory = (e: FormEvent) => {
    e.preventDefault();
    const name = newCatName.trim();
    if (!name) {
      toast({ title: 'Informe o nome da nova categoria', kind: 'error' });
      return;
    }
    dispatch({
      type: 'ADD_CATEGORY',
      category: { name, kind: newCatKind, color: newCatColor, icon: newCatIcon },
    });
    toast({ title: 'Categoria adicionada', description: name, kind: 'success' });
    setNewCatName('');
  };

  const handleExportCSV = () => {
    downloadFile('orcamento-familiar.csv', transactionsToCSV(state), 'text/csv;charset=utf-8');
    toast({ title: 'CSV exportado', description: `${state.transactions.length} lançamentos`, kind: 'success' });
  };

  const handleExportJSON = () => {
    downloadFile('orcamento-familiar-backup.json', exportJSON(state), 'application/json');
    toast({ title: 'Backup JSON exportado', kind: 'success' });
  };

  const handleImportFile = async (file: File) => {
    try {
      const raw = await file.text();
      const imported = importJSON(raw);
      dispatch({ type: 'REPLACE_STATE', state: imported });
      toast({ title: 'Backup importado com sucesso', description: `${imported.transactions.length} lançamentos restaurados`, kind: 'success' });
    } catch {
      toast({ title: 'Arquivo de backup inválido', description: 'Selecione um backup JSON gerado pelo app.', kind: 'error' });
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleResetAll = () => {
    if (
      !window.confirm(
        'Apagar TODOS os dados? Lançamentos, cartões, metas e valores planejados serão removidos. Essa ação não pode ser desfeita.',
      )
    )
      return;
    dispatch({ type: 'RESET_ALL' });
    toast({ title: 'Todos os dados foram apagados', kind: 'success' });
    setConfirmReset(false);
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold text-slate-800 dark:text-zinc-100">Configurações</h1>
        <p className="mt-0.5 text-sm text-slate-500 dark:text-zinc-400">
          Família, categorias, dados e sincronização do orçamento.
        </p>
      </div>

      {/* (a) Família */}
      <Card className="space-y-4 p-4 sm:p-5">
        <SectionTitle icon={Users} title="Família" description="Nomes exibidos no app e saldo acumulado anterior." />
        <form onSubmit={handleSaveHousehold} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="block">
              <span className={labelCls}>Nome da família</span>
              <input
                type="text"
                value={householdName}
                onChange={(e) => setHouseholdName(e.target.value)}
                className={inputCls}
              />
            </label>
            <label className="block">
              <span className={labelCls}>Nome “Eu”</span>
              <input
                type="text"
                value={euName}
                onChange={(e) => setEuName(e.target.value)}
                className={inputCls}
              />
            </label>
            <label className="block">
              <span className={labelCls}>Nome “Cônjuge”</span>
              <input
                type="text"
                value={conjugeName}
                onChange={(e) => setConjugeName(e.target.value)}
                className={inputCls}
              />
            </label>
          </div>
          <label className="block max-w-sm">
            <span className={labelCls}>Saldo inicial / acumulado anterior (R$)</span>
            <input
              type="number"
              step="0.01"
              inputMode="decimal"
              value={openingBalance}
              onChange={(e) => setOpeningBalance(e.target.value)}
              className={inputCls}
            />
            <span className="mt-1 block text-xs text-slate-500 dark:text-zinc-400">
              Saldo atual: <Money value={state.openingBalance} className="font-semibold" /> · é o ponto de partida do
              fluxo de caixa acumulado.
            </span>
          </label>
          <button type="submit" className={btnPrimary}>
            Salvar dados da família
          </button>
        </form>
      </Card>

      {/* (b) Categorias */}
      <Card className="space-y-5 p-4 sm:p-5">
        <SectionTitle
          icon={Tags}
          title="Categorias"
          description="Renomeie, exclua ou ajuste o teto mensal de cada categoria. O teto mensal é o valor planejado para a categoria em cada mês."
        />
        {KIND_ORDER.map((kind) => {
          const cats = state.categories.filter((c) => c.kind === kind);
          if (cats.length === 0) return null;
          return (
            <div key={kind}>
              <h3 className="mb-2 text-sm font-semibold text-slate-700 dark:text-zinc-200">
                {KIND_LABELS[kind]} · {cats.length} {cats.length === 1 ? 'categoria' : 'categorias'}
              </h3>
              <ul className="divide-y divide-slate-100 rounded-xl border border-slate-100 dark:divide-zinc-800 dark:border-zinc-800">
                {cats.map((cat) => {
                  const Icon = categoryIcon(cat.icon);
                  const renaming = renamingId === cat.id;
                  return (
                    <li key={cat.id} className="flex flex-wrap items-center gap-3 px-3 py-2.5">
                      <span
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-white"
                        style={{ backgroundColor: cat.color }}
                        aria-hidden
                      >
                        <Icon className="h-4 w-4" />
                      </span>
                      {renaming ? (
                        <span className="flex min-w-0 flex-1 items-center gap-2">
                          <input
                            type="text"
                            value={renameValue}
                            onChange={(e) => setRenameValue(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') handleRenameSave(cat);
                              if (e.key === 'Escape') setRenamingId(null);
                            }}
                            className={`${inputCls} min-w-0 flex-1`}
                            autoFocus
                            aria-label={`Novo nome para ${cat.name}`}
                          />
                          <button
                            type="button"
                            onClick={() => handleRenameSave(cat)}
                            className="rounded-lg bg-emerald-500 px-3 py-2 text-xs font-semibold text-white transition hover:bg-emerald-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                          >
                            Salvar
                          </button>
                          <button
                            type="button"
                            onClick={() => setRenamingId(null)}
                            className="rounded-lg px-3 py-2 text-xs font-semibold text-slate-500 transition hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 dark:text-zinc-400 dark:hover:bg-zinc-800"
                          >
                            Cancelar
                          </button>
                        </span>
                      ) : (
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium text-slate-800 dark:text-zinc-100">
                            {cat.name}
                          </span>
                          <span className="block text-xs text-slate-500 dark:text-zinc-400">
                            Teto mensal:{' '}
                            {cat.budgetMonthly ? formatBRL(cat.budgetMonthly) : 'não definido'}
                          </span>
                        </span>
                      )}
                      <label className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-zinc-400">
                        Teto (R$)
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          inputMode="decimal"
                          value={cat.budgetMonthly ?? ''}
                          onChange={(e) => handleBudgetChange(cat, e.target.value)}
                          placeholder="—"
                          aria-label={`Teto mensal de ${cat.name}`}
                          className="w-28 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-sm text-slate-800 shadow-sm outline-none transition focus:border-emerald-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                        />
                      </label>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setRenamingId(cat.id);
                            setRenameValue(cat.name);
                          }}
                          title="Renomear categoria"
                          aria-label={`Renomear categoria ${cat.name}`}
                          className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteCategory(cat)}
                          title="Excluir categoria"
                          aria-label={`Excluir categoria ${cat.name}`}
                          className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-rose-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 dark:hover:bg-zinc-800"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}

        <form onSubmit={handleAddCategory} className="space-y-3 rounded-xl bg-slate-50 p-4 dark:bg-zinc-800/60">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-zinc-200">
            <Plus className="h-4 w-4" /> Adicionar nova categoria
          </h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block">
              <span className={labelCls}>Nome</span>
              <input
                type="text"
                value={newCatName}
                onChange={(e) => setNewCatName(e.target.value)}
                placeholder="Ex.: Mercado, Assinaturas…"
                className={inputCls}
              />
            </label>
            <label className="block">
              <span className={labelCls}>Tipo</span>
              <select
                value={newCatKind}
                onChange={(e) => setNewCatKind(e.target.value as CategoryKind)}
                className={inputCls}
              >
                {KIND_ORDER.map((k) => (
                  <option key={k} value={k}>
                    {KIND_LABELS[k]}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <fieldset>
              <legend className={labelCls}>Cor</legend>
              <div className="flex flex-wrap gap-2">
                {CATEGORY_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setNewCatColor(c)}
                    aria-label={`Cor ${c}`}
                    aria-pressed={newCatColor === c}
                    className={`h-7 w-7 rounded-full transition focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-zinc-900 ${
                      newCatColor === c ? 'ring-2 ring-slate-800 ring-offset-2 dark:ring-zinc-100' : ''
                    }`}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
            </fieldset>
            <label className="block">
              <span className={labelCls}>Ícone</span>
              <select
                value={newCatIcon}
                onChange={(e) => setNewCatIcon(e.target.value)}
                className={inputCls}
              >
                {ICON_OPTIONS.map((iconName) => (
                  <option key={iconName} value={iconName}>
                    {iconName}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <button type="submit" className={btnPrimary}>
            Adicionar categoria
          </button>
        </form>
      </Card>

      {/* (c) Dados */}
      <Card className="space-y-4 p-4 sm:p-5">
        <SectionTitle
          icon={Database}
          title="Dados"
          description="Exporte seus lançamentos e faça backup completo, ou restaure um backup anterior."
        />
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={handleExportCSV} className={btnOutline}>
            <Download className="h-4 w-4" /> Exportar CSV
          </button>
          <button type="button" onClick={handleExportJSON} className={btnOutline}>
            <Download className="h-4 w-4" /> Exportar backup JSON
          </button>
          <button type="button" onClick={() => fileInputRef.current?.click()} className={btnOutline}>
            <Upload className="h-4 w-4" /> Importar backup JSON
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            aria-label="Escolher arquivo de backup JSON"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void handleImportFile(file);
            }}
          />
        </div>
        <p className="text-xs text-slate-500 dark:text-zinc-400">
          O CSV contém {state.transactions.length} {state.transactions.length === 1 ? 'lançamento' : 'lançamentos'} e é
          salvo como <code className="rounded bg-slate-100 px-1 py-0.5 dark:bg-zinc-800">orcamento-familiar.csv</code>.
          O backup JSON restaura todos os dados do app.
        </p>
        <div className="border-t border-slate-100 pt-4 dark:border-zinc-800">
          <button type="button" onClick={() => setConfirmReset(true)} className={btnDanger}>
            <Trash2 className="h-4 w-4" /> Apagar todos os dados
          </button>
        </div>
      </Card>

      {/* (d) Sincronização */}
      <Card className="space-y-3 p-4 sm:p-5">
        <SectionTitle
          icon={supabaseConfigured ? Cloud : CloudOff}
          title="Sincronização"
          description="Como os dados da família são guardados e compartilhados."
        />
        {supabaseConfigured ? (
          <p className="rounded-xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
            Supabase conectado (sincronização em nuvem disponível)
          </p>
        ) : (
          <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm leading-relaxed text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">
            Modo local (localStorage) — configure VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY no .env para sincronizar
            o casal (ver README)
          </p>
        )}
      </Card>

      {/* Confirmação de apagar tudo */}
      <Modal open={confirmReset} onClose={() => setConfirmReset(false)} title="Apagar todos os dados?">
        <p className="text-sm leading-relaxed text-slate-600 dark:text-zinc-300">
          Isso remove <strong>todos</strong> os lançamentos, cartões, metas e valores planejados. As categorias
          voltam para a estrutura inicial. Essa ação não pode ser desfeita — exporte um backup JSON antes, se quiser
          guardar uma cópia.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={() => setConfirmReset(false)} className={btnOutline}>
            Cancelar
          </button>
          <button type="button" onClick={handleResetAll} className={btnDanger}>
            Apagar tudo
          </button>
        </div>
      </Modal>
    </div>
  );
}
