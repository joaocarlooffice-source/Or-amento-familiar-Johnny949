// ── Pílula de status da sincronização GitHub ──────────────────────────────
// Usada no topo do AppShell (clicável, vai para Configurações) e na seção
// "Conexão com GitHub" de Configurações. No mobile mostra só o ícone +
// texto curto.

import { AlertTriangle, CheckCircle2, CloudOff, Loader2, WifiOff } from 'lucide-react';
import type { SyncStatus } from '../lib/github-sync-contract';

type StatusIcon = typeof CheckCircle2;

const META: Record<
  SyncStatus,
  { label: string; short: string; icon: StatusIcon; spin?: boolean; cls: string }
> = {
  sincronizado: {
    label: 'Sincronizado',
    short: 'Sincronizado',
    icon: CheckCircle2,
    cls: 'bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-500/30',
  },
  salvando: {
    label: 'Salvando…',
    short: 'Salvando…',
    icon: Loader2,
    spin: true,
    cls: 'bg-amber-50 text-amber-700 ring-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:ring-amber-500/30',
  },
  offline: {
    label: 'Offline — salvo localmente',
    short: 'Offline',
    icon: WifiOff,
    cls: 'bg-amber-50 text-amber-700 ring-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:ring-amber-500/30',
  },
  'nao-conectado': {
    label: 'Não conectado',
    short: 'Sem sync',
    icon: CloudOff,
    cls: 'bg-slate-100 text-slate-500 ring-slate-200 dark:bg-zinc-800 dark:text-zinc-400 dark:ring-zinc-700',
  },
  conflito: {
    label: 'Conflito',
    short: 'Conflito',
    icon: AlertTriangle,
    cls: 'bg-rose-50 text-rose-700 ring-rose-200 dark:bg-rose-500/10 dark:text-rose-300 dark:ring-rose-500/30',
  },
  erro: {
    label: 'Erro de sincronização',
    short: 'Erro',
    icon: AlertTriangle,
    cls: 'bg-rose-50 text-rose-700 ring-rose-200 dark:bg-rose-500/10 dark:text-rose-300 dark:ring-rose-500/30',
  },
};

export function SyncStatusPill({
  status,
  onClick,
}: {
  status: SyncStatus;
  /** Se informado, a pílula vira botão clicável. */
  onClick?: () => void;
}) {
  const meta = META[status];
  const Icon = meta.icon;
  const cls = `inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ring-1 transition ${meta.cls} ${
    onClick ? 'hover:opacity-80 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500' : ''
  }`;
  const content = (
    <>
      <Icon className={`h-3.5 w-3.5 ${meta.spin ? 'animate-spin' : ''}`} />
      <span className="sm:hidden">{meta.short}</span>
      <span className="hidden sm:inline">{meta.label}</span>
    </>
  );
  if (onClick) {
    return (
      <button type="button" onClick={onClick} title={meta.label} aria-label={`Status da sincronização: ${meta.label}. Abrir Configurações.`} className={cls}>
        {content}
      </button>
    );
  }
  return <span className={cls}>{content}</span>;
}
