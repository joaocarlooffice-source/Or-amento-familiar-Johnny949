import { useRef, useState, type FormEvent } from 'react';
import QRCode from 'qrcode';
import {
  AlertTriangle,
  Calculator,
  Check,
  CheckCircle2,
  Copy,
  Database,
  Download,
  GitBranch,
  LayoutDashboard,
  Lock,
  Moon,
  Palette,
  Pencil,
  Plus,
  QrCode,
  RefreshCw,
  Settings,
  Share2,
  Smartphone,
  Sun,
  Tags,
  Trash2,
  TrendingUp,
  Upload,
  Users,
  Zap,
} from 'lucide-react';
import { useApp, transactionsToCSV, type InterfaceMode, type ThemeMode } from '../store/AppContext';
import { ACCENTS, NEON_ACCENTS } from '../lib/theme';
import type { ResumoChartColors } from '../lib/resumo-chart';
import { useGithubSync } from '../lib/github-sync-contract';
import {
  buildConfigLink,
  copyTextToClipboard,
  parseConfigLink,
} from '../lib/github-config-share';
import { formatBRL } from '../lib/format';
import { categoryIcon, ICON_OPTIONS } from '../lib/icons';
import { CATEGORY_COLORS } from '../data/seed-categories';
import { exportJSON, importJSON } from '../lib/storage';
import { buildShareFile, mergeStates, parseShareFile, type ParsedShare } from '../lib/share';
import type { Category, CategoryKind } from '../types';
import { Money } from '../components/ui/Money';
import { Card } from '../components/ui/Card';
import { Modal } from '../components/ui/Modal';
import {
  loadCalculatorEnabled,
  saveCalculatorEnabled,
} from '../components/ui/AmountCalculator';
import { GitHubSetupForm, useGithubSetupForm } from '../components/GitHubSetupForm';
import { SyncStatusPill } from '../components/SyncStatusPill';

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
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent">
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
  const { state, dispatch, toast, themeMode, setThemeMode, interfaceMode, setInterfaceMode, accent, setAccent, chartColors, setChartColors, setPage } = useApp();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const shareFileInputRef = useRef<HTMLInputElement>(null);
  const [sharePreview, setSharePreview] = useState<ParsedShare | null>(null);

  // ── Calculadora embutida no campo Valor ──
  const [calculatorEnabled, setCalculatorEnabled] = useState(loadCalculatorEnabled);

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

  // ── Conexão com GitHub ──
  const { syncStatus, syncError, githubConfig, githubRepoPrivate, syncNow } = useGithubSync();
  const githubForm = useGithubSetupForm({
    owner: githubConfig?.owner ?? '',
    repo: githubConfig?.repo ?? '',
    branch: githubConfig?.branch ?? 'main',
  });
  const [includeToken, setIncludeToken] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [qrLink, setQrLink] = useState('');
  const [qrBusy, setQrBusy] = useState(false);
  const [pasteText, setPasteText] = useState('');

  const buildShareLink = () => {
    if (!githubForm.owner.trim() || !githubForm.repo.trim()) return null;
    return buildConfigLink(
      {
        owner: githubForm.owner,
        repo: githubForm.repo,
        branch: githubForm.branch,
        token: githubForm.token,
      },
      includeToken,
    );
  };

  const handleCopyConfig = async () => {
    const link = buildShareLink();
    if (!link) {
      toast({ title: 'Preencha o usuário e o repositório acima', kind: 'error' });
      return;
    }
    const ok = await copyTextToClipboard(link);
    if (!ok) {
      toast({ title: 'Não foi possível copiar', description: 'Copie o link manualmente pelo QR abaixo.', kind: 'error' });
      return;
    }
    toast({
      title: includeToken && githubForm.token.trim() ? 'Link copiado — ele contém o token' : 'Link da configuração copiado (sem o token)',
      description:
        includeToken && githubForm.token.trim()
          ? 'Envie só por canal privado (WhatsApp direto) e revogue o token se vazar.'
          : 'No outro aparelho, o token (PAT) terá que ser digitado no campo próprio.',
      kind: 'success',
    });
  };

  const handleShowQR = async () => {
    const link = buildShareLink();
    if (!link) {
      toast({ title: 'Preencha o usuário e o repositório acima', kind: 'error' });
      return;
    }
    setQrBusy(true);
    try {
      const dataUrl = await QRCode.toDataURL(link, { width: 220, margin: 1 });
      setQrDataUrl(dataUrl);
      setQrLink(link);
    } catch {
      toast({ title: 'Não foi possível gerar o QR Code', kind: 'error' });
    } finally {
      setQrBusy(false);
    }
  };

  const handleApplyPaste = () => {
    try {
      const parsed = parseConfigLink(pasteText);
      githubForm.applyConfig(parsed);
      setPasteText('');
      if (parsed.token) {
        toast({ title: 'Configuração aplicada', description: `${parsed.owner}/${parsed.repo} · token incluído`, kind: 'success' });
      } else {
        toast({
          title: 'Configuração aplicada — falta o token',
          description: `${parsed.owner}/${parsed.repo}. O texto não trouxe o token: digite o PAT no campo acima e salve.`,
          kind: 'info',
        });
      }
    } catch (err) {
      toast({
        title: 'Não entendi essa configuração',
        description: err instanceof Error ? err.message : 'Cole o link, o JSON ou "usuário/repositório".',
        kind: 'error',
      });
    }
  };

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

  // ── Arquivo compartilhável do orçamento (.orcamento.json) ──
  const handleGenerateShare = () => {
    const file = buildShareFile(state);
    downloadFile(file.filename, file.content, 'application/json');
    toast({
      title: 'Arquivo do orçamento gerado',
      description: `${file.summary.transactions} lançamentos · ${file.summary.categories} categorias · ${file.summary.cards} cartões · ${file.summary.goals} metas`,
      kind: 'success',
    });
  };

  const handleShareFile = async () => {
    const file = buildShareFile(state);
    const shareFile = new File([file.content], file.filename, { type: 'application/json' });
    const nav = navigator as Navigator & { canShare?: (data: ShareData) => boolean; share?: (data: ShareData) => Promise<void> };
    try {
      if (typeof nav.canShare === 'function' && typeof nav.share === 'function' && nav.canShare({ files: [shareFile] })) {
        await nav.share({
          files: [shareFile],
          title: `Orçamento Familiar — ${state.householdName}`,
          text: 'Segue nosso orçamento familiar. Abra o app e importe o arquivo em Configurações → Compartilhar com a família.',
        });
        toast({ title: 'Arquivo enviado para compartilhar', kind: 'success' });
        return;
      }
    } catch {
      // Usuário cancelou o compartilhamento — não é erro, não faz nada.
      return;
    }
    // Sem Web Share (navegador/desktop): baixa o arquivo para enviar manualmente.
    downloadFile(file.filename, file.content, 'application/json');
    toast({
      title: 'Arquivo baixado — envie por WhatsApp ou e-mail',
      description: 'Este aparelho não abre o menu de compartilhar com arquivo; o download foi feito para você enviar manualmente.',
      kind: 'info',
    });
  };

  const handleImportShareFile = async (file: File) => {
    try {
      const raw = await file.text();
      setSharePreview(parseShareFile(raw));
    } catch (err) {
      toast({
        title: 'Arquivo inválido',
        description: err instanceof Error ? err.message : 'Selecione um arquivo .orcamento.json gerado pelo app.',
        kind: 'error',
      });
    } finally {
      if (shareFileInputRef.current) shareFileInputRef.current.value = '';
    }
  };

  const handleShareReplace = () => {
    if (!sharePreview) return;
    dispatch({ type: 'REPLACE_STATE', state: sharePreview.state });
    toast({
      title: 'Orçamento substituído pelo arquivo',
      description: `${sharePreview.summary.transactions} lançamentos importados de ${sharePreview.householdName}`,
      kind: 'success',
    });
    setSharePreview(null);
  };

  const handleShareMerge = () => {
    if (!sharePreview) return;
    const merged = mergeStates(state, sharePreview.state);
    const addedTx = merged.transactions.length - state.transactions.length;
    const addedCards = merged.cards.length - state.cards.length;
    const addedGoals = merged.goals.length - state.goals.length;
    dispatch({ type: 'MERGE_STATE', state: sharePreview.state });
    toast({
      title: 'Arquivo mesclado com seus dados',
      description: `${addedTx} lançamentos, ${addedCards} cartões e ${addedGoals} metas novos — nada foi duplicado nem apagado.`,
      kind: 'success',
    });
    setSharePreview(null);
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

      {/* (a0) Tema e cores */}
      <Card className="space-y-4 p-4 sm:p-5">
        <SectionTitle
          icon={Palette}
          title="Tema e cores"
          description="Escolha o modo claro, escuro, automático ou o Pretão fluorescente, e a cor de destaque do app. A mudança é imediata e vale para este aparelho."
        />
        <div>
          <h3 className="mb-2 text-sm font-semibold text-slate-700 dark:text-zinc-200">Modo</h3>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Modo de tema">
            {(
              [
                { id: 'claro', label: 'Claro', icon: Sun },
                { id: 'escuro', label: 'Escuro', icon: Moon },
                { id: 'sistema', label: 'Sistema', icon: Settings },
                { id: 'pretao', label: 'Pretão fluorescente', icon: Zap },
              ] as { id: ThemeMode; label: string; icon: typeof Sun }[]
            ).map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setThemeMode(id)}
                aria-pressed={themeMode === id}
                className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                  themeMode === id
                    ? 'border-accent-tint bg-accent-soft text-accent-deep'
                    : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800'
                }`}
              >
                <Icon className="h-4 w-4" /> {label}
              </button>
            ))}
          </div>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-zinc-400">
            {themeMode === 'sistema'
              ? 'Segue o modo do aparelho automaticamente (claro de dia, escuro à noite).'
              : themeMode === 'escuro'
                ? 'Modo escuro ativo neste aparelho.'
                : themeMode === 'pretao'
                  ? 'Pretão fluorescente: fundo preto total e a cor de destaque em neon. Troque a cor abaixo para mudar o fluorescente — o resto continua escuro.'
                  : 'Modo claro ativo neste aparelho.'}
          </p>
        </div>
        <div>
          <h3 className="mb-2 text-sm font-semibold text-slate-700 dark:text-zinc-200">Cor de destaque</h3>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6" role="group" aria-label="Cor de destaque">
            {ACCENTS.map((a) => {
              const selected = accent === a.id;
              // No pretão a cor é renderizada como neon — a bolinha mostra o
              // fluorescente que vai valer, não o tom normal.
              const preview = themeMode === 'pretao' ? NEON_ACCENTS[a.id].main : a.main;
              return (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => setAccent(a.id)}
                  aria-pressed={selected}
                  title={a.name}
                  className={`flex flex-col items-center gap-1.5 rounded-xl border px-2 py-3 transition focus:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                    selected
                      ? 'border-accent-tint bg-accent-soft'
                      : 'border-slate-200 hover:bg-slate-50 dark:border-zinc-700 dark:hover:bg-zinc-800'
                  }`}
                >
                  <span
                    className={`flex h-9 w-9 items-center justify-center rounded-full ${
                      themeMode === 'pretao' ? 'text-black' : 'text-white'
                    } ${selected ? 'ring-2 ring-slate-800 ring-offset-2 dark:ring-zinc-100' : ''}`}
                    style={{ backgroundColor: preview }}
                    aria-hidden
                  >
                    {selected && <Check className="h-4 w-4" strokeWidth={3} />}
                  </span>
                  <span className={`text-xs font-medium ${selected ? 'text-accent' : 'text-slate-600 dark:text-zinc-300'}`}>
                    {a.name}
                  </span>
                </button>
              );
            })}
          </div>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-zinc-400">
            12 cores — a escolhida tinge botões, menus, gráficos e destaques em tons derivados dela. Receitas
            continuam verdes e despesas rosas.
            {themeMode === 'pretao' &&
              ' No Pretão fluorescente a cor vira neon sobre o fundo preto — troque a cor e o fluorescente muda na hora.'}
          </p>
        </div>
        <div className="border-t border-slate-100 pt-4 dark:border-zinc-800">
          <button
            type="button"
            role="switch"
            aria-checked={calculatorEnabled}
            onClick={() => {
              const next = !calculatorEnabled;
              setCalculatorEnabled(next);
              saveCalculatorEnabled(next);
            }}
            className="flex w-full items-center justify-between gap-3 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded-lg"
          >
            <span className="flex min-w-0 items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent">
                <Calculator className="h-5 w-5" />
              </span>
              <span>
                <span className="block text-sm font-semibold text-slate-700 dark:text-zinc-200">
                  Calculadora ao digitar o valor
                </span>
                <span className="mt-0.5 block text-xs leading-relaxed text-slate-500 dark:text-zinc-400">
                  Ligada: tocar no campo Valor abre o teclado de calculadora (também vale para encargos e
                  desconto). Desligada: o campo volta a ser digitação normal com o teclado do celular.
                </span>
              </span>
            </span>
            <span
              className={`relative h-7 w-12 shrink-0 rounded-full transition-colors duration-200 ${
                calculatorEnabled ? 'bg-accent' : 'bg-slate-200 dark:bg-zinc-700'
              }`}
              aria-hidden
            >
              <span
                className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all duration-200 ${
                  calculatorEnabled ? 'left-[22px]' : 'left-[2px]'
                }`}
              />
            </span>
          </button>
        </div>
      </Card>

      {/* (a0a) Modo de interface: Simples ou Completo */}
      <Card className="space-y-4 p-4 sm:p-5">
        <SectionTitle
          icon={Smartphone}
          title="Modo de interface"
          description="Simples: só o essencial — resumo do mês, receitas, despesas e lançamentos, com letras e botões maiores e um formulário curtinho. Completo: o app como é hoje, com gráficos, metas, calendário e todas as opções. A escolha vale para este aparelho."
        />
        <div className="grid gap-2 sm:grid-cols-2" role="group" aria-label="Modo de interface">
          {(
            [
              {
                id: 'simples',
                label: 'Simples',
                desc: 'Só o essencial, letras maiores e formulário curto.',
                icon: Smartphone,
              },
              {
                id: 'completo',
                label: 'Completo',
                desc: 'Tudo como é hoje: gráficos, metas e opções avançadas.',
                icon: LayoutDashboard,
              },
            ] as { id: InterfaceMode; label: string; desc: string; icon: typeof Smartphone }[]
          ).map(({ id, label, desc, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setInterfaceMode(id)}
              aria-pressed={interfaceMode === id}
              className={`flex items-start gap-3 rounded-xl border px-4 py-3.5 text-left transition focus:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                interfaceMode === id
                  ? 'border-accent-tint bg-accent-soft'
                  : 'border-slate-200 hover:bg-slate-50 dark:border-zinc-700 dark:hover:bg-zinc-800'
              }`}
            >
              <span
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                  interfaceMode === id ? 'bg-accent text-white' : 'bg-slate-100 text-slate-500 dark:bg-zinc-800 dark:text-zinc-400'
                }`}
              >
                <Icon className="h-5 w-5" />
              </span>
              <span className="min-w-0">
                <span
                  className={`flex items-center gap-1.5 text-sm font-semibold ${
                    interfaceMode === id ? 'text-accent' : 'text-slate-700 dark:text-zinc-200'
                  }`}
                >
                  {label}
                  {interfaceMode === id && <Check className="h-4 w-4" strokeWidth={3} />}
                </span>
                <span className="mt-0.5 block text-xs leading-relaxed text-slate-500 dark:text-zinc-400">
                  {desc}
                </span>
              </span>
            </button>
          ))}
        </div>
        <p className="text-xs text-slate-500 dark:text-zinc-400">
          {interfaceMode === 'simples'
            ? 'Modo Simples ativo: o menu mostra só Resumo, Receitas, Despesas e Lançamentos. Para voltar ao modo completo, use o item “Modo completo” no fim do menu ou esta mesma opção aqui.'
            : 'Modo Completo ativo: nada muda no app.'}
        </p>
      </Card>

      {/* (a0b) Gráfico do Resumo */}
      <Card className="space-y-4 p-4 sm:p-5">
        <SectionTitle
          icon={TrendingUp}
          title="Gráfico do Resumo"
          description="Cores do gráfico de evolução da tela inicial (Resumo). A mudança é imediata e vale para este aparelho."
        />
        <div>
          <h3 className="mb-2 text-sm font-semibold text-slate-700 dark:text-zinc-200">Cores do gráfico</h3>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Cores do gráfico do resumo">
            {(
              [
                {
                  id: 'tema',
                  label: 'Seguir o tema',
                  dots: ['#10b981', '#f472b6'],
                },
                {
                  id: 'neon',
                  label: 'Neon — vermelho e verde',
                  dots: ['#00e676', '#ff1744'],
                },
              ] as { id: ResumoChartColors; label: string; dots: string[] }[]
            ).map(({ id, label, dots }) => (
              <button
                key={id}
                type="button"
                onClick={() => setChartColors(id)}
                aria-pressed={chartColors === id}
                className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                  chartColors === id
                    ? 'border-accent-tint bg-accent-soft text-accent-deep'
                    : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800'
                }`}
              >
                <span className="flex items-center gap-1" aria-hidden>
                  {dots.map((color) => (
                    <span key={color} className="h-3.5 w-3.5 rounded-full" style={{ backgroundColor: color }} />
                  ))}
                </span>
                {label}
              </button>
            ))}
          </div>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-zinc-400">
            {chartColors === 'tema'
              ? 'O gráfico usa as cores do tema vigente (receitas verdes, despesas rosas, saldo na cor de destaque).'
              : 'O gráfico usa vermelho vivo para despesas e verde vivo para receitas, em qualquer tema.'}{' '}
            A escolha vale para o gráfico do Resumo em todos os tipos de gráfico. O tipo de gráfico (área,
            linha, rosca…) é trocado no próprio Resumo e fica salvo neste aparelho.
          </p>
        </div>
      </Card>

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
        <div className="flex justify-end">
          <button type="button" onClick={() => setPage('categorias')} className={btnOutline}>
            <Tags className="h-4 w-4" /> Gerenciar categorias
          </button>
        </div>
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
                            className="rounded-lg bg-accent px-3 py-2 text-xs font-semibold text-white transition hover:bg-accent-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                          >
                            Salvar
                          </button>
                          <button
                            type="button"
                            onClick={() => setRenamingId(null)}
                            className="rounded-lg px-3 py-2 text-xs font-semibold text-slate-500 transition hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:text-zinc-400 dark:hover:bg-zinc-800"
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
                          className="w-28 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-sm text-slate-800 shadow-sm outline-none transition focus:border-accent dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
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
                          className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteCategory(cat)}
                          title="Excluir categoria"
                          aria-label={`Excluir categoria ${cat.name}`}
                          className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-rose-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:hover:bg-zinc-800"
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
                    className={`h-7 w-7 rounded-full transition focus:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 dark:focus-visible:ring-offset-zinc-900 ${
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

      {/* (b2) Compartilhar com a família */}
      <Card className="space-y-4 p-4 sm:p-5">
        <SectionTitle
          icon={Share2}
          title="Compartilhar com a família"
          description="Gere um arquivo com todo o orçamento e envie para outros membros da família verem no app deles."
        />
        <p className="text-sm leading-relaxed text-slate-600 dark:text-zinc-300">
          O app gera <strong>um único arquivo</strong> com todos os dados e orçamentos — lançamentos, categorias e
          tetos mensais, cartões, metas e valores planejados da grade de 12 meses. Envie por WhatsApp ou e-mail; a
          outra pessoa abre o app e importa o arquivo aqui mesmo. Não é sincronização em tempo real: quando o
          orçamento mudar, gere e envie um arquivo novo.
        </p>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={handleGenerateShare} className={btnPrimary}>
            <Download className="h-4 w-4" /> Gerar arquivo do orçamento
          </button>
          <button type="button" onClick={() => void handleShareFile()} className={btnOutline}>
            <Share2 className="h-4 w-4" /> Compartilhar…
          </button>
          <button type="button" onClick={() => shareFileInputRef.current?.click()} className={btnOutline}>
            <Upload className="h-4 w-4" /> Importar arquivo do orçamento
          </button>
          <input
            ref={shareFileInputRef}
            type="file"
            accept=".orcamento.json,.json,application/json"
            className="hidden"
            aria-label="Escolher arquivo do orçamento (.orcamento.json)"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void handleImportShareFile(file);
            }}
          />
        </div>
        <p className="text-xs text-slate-500 dark:text-zinc-400">
          O arquivo sai como <code className="rounded bg-slate-100 px-1 py-0.5 dark:bg-zinc-800">orcamento-familiar-AAAA-MM-DD.orcamento.json</code>{' '}
          e contém agora {state.transactions.length} {state.transactions.length === 1 ? 'lançamento' : 'lançamentos'},{' '}
          {state.categories.length} categorias, {state.cards.length} {state.cards.length === 1 ? 'cartão' : 'cartões'},{' '}
          {state.goals.length} {state.goals.length === 1 ? 'meta' : 'metas'} e {state.planned.length} valores
          planejados. Ao importar, você escolhe entre substituir tudo ou mesclar com os seus dados, sem duplicar.
        </p>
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

      {/* (d) Conexão com GitHub */}
      <Card className="space-y-4 p-4 sm:p-5">
        <SectionTitle
          icon={GitBranch}
          title="Conexão com GitHub"
          description="Sincronize o orçamento entre os aparelhos do casal: os dados ficam num arquivo do seu repositório privado no GitHub. Sem conectar, o app funciona só neste aparelho."
        />

        {/* Status atual + sincronizar agora */}
        <div className="flex flex-wrap items-center gap-2">
          <SyncStatusPill status={syncStatus} />
          {githubConfig && (
            <span className="text-sm text-slate-600 dark:text-zinc-300">
              {githubConfig.owner}/{githubConfig.repo}
              <span className="text-slate-400 dark:text-zinc-500"> · branch {githubConfig.branch}</span>
            </span>
          )}
          <button
            type="button"
            onClick={() => void syncNow()}
            disabled={syncStatus === 'nao-conectado' || syncStatus === 'salvando'}
            title={syncStatus === 'nao-conectado' ? 'Conecte o GitHub abaixo para sincronizar' : 'Sincronizar agora'}
            className={`${btnOutline} !px-3 !py-2 text-xs`}
          >
            <RefreshCw className={`h-4 w-4 ${syncStatus === 'salvando' ? 'animate-spin' : ''}`} /> Sincronizar agora
          </button>
        </div>
        {syncStatus === 'erro' && syncError && (
          <p className="rounded-xl bg-rose-50 px-4 py-3 text-sm leading-relaxed text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">
            {syncError}
          </p>
        )}
        {githubRepoPrivate === false && (
          <p className="flex items-start gap-2 rounded-xl bg-rose-50 px-4 py-3 text-sm font-medium leading-relaxed text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            Este repositório é PÚBLICO — seus dados financeiros ficariam visíveis. Torne-o privado em GitHub →
            Settings → Danger Zone → Change visibility.
          </p>
        )}
        {githubRepoPrivate === true && (
          <p className="flex items-center gap-2 rounded-xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
            <Lock className="h-4 w-4" /> Repositório privado — só quem tem acesso ao repo vê os dados.
          </p>
        )}

        <GitHubSetupForm form={githubForm} mode="config" />

        {/* Compartilhar a configuração com o 2º celular */}
        <div className="space-y-3 border-t border-slate-100 pt-4 dark:border-zinc-800">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-zinc-200">
            <QrCode className="h-4 w-4" /> Levar esta conexão para o outro celular
          </h3>
          <p className="text-sm leading-relaxed text-slate-600 dark:text-zinc-300">
            Gere um link ou QR Code com o usuário, o repositório e a branch. No outro aparelho, basta abrir o app e
            colar a configuração abaixo — ou apontar a câmera para o QR Code.
          </p>
          <label className="flex cursor-pointer items-start gap-2.5 text-sm">
            <input
              type="checkbox"
              checked={includeToken}
              onChange={(e) => setIncludeToken(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 accent-accent"
            />
            <span>
              <span className="font-medium text-slate-700 dark:text-zinc-200">Incluir o token no QR/link</span>
              <span className="block text-xs leading-relaxed text-slate-500 dark:text-zinc-400">
                Sem o token, o outro aparelho vai pedir o PAT na hora de conectar.
              </span>
            </span>
          </label>
          {includeToken && (
            <p className="flex items-start gap-2 rounded-xl bg-rose-50 px-3 py-2.5 text-sm leading-relaxed text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              Quem tiver este link tem acesso de escrita ao seu repositório. Envie só por canal privado (WhatsApp
              direto) e revogue o token se vazar.
            </p>
          )}
          {includeToken && !githubForm.token.trim() && (
            <p className="text-xs leading-relaxed text-amber-700 dark:text-amber-300">
              O token ainda não foi digitado no campo do PAT acima — o link/QR sairá sem ele até você digitá-lo.
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => void handleCopyConfig()} className={btnOutline}>
              <Copy className="h-4 w-4" /> Copiar configuração
            </button>
            <button type="button" onClick={() => void handleShowQR()} disabled={qrBusy} className={btnOutline}>
              <QrCode className="h-4 w-4" /> {qrBusy ? 'Gerando…' : 'Mostrar QR Code'}
            </button>
          </div>
          {qrDataUrl && (
            <div className="space-y-2 rounded-xl border border-slate-200 p-4 text-center dark:border-zinc-800">
              <img src={qrDataUrl} alt="QR Code com a configuração do GitHub" className="mx-auto h-44 w-44" />
              <p className="text-xs break-all text-slate-500 dark:text-zinc-400">{qrLink}</p>
            </div>
          )}

          <div className="space-y-2">
            <label className="block">
              <span className={labelCls}>Colar configuração do outro aparelho</span>
              <textarea
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                rows={3}
                placeholder={'Cole aqui o link (orcamento-familiar://github-config?...), o JSON da configuração ou "usuário/repositório"'}
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                className={`${inputCls} resize-y`}
              />
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleApplyPaste}
                disabled={!pasteText.trim()}
                className={btnPrimary}
              >
                Aplicar configuração
              </button>
              {githubConfig && (
                <span className="flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="h-4 w-4" /> Já conectado a {githubConfig.owner}/{githubConfig.repo}
                </span>
              )}
            </div>
          </div>
        </div>
      </Card>

      {/* Prévia do arquivo do orçamento importado */}
      <Modal open={sharePreview !== null} onClose={() => setSharePreview(null)} title="Importar arquivo do orçamento?">
        {sharePreview && (
          <div className="space-y-4">
            <p className="text-sm leading-relaxed text-slate-600 dark:text-zinc-300">
              Arquivo de <strong>{sharePreview.householdName}</strong>, exportado em{' '}
              <strong>
                {Number.isNaN(new Date(sharePreview.exportedAt).getTime())
                  ? sharePreview.exportedAt
                  : new Date(sharePreview.exportedAt).toLocaleString('pt-BR')}
              </strong>
              {sharePreview.legacy ? ' (backup JSON antigo — também aceito).' : '.'}
            </p>
            <ul className="divide-y divide-slate-100 rounded-xl border border-slate-100 text-sm dark:divide-zinc-800 dark:border-zinc-800">
              {[
                ['Lançamentos', sharePreview.summary.transactions],
                ['Categorias', sharePreview.summary.categories],
                ['Cartões', sharePreview.summary.cards],
                ['Metas / caixinhas', sharePreview.summary.goals],
                ['Valores planejados', sharePreview.summary.plannedCells],
              ].map(([label, value]) => (
                <li key={label as string} className="flex items-center justify-between px-3 py-2.5">
                  <span className="text-slate-600 dark:text-zinc-300">{label}</span>
                  <span className="font-semibold tabular-nums text-slate-800 dark:text-zinc-100">{value}</span>
                </li>
              ))}
            </ul>
            <p className="text-xs leading-relaxed text-slate-500 dark:text-zinc-400">
              <strong>Substituir tudo</strong> apaga os seus dados atuais e coloca os do arquivo no lugar — faça um
              backup antes, se quiser guardar uma cópia. <strong>Mesclar</strong> mantém os seus dados e só adiciona o
              que ainda não existe, sem duplicar lançamentos, cartões ou metas.
            </p>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button type="button" onClick={() => setSharePreview(null)} className={btnOutline}>
                Cancelar
              </button>
              <button type="button" onClick={handleShareMerge} className={btnOutline}>
                Mesclar com meus dados
              </button>
              <button type="button" onClick={handleShareReplace} className={btnDanger}>
                Substituir tudo
              </button>
            </div>
          </div>
        )}
      </Modal>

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
