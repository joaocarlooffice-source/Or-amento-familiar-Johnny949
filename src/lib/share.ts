// ── Arquivo compartilhável do orçamento ────────────────────────────────────
// Formato próprio (.orcamento.json): UM arquivo com TODOS os dados e
// orçamentos da família — lançamentos, categorias (com teto mensal),
// cartões, metas/caixinhas e valores planejados da grade de 12 meses.
// Serve para enviar por WhatsApp/e-mail e importar no app de outro
// membro da família. NÃO é sincronização em tempo real: quando o
// orçamento mudar, é preciso gerar e enviar um arquivo novo.
// O backup JSON legado (AppState cru, version 1) continua sendo aceito
// na importação, para não quebrar arquivos gerados pela v1.

import type { AppState } from '../types';
import { createEmptyState } from './storage';
import { toISODate } from './format';

export const SHARE_APP = 'orcamento-familiar';
export const SHARE_FORMAT = 'orcamento-familiar-share';
export const SHARE_VERSION = 1;
export const SHARE_EXTENSION = '.orcamento.json';

export interface ShareSummary {
  transactions: number;
  categories: number;
  cards: number;
  goals: number;
  plannedCells: number;
}

export interface ShareEnvelope {
  app: typeof SHARE_APP;
  format: typeof SHARE_FORMAT;
  version: typeof SHARE_VERSION;
  exportedAt: string; // ISO
  householdName: string;
  summary: ShareSummary;
  data: AppState;
}

export interface ParsedShare {
  state: AppState;
  summary: ShareSummary;
  exportedAt: string;
  householdName: string;
  legacy: boolean; // true quando veio do backup JSON antigo (sem envelope)
}

export function buildShareSummary(state: AppState): ShareSummary {
  return {
    transactions: state.transactions.length,
    categories: state.categories.length,
    cards: state.cards.length,
    goals: state.goals.length,
    plannedCells: state.planned.length,
  };
}

export function buildShareFile(state: AppState): {
  filename: string;
  content: string;
  summary: ShareSummary;
  exportedAt: string;
} {
  const exportedAt = new Date().toISOString();
  const envelope: ShareEnvelope = {
    app: SHARE_APP,
    format: SHARE_FORMAT,
    version: SHARE_VERSION,
    exportedAt,
    householdName: state.householdName || 'Nossa Família',
    summary: buildShareSummary(state),
    data: state,
  };
  return {
    filename: `orcamento-familiar-${toISODate(new Date())}${SHARE_EXTENSION}`,
    content: JSON.stringify(envelope, null, 2),
    summary: envelope.summary,
    exportedAt,
  };
}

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

function normalizeState(value: AppState): AppState {
  // Preenche campos ausentes com o estado vazio, sem inventar valores.
  return { ...createEmptyState(), ...value, version: 1 };
}

/**
 * Aceita o envelope novo (.orcamento.json) e o backup JSON legado
 * (AppState cru, version 1). Lança Error com mensagem em PT-BR se inválido.
 */
export function parseShareFile(raw: string): ParsedShare {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('Arquivo inválido: não é um arquivo JSON válido.');
  }
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Arquivo inválido: não é um arquivo do Orçamento Familiar.');
  }
  const obj = parsed as Record<string, unknown>;

  // Envelope novo
  if (obj.format === SHARE_FORMAT) {
    if (obj.app !== SHARE_APP || obj.version !== SHARE_VERSION || !isValidState(obj.data)) {
      throw new Error('Arquivo inválido: versão do arquivo não suportada ou dados incompletos.');
    }
    const state = normalizeState(obj.data);
    return {
      state,
      summary: buildShareSummary(state),
      exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : new Date().toISOString(),
      householdName: typeof obj.householdName === 'string' ? obj.householdName : state.householdName,
      legacy: false,
    };
  }

  // Backup JSON legado (AppState cru)
  if (isValidState(parsed)) {
    const state = normalizeState(parsed);
    return {
      state,
      summary: buildShareSummary(state),
      exportedAt: state.createdAt,
      householdName: state.householdName,
      legacy: true,
    };
  }

  throw new Error('Arquivo inválido: não é um arquivo do Orçamento Familiar (.orcamento.json ou backup JSON).');
}

/**
 * Mescla os dados importados com os atuais, sem duplicar nada por id.
 * Categorias, lançamentos, cartões e metas: entram só os ids que ainda
 * não existem. Valores planejados: entram só as células (categoria+mês)
 * que ainda não existem. Nome da família e saldo inicial NÃO são
 * mesclados — só entram na substituição total.
 */
export function mergeStates(current: AppState, imported: AppState): AppState {
  const hasId = <T extends { id: string }>(list: T[]) => new Set(list.map((x) => x.id));
  const catIds = hasId(current.categories);
  const txIds = hasId(current.transactions);
  const cardIds = hasId(current.cards);
  const goalIds = hasId(current.goals);
  const plannedKeys = new Set(current.planned.map((p) => `${p.categoryId}|${p.year}|${p.month}`));
  // Meses fechados: união por ano|mês; vence o registro mais recente.
  const closedKeys = new Map((current.closedMonths ?? []).map((c) => [`${c.year}|${c.month}`, c]));
  for (const r of imported.closedMonths ?? []) {
    const key = `${r.year}|${r.month}`;
    const l = closedKeys.get(key);
    if (!l || (r.closedAt || '') > (l.closedAt || '')) closedKeys.set(key, r);
  }

  return {
    ...current,
    categories: [...current.categories, ...imported.categories.filter((c) => !catIds.has(c.id))],
    transactions: [...current.transactions, ...imported.transactions.filter((t) => !txIds.has(t.id))],
    cards: [...current.cards, ...imported.cards.filter((c) => !cardIds.has(c.id))],
    goals: [...current.goals, ...imported.goals.filter((g) => !goalIds.has(g.id))],
    planned: [
      ...current.planned,
      ...imported.planned.filter((p) => !plannedKeys.has(`${p.categoryId}|${p.year}|${p.month}`)),
    ],
    closedMonths: [...closedKeys.values()],
  };
}
