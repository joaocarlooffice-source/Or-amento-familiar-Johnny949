import { useState, type ReactNode } from 'react';
import {
  ArrowLeftRight,
  ChevronsLeft,
  ChevronsRight,
  CreditCard,
  Eye,
  EyeOff,
  LayoutDashboard,
  Moon,
  Plus,
  RefreshCw,
  Settings,
  Sun,
  Table,
  Target,
  Wallet,
} from 'lucide-react';
import { useApp } from '../../store/AppContext';
import { useGithubSync } from '../../lib/github-sync-contract';
import { SyncStatusPill } from '../SyncStatusPill';
import type { PageKey } from '../../types';

interface NavItem {
  key: PageKey;
  label: string;
  icon: typeof LayoutDashboard;
}

const NAV_ITEMS: NavItem[] = [
  { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { key: 'grade', label: 'Projeção Anual', icon: Table },
  { key: 'lancamentos', label: 'Lançamentos', icon: ArrowLeftRight },
  { key: 'cartoes', label: 'Cartões', icon: CreditCard },
  { key: 'metas', label: 'Metas', icon: Target },
  { key: 'config', label: 'Configurações', icon: Settings },
];

// Bottom nav mobile: as 5 primeiras páginas + botão central "+"
const MOBILE_NAV = NAV_ITEMS.slice(0, 5);

export function AppShell({ children }: { children: ReactNode }) {
  const { state, page, setPage, privacy, togglePrivacy, dark, toggleDark, setQuickOpen } =
    useApp();
  const { syncStatus, syncNow } = useGithubSync();
  const [collapsed, setCollapsed] = useState(false);

  const active = (key: string) =>
    page === key
      ? 'bg-emerald-500/10 font-semibold text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400'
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
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500 text-white shadow-sm">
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
            {NAV_ITEMS.map(({ key, label, icon: Icon }) => (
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
              onClick={() => setQuickOpen(true)}
              title={collapsed ? 'Novo lançamento' : undefined}
              className={`flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-3 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-zinc-950 ${
                collapsed ? 'px-0' : ''
              }`}
            >
              <Plus className="h-5 w-5 shrink-0" />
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
          {/* Topo */}
          <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-[#F8FAFC]/85 backdrop-blur-md dark:border-zinc-800 dark:bg-[#09090B]/85">
            <div className="flex items-center justify-between gap-3 px-4 py-3 sm:px-6">
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500 text-white md:hidden">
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
                    className="hidden rounded-full p-2 text-slate-500 transition hover:bg-slate-200/70 hover:text-slate-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 disabled:opacity-40 sm:block dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
                  >
                    <RefreshCw className={`h-4 w-4 ${syncStatus === 'salvando' ? 'animate-spin' : ''}`} />
                  </button>
                </span>
                <button
                  type="button"
                  onClick={togglePrivacy}
                  aria-label={privacy ? 'Mostrar valores' : 'Ocultar valores'}
                  title={privacy ? 'Mostrar valores' : 'Ocultar valores'}
                  className="rounded-full p-2.5 text-slate-500 transition hover:bg-slate-200/70 hover:text-slate-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
                >
                  {privacy ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                </button>
                <button
                  type="button"
                  onClick={toggleDark}
                  aria-label={dark ? 'Mudar para modo claro' : 'Mudar para modo escuro'}
                  title={dark ? 'Modo claro' : 'Modo escuro'}
                  className="rounded-full p-2.5 text-slate-500 transition hover:bg-slate-200/70 hover:text-slate-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
                >
                  {dark ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
                </button>
                <button
                  type="button"
                  onClick={() => setPage('config')}
                  aria-label="Configurações"
                  title="Configurações"
                  className="rounded-full p-2.5 text-slate-500 transition hover:bg-slate-200/70 hover:text-slate-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 md:hidden dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
                >
                  <Settings className="h-5 w-5" />
                </button>
              </div>
            </div>
          </header>

          {/* Conteúdo — padding-bottom para não ficar atrás da bottom nav */}
          <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-28 pt-4 sm:px-6 sm:pt-6 md:pb-10">
            {children}
          </main>
        </div>
      </div>

      {/* ── Bottom nav (mobile) ────────────────────────────── */}
      <nav
        aria-label="Navegação principal"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200/80 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden dark:border-zinc-800 dark:bg-zinc-950/95"
      >
        <div className="relative grid grid-cols-6 items-end px-1 pt-1.5 pb-2">
          {MOBILE_NAV.slice(0, 2).map(({ key, label, icon: Icon }) => (
            <MobileNavButton
              key={key}
              label={label}
              icon={Icon}
              isActive={page === key}
              onClick={() => setPage(key)}
            />
          ))}

          {/* Botão central "+" flutuante */}
          <div className="flex justify-center">
            <button
              type="button"
              onClick={() => setQuickOpen(true)}
              aria-label="Novo lançamento"
              className="flex h-12 w-12 -translate-y-4 items-center justify-center rounded-full bg-emerald-500 text-white shadow-lg shadow-emerald-500/40 ring-4 ring-[#F8FAFC] transition hover:bg-emerald-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2 dark:ring-[#09090B]"
            >
              <Plus className="h-6 w-6" strokeWidth={2.5} />
            </button>
          </div>

          {MOBILE_NAV.slice(2).map(({ key, label, icon: Icon }) => (
            <MobileNavButton
              key={key}
              label={label}
              icon={Icon}
              isActive={page === key}
              onClick={() => setPage(key)}
            />
          ))}
        </div>
      </nav>
    </div>
  );
}

function MobileNavButton({
  label,
  icon: Icon,
  isActive,
  onClick,
}: {
  label: string;
  icon: typeof LayoutDashboard;
  isActive: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={isActive ? 'page' : undefined}
      className={`flex flex-col items-center gap-0.5 rounded-lg px-1 py-1 text-[10px] font-medium transition ${
        isActive
          ? 'text-emerald-600 dark:text-emerald-400'
          : 'text-slate-400 hover:text-slate-600 dark:text-zinc-500 dark:hover:text-zinc-300'
      }`}
    >
      <Icon className="h-5 w-5" strokeWidth={isActive ? 2.25 : 2} />
      <span className="max-w-full truncate">{label}</span>
    </button>
  );
}
