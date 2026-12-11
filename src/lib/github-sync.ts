// ── Sincronização via GitHub (arquivo data/financas.json) ──────────────────
// O GitHub é SÓ o armazenamento do arquivo de dados do orçamento — não há
// Supabase, Firebase nem outra hospedagem. Cada aparelho guarda o seu
// Personal Access Token (PAT) no próprio localStorage e lê/escreve o
// arquivo `data/financas.json` do repositório pela API REST do GitHub.
// O token NUNCA é logado nem gravado em código ou em arquivo do repo.
//
// Fluxo: o AppContext busca o remoto na abertura, mescla com o local por
// timestamp (mergeStatesByTimestamp) e envia as mudanças locais com
// debounce. Se o arquivo remoto mudou desde o último sha conhecido, a API
// responde 409 e o app abre o conflito para o usuário resolver.

import type { AppState, Card, Category, Goal, PlannedCell, Transaction } from '../types';

// ── Tipos ─────────────────────────────────────────────────────────────────

export interface GitHubConfig {
  owner: string;
  repo: string;
  branch?: string; // 'main' por padrão
  token: string; // PAT — só vive no localStorage de cada aparelho
}

export type SyncStatus =
  | 'nao-conectado'
  | 'sincronizado'
  | 'salvando'
  | 'offline'
  | 'conflito'
  | 'erro';

export interface PendingInfo {
  hasPendingChanges: boolean;
  lastLocalUpdate: string; // ISO
}

// ── Chaves do localStorage ────────────────────────────────────────────────

export const GITHUB_CONFIG_KEY = 'orcamento-familiar:github-config';
export const GITHUB_SHA_KEY = 'orcamento-familiar:github-sha';
export const GITHUB_PENDING_KEY = 'orcamento-familiar:github-pending';
export const GITHUB_SETUP_DISMISSED_KEY = 'orcamento-familiar:github-setup-dismissed';

const CONTENTS_PATH = 'data/financas.json';

// ── Erros ─────────────────────────────────────────────────────────────────

export type GitHubSyncErrorCode =
  | 'offline'
  | 'unauthorized'
  | 'not-found'
  | 'forbidden'
  | 'conflict'
  | 'invalid-state'
  | 'http';

/** Erro de sync com mensagem em PT-BR e um `code` estável para o app decidir. */
export class GitHubSyncError extends Error {
  code: GitHubSyncErrorCode;
  status?: number;
  constructor(message: string, code: GitHubSyncErrorCode, status?: number) {
    super(message);
    this.name = 'GitHubSyncError';
    this.code = code;
    this.status = status;
  }
}

/** 409 do GitHub: o arquivo remoto mudou desde o sha que conhecíamos. */
export class GitHubConflictError extends GitHubSyncError {
  constructor(message = 'Conflito: o arquivo no GitHub mudou desde a última sincronização.') {
    super(message, 'conflict', 409);
    this.name = 'GitHubConflictError';
  }
}

function isOfflineError(err: unknown): boolean {
  // fetch rejeita com TypeError quando não há rede / DNS / CORS bloqueado.
  return err instanceof TypeError;
}

// ── Base64 UTF-8 seguro ───────────────────────────────────────────────────

export function encodeBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  if (typeof btoa !== 'undefined') return btoa(binary);
  const maybeBuffer = (globalThis as unknown as { Buffer?: { from: (b: Uint8Array) => { toString: (e: string) => string } } }).Buffer;
  if (maybeBuffer) return maybeBuffer.from(bytes).toString('base64');
  throw new Error('Codificação base64 indisponível neste ambiente.');
}

export function decodeBase64(b64: string): string {
  const clean = b64.replace(/\s/g, '');
  let bytes: Uint8Array;
  if (typeof atob !== 'undefined') {
    const binary = atob(clean);
    bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  } else {
    const maybeBuffer = (globalThis as unknown as { Buffer?: { from: (s: string, e: string) => Uint8Array } }).Buffer;
    if (!maybeBuffer) throw new Error('Decodificação base64 indisponível neste ambiente.');
    bytes = new Uint8Array(maybeBuffer.from(clean, 'base64'));
  }
  return new TextDecoder('utf-8').decode(bytes);
}

// ── Persistência local (config / sha / pending) ───────────────────────────

export function loadGithubConfig(): GitHubConfig | null {
  try {
    const raw = localStorage.getItem(GITHUB_CONFIG_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<GitHubConfig>;
    if (!parsed.owner || !parsed.repo || !parsed.token) return null;
    return {
      owner: parsed.owner,
      repo: parsed.repo,
      branch: parsed.branch || 'main',
      token: parsed.token,
    };
  } catch {
    return null;
  }
}

export function saveGithubConfig(config: GitHubConfig): void {
  try {
    localStorage.setItem(
      GITHUB_CONFIG_KEY,
      JSON.stringify({
        owner: config.owner,
        repo: config.repo,
        branch: config.branch || 'main',
        token: config.token,
      }),
    );
  } catch {
    // armazenamento indisponível — o app segue em modo local
  }
}

export function clearGithubConfig(): void {
  try {
    localStorage.removeItem(GITHUB_CONFIG_KEY);
    localStorage.removeItem(GITHUB_SHA_KEY);
    localStorage.removeItem(GITHUB_PENDING_KEY);
  } catch {
    // noop
  }
}

export function loadSha(): string | null {
  try {
    return localStorage.getItem(GITHUB_SHA_KEY);
  } catch {
    return null;
  }
}

export function saveSha(sha: string): void {
  try {
    localStorage.setItem(GITHUB_SHA_KEY, sha);
  } catch {
    // noop
  }
}

export function loadPending(): PendingInfo {
  try {
    const raw = localStorage.getItem(GITHUB_PENDING_KEY);
    if (!raw) return { hasPendingChanges: false, lastLocalUpdate: '' };
    const parsed = JSON.parse(raw) as Partial<PendingInfo>;
    return {
      hasPendingChanges: parsed.hasPendingChanges === true,
      lastLocalUpdate: typeof parsed.lastLocalUpdate === 'string' ? parsed.lastLocalUpdate : '',
    };
  } catch {
    return { hasPendingChanges: false, lastLocalUpdate: '' };
  }
}

export function savePending(pending: PendingInfo): void {
  try {
    localStorage.setItem(GITHUB_PENDING_KEY, JSON.stringify(pending));
  } catch {
    // noop
  }
}

export function clearPending(): void {
  try {
    localStorage.removeItem(GITHUB_PENDING_KEY);
  } catch {
    // noop
  }
}

// ── Validação do AppState v1 (mesma regra de lib/share.ts) ───────────────

function isValidState(value: unknown): value is AppState {
  if (!value || typeof value !== 'object') return false;
  const s = value as Partial<AppState>;
  return (
    s.version === 1 &&
    Array.isArray(s.transactions) &&
    Array.isArray(s.categories) &&
    Array.isArray(s.cards) &&
    Array.isArray(s.goals) &&
    Array.isArray(s.planned)
  );
}

function parseRemoteContent(content: string): AppState {
  let parsed: unknown;
  try {
    parsed = JSON.parse(decodeBase64(content));
  } catch {
    throw new GitHubSyncError(
      'O arquivo data/financas.json no GitHub não é um JSON válido.',
      'invalid-state',
    );
  }
  if (!isValidState(parsed)) {
    throw new GitHubSyncError(
      'O arquivo data/financas.json no GitHub não é um orçamento válido (AppState v1).',
      'invalid-state',
    );
  }
  return parsed;
}

// ── API do GitHub ─────────────────────────────────────────────────────────

function contentsUrl(config: GitHubConfig): string {
  return `https://api.github.com/repos/${encodeURIComponent(config.owner)}/${encodeURIComponent(config.repo)}/contents/${CONTENTS_PATH}`;
}

function authHeaders(config: GitHubConfig): Record<string, string> {
  return {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${config.token}`,
  };
}

interface ContentsResponse {
  sha: string;
  content?: string;
  encoding?: string;
}

function errorForStatus(status: number): GitHubSyncError {
  switch (status) {
    case 401:
      return new GitHubSyncError('Token inválido ou expirado', 'unauthorized', 401);
    case 403:
      return new GitHubSyncError('Acesso negado ou limite da API', 'forbidden', 403);
    case 404:
      return new GitHubSyncError(
        'Repositório ou arquivo data/financas.json não encontrado',
        'not-found',
        404,
      );
    default:
      return new GitHubSyncError(`Falha na comunicação com o GitHub (HTTP ${status}).`, 'http', status);
  }
}

/**
 * Baixa o `data/financas.json` do repositório. O `fetchFn` existe para os
 * testes (fetch mockado) — em produção é o `fetch` global.
 */
export async function fetchRemote(
  config: GitHubConfig,
  fetchFn: typeof fetch = fetch,
): Promise<{ state: AppState; sha: string }> {
  let res: Response;
  try {
    res = await fetchFn(contentsUrl(config), { headers: authHeaders(config) });
  } catch (err) {
    if (isOfflineError(err)) {
      throw new GitHubSyncError('Sem conexão com a internet.', 'offline');
    }
    throw err;
  }
  if (!res.ok) throw errorForStatus(res.status);
  const data = (await res.json()) as ContentsResponse;
  if (!data.content || !data.sha) {
    throw new GitHubSyncError(
      'O arquivo data/financas.json no GitHub não é um orçamento válido (AppState v1).',
      'invalid-state',
    );
  }
  return { state: parseRemoteContent(data.content), sha: data.sha };
}

/**
 * Envia o estado atual para o `data/financas.json`. Passar `sha: null`
 * quando o arquivo ainda não existe (criação). 409 vira GitHubConflictError.
 */
export async function pushRemote(
  config: GitHubConfig,
  state: AppState,
  sha: string | null,
  fetchFn: typeof fetch = fetch,
): Promise<{ sha: string }> {
  const date = new Date().toISOString().slice(0, 10);
  const body: Record<string, unknown> = {
    message: `chore: atualizar financas.json (${date})`,
    content: encodeBase64(JSON.stringify(state, null, 2)),
    branch: config.branch || 'main',
  };
  if (sha) body.sha = sha;

  let res: Response;
  try {
    res = await fetchFn(contentsUrl(config), {
      method: 'PUT',
      headers: { ...authHeaders(config), 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch (err) {
    if (isOfflineError(err)) {
      throw new GitHubSyncError('Sem conexão com a internet.', 'offline');
    }
    throw err;
  }
  if (res.status === 409) {
    throw new GitHubConflictError();
  }
  if (!res.ok) throw errorForStatus(res.status);
  const data = (await res.json()) as { content?: { sha?: string }; sha?: string };
  const newSha = data.content?.sha ?? data.sha;
  if (!newSha) {
    throw new GitHubSyncError('O GitHub não retornou o identificador da nova versão do arquivo.', 'http');
  }
  return { sha: newSha };
}

/**
 * Descobre se o repositório é privado ou público. Retorna `null` se não
 * for possível verificar (sem rede, repo inexistente etc.) — nunca quebra.
 */
export async function getRepoVisibility(
  config: GitHubConfig,
  fetchFn: typeof fetch = fetch,
): Promise<'private' | 'public' | null> {
  try {
    const res = await fetchFn(
      `https://api.github.com/repos/${encodeURIComponent(config.owner)}/${encodeURIComponent(config.repo)}`,
      { headers: authHeaders(config) },
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { private?: boolean };
    if (typeof data.private !== 'boolean') return null;
    return data.private ? 'private' : 'public';
  } catch {
    return null;
  }
}

// ── Merge por timestamp (NOVO — diferente do mergeStates de share.ts) ─────

/**
 * Mescla o estado local com o remoto, item a item, sem perder nada:
 *
 * - categories/transactions/cards/goals: união por `id`; quando o item
 *   existe nos dois lados, vence o que tem `updatedAt` maior. Category,
 *   Card e Goal NÃO têm `updatedAt` — nesses casos o local vence quando o
 *   id já existe localmente, e o remoto só entra quando o id é novo.
 *   (Limitação conhecida: exclusões não são propagadas — um item apagado
 *   num aparelho volta na próxima mescla, porque a união não tem
 *   "tombstones".)
 * - planned: chave `categoryId|year|month`; o local vence quando a célula
 *   existe nos dois lados, e só entram as células remotas ausentes.
 * - householdName/memberNames/openingBalance: vencem os do remoto apenas
 *   quando o local está zerado (0 lançamentos); senão, mantêm-se os locais.
 * - createdAt: mantém-se o do local (ou o do remoto se o local não tiver).
 */
export function mergeStatesByTimestamp(local: AppState, remote: AppState): AppState {
  const byId = <T extends { id: string }>(list: T[]): Map<string, T> =>
    new Map(list.map((x) => [x.id, x]));

  const txTime = (t: Transaction): string => t.updatedAt || t.createdAt || '';

  // Transações: vence o updatedAt maior (empate fica com o local).
  const txMap = byId(local.transactions);
  for (const r of remote.transactions) {
    const l = txMap.get(r.id);
    if (!l || txTime(r) > txTime(l)) txMap.set(r.id, r);
  }

  // Categorias, cartões e metas: sem updatedAt — local vence se o id existe.
  const mergeNoTimestamp = <T extends { id: string }>(localList: T[], remoteList: T[]): T[] => {
    const map = byId(localList);
    for (const r of remoteList) {
      if (!map.has(r.id)) map.set(r.id, r);
    }
    return [...map.values()];
  };

  // Planned: local vence quando a célula existe nos dois lados.
  const plannedKeys = new Set(local.planned.map((p) => plannedKey(p)));
  const planned: PlannedCell[] = [
    ...local.planned,
    ...remote.planned.filter((p) => !plannedKeys.has(plannedKey(p))),
  ];

  // Meses fechados: união por ano|mês; quando o mês existe nos dois
  // lados, vence o registro com closedAt maior (reabrir e fechar de novo
  // gera um registro mais recente). Mesma limitação das exclusões: um mês
  // reaberto num aparelho pode voltar como fechado na mescla, se o outro
  // aparelho ainda tiver o registro.
  const closedKeys = new Map((local.closedMonths ?? []).map((c) => [`${c.year}|${c.month}`, c]));
  for (const r of remote.closedMonths ?? []) {
    const key = `${r.year}|${r.month}`;
    const l = closedKeys.get(key);
    if (!l || (r.closedAt || '') > (l.closedAt || '')) closedKeys.set(key, r);
  }
  const closedMonths = [...closedKeys.values()];

  // Nome da família, nomes dos membros e saldo inicial: remoto só vence
  // quando o local está zerado (nenhum lançamento).
  const localIsEmpty = local.transactions.length === 0;
  const householdName = localIsEmpty ? remote.householdName : local.householdName;
  const memberNames = localIsEmpty ? remote.memberNames : local.memberNames;
  const openingBalance = localIsEmpty ? remote.openingBalance : local.openingBalance;

  const categories: Category[] = mergeNoTimestamp(local.categories, remote.categories);
  const cards: Card[] = mergeNoTimestamp(local.cards, remote.cards);
  const goals: Goal[] = mergeNoTimestamp(local.goals, remote.goals);

  return {
    version: 1,
    categories,
    transactions: [...txMap.values()],
    cards,
    goals,
    planned,
    householdName,
    memberNames,
    openingBalance,
    closedMonths,
    createdAt: local.createdAt || remote.createdAt,
  };
}

function plannedKey(p: PlannedCell): string {
  return `${p.categoryId}|${p.year}|${p.month}`;
}
