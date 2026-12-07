// ── Modal de conflito de sincronização ────────────────────────────────────
// Mostrado quando o GitHub tem uma versão diferente da local e o motor não
// sabe qual vale. Enquanto o conflito existir, o auto-save fica pausado
// (o motor cuida disso) — a UI só oferece as 3 saídas e não deixa o
// usuário editar por cima do conflito.

import { useState } from 'react';
import { AlertTriangle, Cloud, Smartphone } from 'lucide-react';
import type { AppState } from '../types';
import { useGithubSync } from '../lib/github-sync-contract';
import { useApp } from '../store/AppContext';
import { Modal } from './ui/Modal';

function summarize(state: AppState) {
  const lastChange = state.transactions.reduce(
    (max, t) => (t.updatedAt > max ? t.updatedAt : max),
    state.createdAt,
  );
  const when = Number.isNaN(new Date(lastChange).getTime())
    ? lastChange
    : new Date(lastChange).toLocaleString('pt-BR');
  return {
    transactions: state.transactions.length,
    categories: state.categories.length,
    cards: state.cards.length,
    goals: state.goals.length,
    lastChange: when,
  };
}

function VersionSummary({
  icon: Icon,
  title,
  state,
  highlight,
}: {
  icon: typeof Cloud;
  title: string;
  state: AppState;
  highlight?: boolean;
}) {
  const s = summarize(state);
  const rows: Array<[string, number | string]> = [
    ['Lançamentos', s.transactions],
    ['Categorias', s.categories],
    ['Cartões', s.cards],
    ['Metas / caixinhas', s.goals],
    ['Última alteração', s.lastChange],
  ];
  return (
    <div
      className={`rounded-xl border p-3 ${
        highlight
          ? 'border-amber-300 bg-amber-50 dark:border-amber-500/40 dark:bg-amber-500/10'
          : 'border-slate-200 dark:border-zinc-800'
      }`}
    >
      <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-zinc-100">
        <Icon className="h-4 w-4" /> {title}
      </h3>
      <ul className="space-y-1 text-sm">
        {rows.map(([label, value]) => (
          <li key={label} className="flex items-center justify-between gap-2">
            <span className="text-slate-500 dark:text-zinc-400">{label}</span>
            <span className="font-semibold tabular-nums text-slate-800 dark:text-zinc-100">{value}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function GitHubConflictModal() {
  const { conflict, resolveConflict } = useGithubSync();
  const { toast } = useApp();
  const [busy, setBusy] = useState<'merge' | 'remote' | 'force' | null>(null);

  const handleResolve = async (mode: 'merge' | 'remote' | 'force') => {
    if (mode === 'force' && !window.confirm('Enviar os seus dados mesmo assim? Isso sobrescreve a versão da nuvem — o outro aparelho perde as alterações dele.')) {
      return;
    }
    setBusy(mode);
    try {
      await resolveConflict(mode);
      toast({
        title:
          mode === 'merge'
            ? 'Versões mescladas'
            : mode === 'remote'
              ? 'Versão da nuvem aplicada'
              : 'Seus dados foram enviados',
        kind: 'success',
      });
    } catch {
      toast({ title: 'Não foi possível resolver o conflito', description: 'Tente novamente.', kind: 'error' });
    } finally {
      setBusy(null);
    }
  };

  return (
    <Modal
      open={conflict !== null}
      onClose={() => {
        // Conflito não pode ser "fechado" sem resolver: o auto-save fica
        // pausado até uma das 3 ações. O X só recolhe o aviso visualmente
        // se o usuário quiser continuar olhando o app — o modal reabre na
        // próxima sincronização. Para não travar o uso, permitimos fechar.
      }}
      title="Conflito de sincronização"
    >
      {conflict && (
        <div className="space-y-4">
          <p className="flex items-start gap-2 rounded-xl bg-amber-50 px-3 py-2.5 text-sm leading-relaxed text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            O orçamento mudou nos dois aparelhos ao mesmo tempo. Escolha o que fazer — enquanto isso, o envio
            automático fica pausado e nada é perdido.
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <VersionSummary icon={Smartphone} title="Neste aparelho" state={conflict.local} highlight />
            <VersionSummary icon={Cloud} title="Na nuvem (GitHub)" state={conflict.remote} />
          </div>
          <div className="space-y-2">
            <button
              type="button"
              onClick={() => void handleResolve('merge')}
              disabled={busy !== null}
              className="w-full rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 disabled:opacity-60"
            >
              {busy === 'merge' ? 'Mesclando…' : 'Mesclar (recomendado)'}
            </button>
            <button
              type="button"
              onClick={() => void handleResolve('remote')}
              disabled={busy !== null}
              className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-600 transition hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800 disabled:opacity-60"
            >
              {busy === 'remote' ? 'Aplicando…' : 'Usar versão da nuvem'}
            </button>
            <button
              type="button"
              onClick={() => void handleResolve('force')}
              disabled={busy !== null}
              className="w-full rounded-xl border border-rose-200 px-4 py-2.5 text-sm font-semibold text-rose-600 transition hover:bg-rose-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 dark:border-rose-500/40 dark:text-rose-400 dark:hover:bg-rose-500/10 disabled:opacity-60"
            >
              {busy === 'force' ? 'Enviando…' : 'Enviar meus dados mesmo assim'}
            </button>
            <p className="text-center text-xs leading-relaxed text-slate-500 dark:text-zinc-400">
              “Enviar meus dados mesmo assim” sobrescreve a versão da nuvem — o outro aparelho perde as alterações
              dele.
            </p>
          </div>
        </div>
      )}
    </Modal>
  );
}
