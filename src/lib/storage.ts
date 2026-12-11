import type { AppState } from '../types';
import { SEED_CATEGORIES } from '../data/seed-categories';
import { uid } from './format';

export const STORAGE_KEY = 'orcamento-familiar:v1';

export function createEmptyState(): AppState {
  const now = new Date().toISOString();
  return {
    version: 1,
    categories: SEED_CATEGORIES.map((c) => ({ ...c, id: uid() })),
    transactions: [],
    cards: [],
    goals: [],
    planned: [],
    householdName: 'Nossa Família',
    memberNames: { eu: 'Eu', conjuge: 'Cônjuge' },
    openingBalance: 0,
    closedMonths: [],
    createdAt: now,
  };
}

export function loadState(): AppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createEmptyState();
    const parsed = JSON.parse(raw) as AppState;
    if (parsed.version !== 1) return createEmptyState();
    return { ...createEmptyState(), ...parsed };
  } catch {
    return createEmptyState();
  }
}

export function saveState(state: AppState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // armazenamento indisponível (modo privado etc.) — app segue em memória
  }
}

export function exportJSON(state: AppState): string {
  return JSON.stringify(state, null, 2);
}

export function importJSON(raw: string): AppState {
  const parsed = JSON.parse(raw) as AppState;
  if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.transactions)) {
    throw new Error('Arquivo de backup inválido.');
  }
  return { ...createEmptyState(), ...parsed, version: 1 };
}
