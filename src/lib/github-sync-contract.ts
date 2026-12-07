// ── Ponte da UI com o contrato de sincronização GitHub ────────────────────
// O AppContext expõe (ou vai expor) a API de sync do GitHub com exatamente
// estes nomes. Este arquivo é SÓ a ponte de tipos da UI: ele lê os campos
// do contexto quando existirem e usa valores seguros quando ainda não
// existirem (motor de sync ainda não entregue), para a UI compilar e
// degradar com elegância ("Não conectado", botões inertes) em vez de
// quebrar. NÃO duplica o motor de sync: não guarda token, não chama a
// API do GitHub, não persiste nada — tudo isso é do AppContext /
// github-sync.ts (outro agente). Quando o AppContext entregar o contrato,
// basta apagar os fallbacks daqui — os nomes usados já são os do contrato.

import type { AppState } from '../types';
import { useApp } from '../store/AppContext';

export type SyncStatus =
  | 'nao-conectado'
  | 'sincronizado'
  | 'salvando'
  | 'offline'
  | 'conflito'
  | 'erro';

export interface GithubConfig {
  owner: string;
  repo: string;
  branch: string;
  hasToken: boolean;
}

export interface SyncConflict {
  local: AppState;
  remote: AppState;
  remoteSha: string;
}

export interface GithubSyncApi {
  syncStatus: SyncStatus;
  syncError: string | null;
  githubConfig: GithubConfig | null;
  githubRepoPrivate: boolean | null;
  syncNow: () => Promise<void>;
  saveGithubConfig: (cfg: {
    owner: string;
    repo: string;
    branch?: string;
    token: string;
  }) => Promise<{ ok: boolean; error?: string; isPrivate?: boolean }>;
  clearGithubConfig: () => void;
  conflict: SyncConflict | null;
  resolveConflict: (mode: 'merge' | 'remote' | 'force') => Promise<void>;
  showGithubSetup: boolean;
  setShowGithubSetup: (v: boolean) => void;
  /** Dispensar o modal de primeiro acesso (não mostrar de novo). Opcional. */
  dismissGithubSetup?: () => void;
}

/**
 * Lê a API de sync do AppContext. Enquanto o motor ainda não foi
 * entregue, devolve os valores "desconectado" e funções inertes — a UI
 * mostra "Não conectado" e o botão de conectar avisa que o motor ainda
 * não está disponível, em vez de travar o app.
 */
export function useGithubSync(): GithubSyncApi {
  const app = useApp() as unknown as Partial<GithubSyncApi>;
  return {
    syncStatus: app.syncStatus ?? 'nao-conectado',
    syncError: app.syncError ?? null,
    githubConfig: app.githubConfig ?? null,
    githubRepoPrivate: app.githubRepoPrivate ?? null,
    syncNow: app.syncNow ?? (async () => {}),
    saveGithubConfig:
      app.saveGithubConfig ??
      (async () => ({
        ok: false,
        error: 'A sincronização com o GitHub ainda não está disponível neste aparelho.',
      })),
    clearGithubConfig: app.clearGithubConfig ?? (() => {}),
    conflict: app.conflict ?? null,
    resolveConflict: app.resolveConflict ?? (async () => {}),
    showGithubSetup: app.showGithubSetup ?? false,
    setShowGithubSetup: app.setShowGithubSetup ?? (() => {}),
    dismissGithubSetup: app.dismissGithubSetup,
  };
}
