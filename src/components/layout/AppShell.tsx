import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeftRight,
  BarChart3,
  CalendarCheck,
  CalendarDays,
  Check,
  ChevronsLeft,
  ChevronsRight,
  CreditCard,
  Eye,
  EyeOff,
  FileText,
  HelpCircle,
  Info,
  Landmark,
  LayoutDashboard,
  LayoutGrid,
  Menu,
  Moon,
  Palette,
  Plus,
  RefreshCw,
  Settings,
  Sun,
  Table,
  Tags,
  Target,
  TrendingDown,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import { useApp } from '../../store/AppContext';
import { useGithubSync } from '../../lib/github-sync-contract';
import { ACCENTS, NEON_ACCENTS, syncThemeColor } from '../../lib/theme';
import { SyncStatusPill } from '../SyncStatusPill';
import { QuickAddMenu, type QuickAddAnchor, type QuickAddChoice } from '../QuickAddMenu';
import type { PageKey } from '../../types';

interface NavItem {
  key: PageKey;
  label: string;
  icon: typeof LayoutDashboard;
}

const NAV_ITEMS: NavItem[] = [
  { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { key: 'receitas', label: 'Receitas', icon: TrendingUp },
  { key: 'despesas', label: 'Despesas', icon: TrendingDown },
  { key: 'lancamentos', label: 'Lançamentos', icon: ArrowLeftRight },
  { key: 'fechamento', label: 'Fechar o mês', icon: CalendarCheck },
  { key: 'contas', label: 'Contas', icon: Landmark },
  { key: 'cartoes', label: 'Cartões', icon: CreditCard },
  { key: 'graficos', label: 'Gráficos', icon: BarChart3 },
  { key: 'grade', label: 'Projeção Anual', icon: Table },
  { key: 'calendario', label: 'Calendário', icon: CalendarDays },
  { key: 'categorias', label: 'Categorias', icon: Tags },
  { key: 'metas', label: 'Metas', icon: Target },
  { key: 'config', label: 'Configurações', icon: Settings },
];

// ── Drawer lateral (mobile) ───────────────────────────────────────────────
// Cada item vai para um lugar PRÓPRIO: nada de dois itens caindo na mesma
// página (decisão do usuário em 2026-12-10 — antes Contas, Gráficos,
// Categorias e Calendário caíam na grade ou no Dashboard e confundiam).
// "Relatórios" abre a página Gráficos (não há página separada de
// relatórios; a seção de relatórios vive dentro de Gráficos).
// Sem perfil do usuário no topo do drawer (sem foto, nome ou e-mail):
// decisão explícita do usuário — só o cabeçalho do app.

interface DrawerEntry {
  label: string;
  icon: typeof LayoutDashboard;
  page?: PageKey;
  about?: boolean;
  /** Ação especial (não navega): 'modo-completo' volta ao modo Completo. */
  action?: 'modo-completo';
}

interface DrawerSection {
  title?: string;
  entries: DrawerEntry[];
}

const DRAWER_SECTIONS: DrawerSection[] = [
  {
    entries: [
      { label: 'Resumo', icon: LayoutDashboard, page: 'dashboard' },
      { label: 'Receitas', icon: TrendingUp, page: 'receitas' },
      { label: 'Despesas', icon: TrendingDown, page: 'despesas' },
      { label: 'Transações', icon: ArrowLeftRight, page: 'lancamentos' },
      { label: 'Fechar o mês', icon: CalendarCheck, page: 'fechamento' },
      { label: 'Contas', icon: Landmark, page: 'contas' },
      { label: 'Cartões de crédito', icon: CreditCard, page: 'cartoes' },
    ],
  },
  {
    title: 'Planejar',
    entries: [
      { label: 'Orçamentos', icon: Table, page: 'grade' },
      { label: 'Objetivos', icon: Target, page: 'metas' },
    ],
  },
  {
    title: 'Analisar',
    entries: [
      { label: 'Relatórios', icon: FileText, page: 'graficos' },
      { label: 'Gráficos', icon: BarChart3, page: 'graficos' },
      { label: 'Categorias', icon: Tags, page: 'categorias' },
      { label: 'Calendário', icon: CalendarDays, page: 'calendario' },
    ],
  },
  {
    entries: [
      { label: 'Configurações', icon: Settings, page: 'config' },
      { label: 'Ajuda', icon: HelpCircle, about: true },
      { label: 'Sobre', icon: Info, about: true },
    ],
  },
];

export function AppShell({ children }: { children: ReactNode }) {
  const { state, page, setPage, privacy, togglePrivacy, dark, toggleDark, themeMode, openQuickAdd, accent, setAccent, interfaceMode, setInterfaceMode } =
    useApp();
  const { syncStatus, syncNow } = useGithubSync();
  const [collapsed, setCollapsed] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [quickMenuOpen, setQuickMenuOpen] = useState(false);
  const [quickMenuAnchor, setQuickMenuAnchor] = useState<QuickAddAnchor>('fab');
  const quickMenuAnchorRef = useRef<QuickAddAnchor>('fab');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const paletteRef = useRef<HTMLDivElement>(null);

  // Barras do sistema (PWA): theme-color = cor de destaque, escurecida
  // no modo escuro. O AppContext também chama applyThemeColor(dark) quando
  // o modo muda; ele usa o último destaque sincronizado aqui, então as
  // duas chamadas concordam. O <meta> muda em tempo real, mas o manifest
  // só é relido na instalação — o app já instalado precisa ser
  // desinstalado e instalado de novo para pegar a cor nova.
  useEffect(() => {
    syncThemeColor(accent, dark);
  }, [accent, dark]);

  // Menu do "+": cada opção abre o formulário já no modo certo.
  // Despesa no cartão usa o primeiro cartão; sem cartão, abre em
  // despesa e o formulário mostra o aviso que já existe nele.
  // INSTÂNCIA ÚNICA: um só QuickAddMenu no AppShell, com a âncora
  // (FAB mobile ou botão da sidebar) decidida por quem abriu. Antes
  // havia duas instâncias montadas ao mesmo tempo e a escondida fechava
  // o menu ao toque, engolindo o clique na opção escolhida.
  const handleQuickChoice = (choice: QuickAddChoice) => {
    setQuickMenuOpen(false);
    if (choice.kind === 'receita') openQuickAdd({ defaultType: 'receita' });
    else if (choice.kind === 'despesa') openQuickAdd({ defaultType: 'despesa' });
    else if (choice.kind === 'transferencia') openQuickAdd({ defaultType: 'transferencia' });
    else openQuickAdd({ defaultType: 'despesa', defaultCardId: state.cards[0]?.id });
  };

  const openQuickMenu = (anchor: QuickAddAnchor) => {
    if (quickMenuOpen && quickMenuAnchorRef.current === anchor) {
      setQuickMenuOpen(false);
    } else {
      quickMenuAnchorRef.current = anchor;
      setQuickMenuAnchor(anchor);
      setQuickMenuOpen(true);
    }
  };

  const goTo = (key: PageKey) => {
    setPage(key);
    setDrawerOpen(false);
  };

  const openAbout = () => {
    setDrawerOpen(false);
    setAboutOpen(true);
  };

  // ── Modo Simples ────────────────────────────────────────────────────
  // Páginas que existem no menu simples: Resumo, Receitas, Despesas,
  // Lançamentos e Configurações (esta última para poder voltar ao
  // Completo). No fim do menu simples fica o item "Modo completo".
  const SIMPLE_PAGES: PageKey[] = ['dashboard', 'receitas', 'despesas', 'lancamentos', 'config'];
  const simples = interfaceMode === 'simples';
  const navItems = simples ? NAV_ITEMS.filter((i) => SIMPLE_PAGES.includes(i.key)) : NAV_ITEMS;
  const drawerSections: DrawerSection[] = simples
    ? [
        { entries: DRAWER_SECTIONS[0].entries.filter((e) => e.page && SIMPLE_PAGES.includes(e.page)) },
        {
          entries: [
            { label: 'Configurações', icon: Settings, page: 'config' },
            { label: 'Modo completo', icon: LayoutGrid, action: 'modo-completo' },
          ],
        },
      ]
    : DRAWER_SECTIONS;

  // Se a página atual não existe no menu simples, volta ao Resumo.
  useEffect(() => {
    if (simples && !SIMPLE_PAGES.includes(page as PageKey)) setPage('dashboard');
  }, [simples, page, setPage]);

  // Fecha o seletor de cor ao clicar fora ou apertar Esc.
  useEffect(() => {
    if (!paletteOpen) return;
    const onDown = (e: MouseEvent) => {
      if (paletteRef.current && !paletteRef.current.contains(e.target as Node)) setPaletteOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setPaletteOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [paletteOpen]);

  // Fecha o drawer com Esc.
  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setDrawerOpen(false); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [drawerOpen]);

  // Fecha o modal "Sobre" com Esc.
  useEffect(() => {
    if (!aboutOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setAboutOpen(false); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [aboutOpen]);

  const active = (key: string) =>
    page === key
      ? 'bg-accent-soft font-semibold text-accent dark:bg-accent-soft'
      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-800 dark:text-zinc-400 dark:hover:bg-zinc-800/70 dark:hover:text-zinc-200';

  return (
    <div className="min-h-dvh bg-[#F8FAFC] text-slate-800 dark:bg-[#09090B] dark:text-zinc-100">
      <div className="flex min-h-dvh">
        {/* ── Sidebar (desktop) ─────────────────────────────── */}
        <aside
          className={`sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-slate-200/80 bg-white transition-all duration-300 md:flex dark:border-zinc-800 dark:bg-zinc-950 ${
            collapsed ? 'w-20' : 'w-64'
          }`}
        >
          <div className="flex items-center gap-3 px-4 pt-5 pb-4">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent text-white shadow-sm">
              <Wallet className="h-5 w-5" />
            </div>
            {!collapsed && (
              <div className="min-w-0">
                <p className="truncate text-sm font-bold leading-tight text-slate-800 dark:text-zinc-100">
                  Orçamento Familiar
                </p>
                <p className="truncate text-xs text-slate-400 dark:text-zinc-500">
                  {state.householdName}
                </p>
              </div>
            )}
          </div>

          <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-2" aria-label="Navegação principal">
            {navItems.map(({ key, label, icon: Icon }) => (
              <button
                key={key}
                type="button"
                onClick={() => setPage(key)}
                aria-current={page === key ? 'page' : undefined}
                title={collapsed ? label : undefined}
                className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition ${active(key)} ${
                  collapsed ? 'justify-center' : ''
                }`}
              >
                <Icon className="h-5 w-5 shrink-0" />
                {!collapsed && <span className="truncate">{label}</span>}
              </button>
            ))}
          </nav>

          <div className="space-y-2 p-3">
            <button
              type="button"
              data-quick-toggle
              onClick={() => openQuickMenu('sidebar')}
              aria-label="Novo lançamento"
              aria-expanded={quickMenuOpen && quickMenuAnchor === 'sidebar'}
              title={collapsed ? 'Novo lançamento' : undefined}
              className={`flex w-full items-center justify-center gap-2 rounded-xl bg-accent px-3 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-accent-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 dark:focus-visible:ring-offset-zinc-950 ${
                collapsed ? 'px-0' : ''
              }`}
            >
              <Plus className={`h-5 w-5 shrink-0 transition-transform duration-200 ${quickMenuOpen && quickMenuAnchor === 'sidebar' ? 'rotate-45' : ''}`} />
              {!collapsed && <span>Novo lançamento</span>}
            </button>
            <button
              type="button"
              onClick={() => setCollapsed((c) => !c)}
              aria-label={collapsed ? 'Expandir menu lateral' : 'Recolher menu lateral'}
              className="flex w-full items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 dark:text-zinc-500 dark:hover:bg-zinc-800/70 dark:hover:text-zinc-300"
            >
              {collapsed ? <ChevronsRight className="h-4 w-4" /> : <ChevronsLeft className="h-4 w-4" />}
              {!collapsed && <span>Recolher menu</span>}
            </button>
          </div>
        </aside>

        {/* ── Coluna principal ───────────────────────────────── */}
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Topo — em tela cheia o conteúdo passa por baixo da área do
              relógio/câmera; o safe-area em cima evita o corte. */}
          <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-[#F8FAFC]/85 pt-[env(safe-area-inset-top)] backdrop-blur-md dark:border-zinc-800 dark:bg-[#09090B]/85">
            <div className="flex items-center justify-between gap-3 px-4 py-3 sm:px-6">
              <div className="flex min-w-0 items-center gap-3">
                <button
                  type="button"
                  onClick={() => setDrawerOpen(true)}
                  aria-label="Abrir menu"
                  title="Menu"
                  className="rounded-full p-2.5 text-slate-500 transition hover:bg-slate-200/70 hover:text-slate-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent md:hidden dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
                >
                  <Menu className="h-5 w-5" />
                </button>
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent text-white md:hidden">
                  <Wallet className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <h1 className="truncate text-base font-bold leading-tight text-slate-800 sm:text-lg dark:text-zinc-100">
                    {state.householdName}
                  </h1>
                  <p className="hidden truncate text-xs text-slate-400 sm:block dark:text-zinc-500">
                    Orçamento Familiar
                  </p>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                {/* Status da sincronização GitHub — toca para abrir Configurações */}
                <span className="mr-0.5 flex items-center gap-1">
                  <SyncStatusPill status={syncStatus} onClick={() => setPage('config')} />
                  <button
                    type="button"
                    onClick={() => void syncNow()}
                    disabled={syncStatus === 'nao-conectado' || syncStatus === 'salvando'}
                    aria-label="Sincronizar agora"
                    title={
                      syncStatus === 'nao-conectado'
                        ? 'Conecte o GitHub em Configurações para sincronizar'
                        : 'Sincronizar agora'
                    }
                    className="hidden rounded-full p-2 text-slate-500 transition hover:bg-slate-200/70 hover:text-slate-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-40 sm:block dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
                  >
                    <RefreshCw className={`h-4 w-4 ${syncStatus === 'salvando' ? 'animate-spin' : ''}`} />
                  </button>
                </span>
                <div className="relative" ref={paletteRef}>
                  <button
                    type="button"
                    onClick={() => setPaletteOpen((o) => !o)}
                    aria-label="Mudar a cor do app"
                    title="Mudar a cor do app"
                    aria-expanded={paletteOpen}
                    className="rounded-full p-2.5 text-slate-500 transition hover:bg-slate-200/70 hover:text-slate-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
                  >
                    <Palette className="h-5 w-5" />
                  </button>
                  {paletteOpen && (
                    <div className="absolute right-0 z-50 mt-2 w-60 rounded-2xl border border-slate-200 bg-white p-3 shadow-lg dark:border-zinc-800 dark:bg-zinc-900">
                      <p className="mb-2 text-xs font-semibold text-slate-500 dark:text-zinc-400">
                        Cor do app
                      </p>
                      <div className="grid grid-cols-7 gap-1.5">
                        {ACCENTS.map((a) => (
                          <button
                            key={a.id}
                            type="button"
                            onClick={() => setAccent(a.id)}
                            title={a.name}
                            aria-label={`Cor ${a.name}`}
                            aria-pressed={accent === a.id}
                            className={`flex h-8 w-8 items-center justify-center rounded-full transition focus:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 dark:focus-visible:ring-offset-zinc-900 ${
                              accent === a.id ? 'ring-2 ring-slate-800 ring-offset-2 dark:ring-zinc-100' : ''
                            }`}
                            // No pretão a bolinha mostra o neon que vai valer.
                            style={{ backgroundColor: themeMode === 'pretao' ? NEON_ACCENTS[a.id].main : a.main }}
                          >
                            {accent === a.id && (
                              <Check className={`h-4 w-4 ${themeMode === 'pretao' ? 'text-black' : 'text-white'}`} strokeWidth={3} />
                            )}
                          </button>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={() => { setPaletteOpen(false); setPage('config'); }}
                        className="mt-3 w-full rounded-lg px-2 py-1.5 text-left text-xs font-medium text-slate-500 transition hover:bg-slate-100 hover:text-slate-700 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
                      >
                        Mais opções de tema em Configurações →
                      </button>
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={togglePrivacy}
                  aria-label={privacy ? 'Mostrar valores' : 'Ocultar valores'}
                  title={privacy ? 'Mostrar valores' : 'Ocultar valores'}
                  className="rounded-full p-2.5 text-slate-500 transition hover:bg-slate-200/70 hover:text-slate-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
                >
                  {privacy ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                </button>
                <button
                  type="button"
                  onClick={toggleDark}
                  aria-label={dark ? 'Mudar para modo claro' : 'Mudar para modo escuro'}
                  title={dark ? 'Modo claro' : 'Modo escuro'}
                  className="rounded-full p-2.5 text-slate-500 transition hover:bg-slate-200/70 hover:text-slate-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
                >
                  {dark ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
                </button>
                <button
                  type="button"
                  onClick={() => setPage('config')}
                  aria-label="Configurações"
                  title="Configurações"
                  className="rounded-full p-2.5 text-slate-500 transition hover:bg-slate-200/70 hover:text-slate-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent md:hidden dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
                >
                  <Settings className="h-5 w-5" />
                </button>
              </div>
            </div>
          </header>

          {/* Conteúdo — sem bottom nav: só o respiro normal no rodapé */}
          <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-[calc(2rem+env(safe-area-inset-bottom))] pt-4 sm:px-6 sm:pt-6 md:pb-10">
            {children}
          </main>
        </div>
      </div>

      {/* ── Drawer lateral (mobile, no lugar da bottom nav) ─── */}
      <AnimatePresence>
        {drawerOpen && (
          <>
            <motion.div
              key="drawer-overlay"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              onClick={() => setDrawerOpen(false)}
              aria-hidden="true"
              className="fixed inset-0 z-40 bg-black/50 md:hidden"
            />
            <motion.aside
              key="drawer"
              role="dialog"
              aria-label="Menu"
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', stiffness: 380, damping: 36 }}
              className="fixed inset-y-0 left-0 z-50 flex w-72 max-w-[85vw] flex-col bg-white shadow-xl md:hidden dark:bg-zinc-950"
            >
              {/* Cabeçalho do app — sem perfil do usuário (decisão dele):
                  só ícone + nome do app + nome da casa. */}
              <div className="flex items-center gap-3 border-b border-slate-200/80 px-4 pb-4 pt-[calc(1.25rem+env(safe-area-inset-top))] dark:border-zinc-800">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent text-white shadow-sm">
                  <Wallet className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold leading-tight text-slate-800 dark:text-zinc-100">
                    Orçamento Familiar
                  </p>
                  <p className="truncate text-xs text-slate-400 dark:text-zinc-500">
                    {state.householdName}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  aria-label="Fechar menu"
                  className="rounded-full p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4" aria-label="Menu">
                {drawerSections.map((section, si) => (
                  <div key={section.title ?? `sec-${si}`}>
                    {section.title && (
                      <p className="mb-1 px-3 text-[11px] font-semibold uppercase tracking-wide text-slate-400 dark:text-zinc-500">
                        {section.title}
                      </p>
                    )}
                    <div className="space-y-1">
                      {section.entries.map(({ label, icon: Icon, page: target, about, action }) => (
                        <button
                          key={label}
                          type="button"
                          onClick={() => {
                            if (action === 'modo-completo') {
                              setInterfaceMode('completo');
                              setDrawerOpen(false);
                              return;
                            }
                            if (about) openAbout();
                            else if (target) goTo(target);
                          }}
                          aria-current={!about && target && page === target ? 'page' : undefined}
                          className={`flex w-full items-center gap-3 rounded-xl px-3 transition ${
                            simples ? 'py-3.5 text-base' : 'py-2.5 text-sm'
                          } ${
                            !about && target && page === target
                              ? 'bg-accent-soft font-semibold text-accent'
                              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-800 dark:text-zinc-400 dark:hover:bg-zinc-800/70 dark:hover:text-zinc-200'
                          }`}
                        >
                          <Icon className="h-5 w-5 shrink-0" />
                          <span className="truncate">{label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </nav>

              {/* Rodapé do drawer: modo escuro + sincronização */}
              <div className="space-y-2 border-t border-slate-200/80 p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] dark:border-zinc-800">
                <button
                  type="button"
                  onClick={toggleDark}
                  aria-pressed={dark}
                  className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-slate-600 transition hover:bg-slate-100 hover:text-slate-800 dark:text-zinc-400 dark:hover:bg-zinc-800/70 dark:hover:text-zinc-200"
                >
                  {dark ? <Sun className="h-5 w-5 shrink-0" /> : <Moon className="h-5 w-5 shrink-0" />}
                  <span className="flex-1 text-left">Modo escuro</span>
                  <span
                    aria-hidden="true"
                    className={`relative h-6 w-11 shrink-0 rounded-full transition ${dark ? 'bg-accent' : 'bg-slate-300 dark:bg-zinc-700'}`}
                  >
                    <span
                      className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${dark ? 'left-[22px]' : 'left-0.5'}`}
                    />
                  </span>
                </button>
                <div className="flex items-center gap-2 px-1">
                  <SyncStatusPill
                    status={syncStatus}
                    onClick={() => { setDrawerOpen(false); setPage('config'); }}
                  />
                  <button
                    type="button"
                    onClick={() => void syncNow()}
                    disabled={syncStatus === 'nao-conectado' || syncStatus === 'salvando'}
                    aria-label="Sincronizar agora"
                    title={
                      syncStatus === 'nao-conectado'
                        ? 'Conecte o GitHub em Configurações para sincronizar'
                        : 'Sincronizar agora'
                    }
                    className="rounded-full p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-40 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
                  >
                    <RefreshCw className={`h-4 w-4 ${syncStatus === 'salvando' ? 'animate-spin' : ''}`} />
                  </button>
                </div>
              </div>
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      {/* ── Modal "Sobre" (Ajuda / Sobre do drawer) ─────────── */}
      <AnimatePresence>
        {aboutOpen && (
          <>
            <motion.div
              key="about-overlay"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              onClick={() => setAboutOpen(false)}
              aria-hidden="true"
              className="fixed inset-0 z-50 bg-black/50"
            />
            <div className="pointer-events-none fixed inset-0 z-50 flex items-end justify-center p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:items-center">
              <motion.div
                key="about-card"
                role="dialog"
                aria-label="Sobre o Orçamento Familiar"
                initial={{ opacity: 0, y: 24, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 12, scale: 0.97 }}
                transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                className="pointer-events-auto w-full max-w-sm rounded-3xl border border-slate-200/80 bg-white p-5 shadow-xl dark:border-zinc-800 dark:bg-zinc-900"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent text-white shadow-sm">
                      <Wallet className="h-5 w-5" />
                    </div>
                    <div>
                      <p className="text-base font-bold leading-tight text-slate-800 dark:text-zinc-100">
                        Orçamento Familiar
                      </p>
                      <p className="text-xs text-slate-400 dark:text-zinc-500">Versão 1</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAboutOpen(false)}
                    aria-label="Fechar"
                    className="rounded-full p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>
                <p className="mt-4 text-sm leading-relaxed text-slate-600 dark:text-zinc-300">
                  Gestão financeira mensal para casal: receitas, despesas fixas,
                  cartões de crédito, despesas eventuais, metas e reserva — com
                  visão mensal e projeção dos 12 meses do ano.
                </p>
                <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-zinc-300">
                  Os dados ficam salvos neste aparelho. Quando o GitHub está
                  conectado em Configurações, o app sincroniza os dados com um
                  arquivo no seu repositório, e outro aparelho com a mesma
                  configuração recebe as mesmas informações.
                </p>
                <button
                  type="button"
                  onClick={() => setAboutOpen(false)}
                  className="mt-5 w-full rounded-xl bg-accent px-3 py-2.5 text-sm font-semibold text-white transition hover:bg-accent-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  Entendi
                </button>
              </motion.div>
            </div>
          </>
        )}
      </AnimatePresence>

      {/* ── FAB "+" flutuante (mobile) ───────────────────────── */}
      <button
        type="button"
        data-quick-toggle
        onClick={() => openQuickMenu('fab')}
        aria-label="Novo lançamento"
        aria-expanded={quickMenuOpen && quickMenuAnchor === 'fab'}
        className="fixed bottom-[calc(1.25rem+env(safe-area-inset-bottom))] right-5 z-40 flex h-14 w-14 items-center justify-center rounded-full bg-accent text-white shadow-lg shadow-accent transition hover:bg-accent-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 active:scale-95 md:hidden"
      >
        <Plus className={`h-7 w-7 transition-transform duration-200 ${quickMenuOpen && quickMenuAnchor === 'fab' ? 'rotate-45' : ''}`} strokeWidth={2.5} />
      </button>

      {/* ── Menu do "+" — UMA ÚNICA instância, posicionada pela âncora */}
      <QuickAddMenu
        open={quickMenuOpen}
        onClose={() => setQuickMenuOpen(false)}
        onSelect={handleQuickChoice}
        anchor={quickMenuAnchor}
        simple={simples}
      />
    </div>
  );
}
