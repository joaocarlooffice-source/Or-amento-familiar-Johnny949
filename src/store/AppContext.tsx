import { createContext, useContext, useEffect, useMemo, useReducer, useState, type ReactNode } from 'react';
import type { AppState, Card, Category, Goal, PlannedCell, Transaction } from '../types';
import { loadState, saveState } from '../lib/storage';
import { mergeStates } from '../lib/share';
import { addMonthsISO, uid } from '../lib/format';

export type NewTransactionInput = Omit<Transaction, 'id' | 'createdAt' | 'updatedAt'> & {
  installments?: number; // >1: gera N parcelas mensais
  repeatMonths?: number; // recorrência: repete nos próximos N meses (inclui o mês atual)
};

type Action =
  | { type: 'ADD_TX'; tx: NewTransactionInput }
  | { type: 'UPDATE_TX'; tx: Transaction }
  | { type: 'DELETE_TX'; id: string }
  | { type: 'ADD_CARD'; card: Omit<Card, 'id'> }
  | { type: 'UPDATE_CARD'; card: Card }
  | { type: 'DELETE_CARD'; id: string }
  | { type: 'ADD_GOAL'; goal: Omit<Goal, 'id' | 'createdAt'> }
  | { type: 'UPDATE_GOAL'; goal: Goal }
  | { type: 'DELETE_GOAL'; id: string }
  | { type: 'GOAL_MOVE'; id: string; delta: number }
  | { type: 'ADD_CATEGORY'; category: Omit<Category, 'id'> }
  | { type: 'UPDATE_CATEGORY'; category: Category }
  | { type: 'DELETE_CATEGORY'; id: string }
  | { type: 'SET_PLANNED'; cell: PlannedCell }
  | { type: 'SET_OPENING_BALANCE'; value: number }
  | { type: 'SET_HOUSEHOLD'; name: string; eu: string; conjuge: string }
  | { type: 'REPLACE_STATE'; state: AppState }
  | { type: 'MERGE_STATE'; state: AppState }
  | { type: 'RESET_ALL' };

function reducer(state: AppState, action: Action): AppState {
  const now = new Date().toISOString();
  switch (action.type) {
    case 'ADD_TX': {
      const { installments, repeatMonths, ...base } = action.tx;
      const txs: Transaction[] = [];
      const n = installments && installments > 1 ? installments : repeatMonths && repeatMonths > 1 ? repeatMonths : 1;
      const groupId = n > 1 ? uid() : undefined;
      for (let i = 0; i < n; i++) {
        const date = addMonthsISO(base.date, i);
        txs.push({
          ...base,
          id: uid(),
          date,
          description: n > 1 ? `${base.description} (${i + 1}/${n})` : base.description,
          recurring: n > 1
            ? { frequency: 'mensal', installmentsTotal: installments && installments > 1 ? installments : undefined, installmentNumber: i + 1, groupId }
            : base.recurring,
          createdAt: now,
          updatedAt: now,
        });
      }
      return { ...state, transactions: [...state.transactions, ...txs] };
    }
    case 'UPDATE_TX':
      return { ...state, transactions: state.transactions.map((t) => (t.id === action.tx.id ? { ...action.tx, updatedAt: now } : t)) };
    case 'DELETE_TX':
      return { ...state, transactions: state.transactions.filter((t) => t.id !== action.id) };
    case 'ADD_CARD':
      return { ...state, cards: [...state.cards, { ...action.card, id: uid() }] };
    case 'UPDATE_CARD':
      return { ...state, cards: state.cards.map((c) => (c.id === action.card.id ? action.card : c)) };
    case 'DELETE_CARD':
      return { ...state, cards: state.cards.filter((c) => c.id !== action.id) };
    case 'ADD_GOAL':
      return { ...state, goals: [...state.goals, { ...action.goal, id: uid(), createdAt: now }] };
    case 'UPDATE_GOAL':
      return { ...state, goals: state.goals.map((g) => (g.id === action.goal.id ? action.goal : g)) };
    case 'DELETE_GOAL':
      return { ...state, goals: state.goals.filter((g) => g.id !== action.id) };
    case 'GOAL_MOVE':
      return { ...state, goals: state.goals.map((g) => (g.id === action.id ? { ...g, current: Math.max(0, g.current + action.delta) } : g)) };
    case 'ADD_CATEGORY':
      return { ...state, categories: [...state.categories, { ...action.category, id: uid() }] };
    case 'UPDATE_CATEGORY':
      return { ...state, categories: state.categories.map((c) => (c.id === action.category.id ? action.category : c)) };
    case 'DELETE_CATEGORY':
      return {
        ...state,
        categories: state.categories.filter((c) => c.id !== action.id),
        transactions: state.transactions.filter((t) => t.categoryId !== action.id),
        planned: state.planned.filter((p) => p.categoryId !== action.id),
      };
    case 'SET_PLANNED': {
      const cell = action.cell;
      const rest = state.planned.filter((p) => !(p.categoryId === cell.categoryId && p.year === cell.year && p.month === cell.month));
      return { ...state, planned: [...rest, cell] };
    }
    case 'SET_OPENING_BALANCE':
      return { ...state, openingBalance: action.value };
    case 'SET_HOUSEHOLD':
      return { ...state, householdName: action.name, memberNames: { eu: action.eu, conjuge: action.conjuge } };
    case 'REPLACE_STATE':
      return action.state;
    case 'MERGE_STATE':
      return mergeStates(state, action.state);
    case 'RESET_ALL':
      return { ...state, transactions: [], cards: [], goals: [], planned: [], openingBalance: 0 };
    default:
      return state;
  }
}

export interface ToastMsg { id: string; title: string; description?: string; kind?: 'success' | 'error' | 'info' }

interface AppContextValue {
  state: AppState;
  dispatch: React.Dispatch<Action>;
  // UI global
  page: string;
  setPage: (p: string) => void;
  privacy: boolean;
  togglePrivacy: () => void;
  dark: boolean;
  toggleDark: () => void;
  toast: (t: Omit<ToastMsg, 'id'>) => void;
  toasts: ToastMsg[];
  dismissToast: (id: string) => void;
  // modal de lançamento rápido
  quickOpen: boolean;
  setQuickOpen: (v: boolean) => void;
  editingTx: Transaction | null;
  setEditingTx: (t: Transaction | null) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, undefined, loadState);
  const [page, setPage] = useState('dashboard');
  const [privacy, setPrivacy] = useState(false);
  const [dark, setDark] = useState(() => {
    try { return localStorage.getItem('orcamento-familiar:theme') === 'dark'; } catch { return false; }
  });
  const [toasts, setToasts] = useState<ToastMsg[]>([]);
  const [quickOpen, setQuickOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);

  useEffect(() => { saveState(state); }, [state]);
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    try { localStorage.setItem('orcamento-familiar:theme', dark ? 'dark' : 'light'); } catch { /* noop */ }
  }, [dark]);

  const toast = (t: Omit<ToastMsg, 'id'>) => {
    const id = uid();
    setToasts((prev) => [...prev, { ...t, id }]);
    setTimeout(() => setToasts((prev) => prev.filter((x) => x.id !== id)), 4000);
  };

  const value = useMemo<AppContextValue>(() => ({
    state, dispatch, page, setPage,
    privacy, togglePrivacy: () => setPrivacy((p) => !p),
    dark, toggleDark: () => setDark((d) => !d),
    toast, toasts, dismissToast: (id) => setToasts((prev) => prev.filter((x) => x.id !== id)),
    quickOpen, setQuickOpen, editingTx, setEditingTx,
  }), [state, page, privacy, dark, toasts, quickOpen, editingTx]);

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp fora do AppProvider');
  return ctx;
}

// ── Exportação CSV ────────────────────────────────────────────────────────
export function transactionsToCSV(state: AppState): string {
  const header = 'Data;Descrição;Tipo;Categoria;Titular;Status;Valor (R$);Cartão\n';
  const catName = (id: string) => state.categories.find((c) => c.id === id)?.name ?? '';
  const cardName = (id?: string) => (id ? state.cards.find((c) => c.id === id)?.name ?? '' : '');
  const rows = [...state.transactions]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((t) => [
      t.date.split('-').reverse().join('/'),
      `"${t.description.replace(/"/g, '""')}"`,
      t.type === 'receita' ? 'Receita' : 'Despesa',
      catName(t.categoryId),
      t.owner,
      t.status,
      t.amount.toFixed(2).replace('.', ','),
      cardName(t.cardId),
    ].join(';'));
  return header + rows.join('\n');
}
