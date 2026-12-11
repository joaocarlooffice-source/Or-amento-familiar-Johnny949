import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from 'react';
import type { AppState, Card, Category, ClosedMonth, Goal, PlannedCell, Transaction, TxStatus, TxType } from '../types';
import { loadState, saveState } from '../lib/storage';
import { mergeStates } from '../lib/share';
import {
  clearGithubConfig as clearStoredGithubConfig,
  clearPending,
  fetchRemote,
  getRepoVisibility,
  GitHubConflictError,
  GitHubSyncError,
  loadGithubConfig,
  loadPending,
  loadSha,
  mergeStatesByTimestamp,
  pushRemote,
  saveGithubConfig as saveStoredGithubConfig,
  savePending,
  saveSha,
  GITHUB_SETUP_DISMISSED_KEY,
  type GitHubConfig,
  type SyncStatus,
} from '../lib/github-sync';
import { addMonthsISO, uid } from '../lib/format';
import { expandNewTransaction } from '../lib/tx-expand';
import { followingGroupTransactions, hasInstallmentSuffix, stripInstallmentSuffix } from '../lib/tx-group';
import { applyAccent, applyThemeColor, loadAccent, type AccentId } from '../lib/theme';
import { loadResumoChartColors, saveResumoChartColors, type ResumoChartColors } from '../lib/resumo-chart';

export type ThemeMode = 'claro' | 'escuro' | 'sistema' | 'pretao';

/** Modo de interface: 'simples' mostra só o essencial (resumo, receitas,
    despesas e lançamentos do mês, formulário curto); 'completo' é o app
    como é hoje. Guardado só neste aparelho (localStorage). */
export type InterfaceMode = 'simples' | 'completo';

function loadInterfaceMode(): InterfaceMode {
  try {
    if (localStorage.getItem('orcamento-familiar:interface-mode') === 'simples') return 'simples';
  } catch {
    // armazenamento indisponível — segue com o padrão
  }
  return 'completo';
}

/** Lê o modo salvo; migra o formato antigo ('dark'/'light'). */
function loadThemeMode(): ThemeMode {
  try {
    const raw = localStorage.getItem('orcamento-familiar:theme');
    if (raw === 'claro' || raw === 'escuro' || raw === 'sistema' || raw === 'pretao') return raw;
    if (raw === 'dark') return 'escuro';
    if (raw === 'light') return 'claro';
  } catch {
    // armazenamento indisponível — segue com o padrão
  }
  return 'claro';
}

export type NewTransactionInput = Omit<Transaction, 'id' | 'createdAt' | 'updatedAt'> & {
  installments?: number; // >1: gera N parcelas mensais
  repeatMonths?: number; // recorrência: repete nos próximos N meses (inclui o mês atual)
  firstInstallment?: number; // parcela atual (2..N): gera só de firstInstallment até N
  /** true: com Efetivada ligada, todas as parcelas geradas entram como Pagas. */
  payFollowing?: boolean;
};

type Action =
  | { type: 'ADD_TX'; tx: NewTransactionInput }
  | { type: 'UPDATE_TX'; tx: Transaction }
  | { type: 'UPDATE_TX_AND_FOLLOWING_STATUS'; id: string; status: TxStatus }
  /** Reaplica o parcelamento a partir da parcela editada (tx): quantidade,
      valor e data valem para ela e as seguintes; as anteriores nunca mudam.
      groupId é o grupo original (tx pode já não ter recurring, ex.: N=1). */
  | { type: 'UPDATE_INSTALLMENT_PLAN'; tx: Transaction; groupId: string }
  | { type: 'DELETE_TX'; id: string }
  | { type: 'DELETE_TX_AND_FOLLOWING'; id: string }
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
  /** Registra o mês como fechado (com o resumo final). Re-fechar o mesmo
      mês substitui o registro (nova data e novo resumo). */
  | { type: 'CLOSE_MONTH'; record: ClosedMonth }
  /** Reabre o mês: remove o registro de fechamento. Os lançamentos não
      mudam (nem os status marcados no fechamento). */
  | { type: 'REOPEN_MONTH'; year: number; month: number }
  /** Envia o que sobrou do mês fechado para uma meta (aporte): soma ao
      progresso da meta e registra o envio no mês, para não enviar duas
      vezes. Não cria lançamento nem despesa. */
  | { type: 'SEND_MONTH_LEFTOVER'; year: number; month: number; goalId: string; goalName: string; amount: number }
  | { type: 'REPLACE_STATE'; state: AppState }
  | { type: 'MERGE_STATE'; state: AppState }
  | { type: 'RESET_ALL' };

/** Extrai o id da meta de um endpoint 'meta:<goalId>' (ou null). */
function goalIdOf(endpoint: string | undefined): string | null {
  if (!endpoint || !endpoint.startsWith('meta:')) return null;
  const id = endpoint.slice('meta:'.length);
  return id === '' ? null : id;
}

/**
 * Aplica os movimentos de meta de uma transferência: soma ao goal de
 * destino e subtrai do goal de origem (sem deixar negativo — mesmo
 * limite do GOAL_MOVE). Endpoints que não são meta não mexem em nada.
 */
function applyTransferGoals(
  goals: Goal[],
  transferFrom: string | undefined,
  transferTo: string | undefined,
  amount: number,
): Goal[] {
  const fromId = goalIdOf(transferFrom);
  const toId = goalIdOf(transferTo);
  if (!fromId && !toId) return goals;
  return goals.map((g) => {
    let current = g.current;
    if (toId === g.id) current += amount;
    if (fromId === g.id) current = Math.max(0, current - amount);
    return current === g.current ? g : { ...g, current };
  });
}

/**
 * Inverso de applyTransferGoals: soma de volta o que foi subtraído da
 * origem e subtrai o que foi somado ao destino (sem negativar).
 */
function revertTransferGoals(
  goals: Goal[],
  transferFrom: string | undefined,
  transferTo: string | undefined,
  amount: number,
): Goal[] {
  const fromId = goalIdOf(transferFrom);
  const toId = goalIdOf(transferTo);
  if (!fromId && !toId) return goals;
  return goals.map((g) => {
    let current = g.current;
    if (fromId === g.id) current += amount;
    if (toId === g.id) current = Math.max(0, current - amount);
    return current === g.current ? g : { ...g, current };
  });
}

export function reducer(state: AppState, action: Action): AppState {
  const now = new Date().toISOString();
  switch (action.type) {
    case 'ADD_TX': {
      const { installments, repeatMonths, firstInstallment, ...base } = action.tx;
      // Transferência: UM único lançamento — parcelas e repetições ignoradas.
      if (base.type === 'transferencia') {
        const tx: Transaction = { ...base, id: uid(), createdAt: now, updatedAt: now };
        return {
          ...state,
          transactions: [...state.transactions, tx],
          goals: applyTransferGoals(state.goals, base.transferFrom, base.transferTo, base.amount),
        };
      }
      // Expansão em parcelas/repetição: só a primeira gerada herda o
      // status informado (ex.: 'pago' com Efetivada ligada); as
      // seguintes entram como pendente — ver src/lib/tx-expand.ts.
      const txs = expandNewTransaction(action.tx, now);
      return { ...state, transactions: [...state.transactions, ...txs] };
    }
    case 'UPDATE_TX':
      // Limitação conhecida: editar uma transferência NÃO reverte nem
      // reaplica os movimentos de meta (valor, origem ou destino). O
      // saldo da meta só muda na criação (ADD_TX) e na exclusão
      // (DELETE_TX) da transferência.
      return { ...state, transactions: state.transactions.map((t) => (t.id === action.tx.id ? { ...action.tx, updatedAt: now } : t)) };
    case 'UPDATE_TX_AND_FOLLOWING_STATUS': {
      // Muda o status desta parcela E das seguintes do mesmo grupo.
      // As anteriores nunca mudam.
      const tx = state.transactions.find((t) => t.id === action.id);
      if (!tx) return state;
      const ids = new Set([
        tx.id,
        ...followingGroupTransactions(state.transactions, tx).map((t) => t.id),
      ]);
      return {
        ...state,
        transactions: state.transactions.map((t) =>
          ids.has(t.id) ? { ...t, status: action.status, updatedAt: now } : t,
        ),
      };
    }
    case 'UPDATE_INSTALLMENT_PLAN': {
      // Edição do parcelamento: quantidade, valor e data valem para a
      // parcela editada e as seguintes; as anteriores nunca mudam.
      // Âncora é o número ORIGINAL da parcela (do estado, não do tx
      // editado — a edição pode ter renumerado a parcela atual).
      const edited = action.tx;
      const existing = state.transactions.find((t) => t.id === edited.id);
      if (!existing || !action.groupId) return state;
      const anchor = existing.recurring?.installmentNumber ?? 1;
      const newTotal = edited.recurring?.installmentsTotal ?? 1;
      // Segurança: o número da parcela atual nunca passa do total novo
      // (o formulário já impede, com validação e clamp).
      const newNumber = Math.min(edited.recurring?.installmentNumber ?? anchor, newTotal);
      if (newTotal < 1 || newNumber < 1) return state;
      const editedFixed: Transaction =
        edited.recurring && edited.recurring.installmentNumber !== newNumber
          ? { ...edited, recurring: { ...edited.recurring, installmentNumber: newNumber } }
          : edited;
      const group = state.transactions.filter((t) => t.recurring?.groupId === action.groupId);
      const following = group.filter(
        (t) => t.id !== edited.id && (t.recurring?.installmentNumber ?? 0) > anchor,
      );
      const maxNumber = Math.max(anchor, ...group.map((t) => t.recurring?.installmentNumber ?? 0));
      // Seguintes que permanecem no plano: novo valor, novas datas
      // (mensais a partir da data nova da parcela atual) e novo total.
      // A descrição ganha o sufixo do plano novo (só se já tinha um).
      const kept = new Map<string, Transaction>();
      for (const t of following) {
        const n = t.recurring!.installmentNumber!;
        if (n > newTotal) continue; // fora do plano novo — excluída abaixo
        kept.set(t.id, {
          ...t,
          amount: edited.amount,
          date: addMonthsISO(edited.date, n - newNumber),
          description: hasInstallmentSuffix(t.description)
            ? `${stripInstallmentSuffix(t.description)} (${n}/${newTotal})`
            : t.description,
          recurring: { ...t.recurring!, installmentsTotal: newTotal },
          updatedAt: now,
        });
      }
      // Parcelas novas: dos números depois do maior existente até o total.
      const created: Transaction[] = [];
      for (let n = maxNumber + 1; n <= newTotal; n++) {
        created.push({
          ...editedFixed,
          id: uid(),
          date: addMonthsISO(edited.date, n - newNumber),
          description: `${stripInstallmentSuffix(edited.description)} (${n}/${newTotal})`,
          amount: edited.amount,
          status: 'pendente',
          recurring: { frequency: 'mensal', installmentsTotal: newTotal, installmentNumber: n, groupId: action.groupId },
          createdAt: now,
          updatedAt: now,
        });
      }
      // Exclui as seguintes fora do plano novo; atualiza a parcela
      // editada e as seguintes que permanecem.
      const transactions = state.transactions
        .filter(
          (t) =>
            !(
              t.recurring?.groupId === action.groupId &&
              t.id !== edited.id &&
              (t.recurring?.installmentNumber ?? 0) > anchor &&
              (t.recurring?.installmentNumber ?? 0) > newTotal
            ),
        )
        .map((t) => {
          if (t.id === edited.id) return { ...editedFixed, updatedAt: now };
          return kept.get(t.id) ?? t;
        });
      return { ...state, transactions: [...transactions, ...created] };
    }
    case 'DELETE_TX': {
      const tx = state.transactions.find((t) => t.id === action.id);
      const transactions = state.transactions.filter((t) => t.id !== action.id);
      if (!tx || tx.type !== 'transferencia') return { ...state, transactions };
      // Reverte os movimentos de meta da transferência excluída.
      // Limitação: se na criação a meta de origem tinha menos que o
      // valor, a subtração foi limitada em 0 e aqui o valor integral
      // volta para a origem.
      return {
        ...state,
        transactions,
        goals: revertTransferGoals(state.goals, tx.transferFrom, tx.transferTo, tx.amount),
      };
    }
    case 'DELETE_TX_AND_FOLLOWING': {
      // Exclui esta parcela E as seguintes do mesmo grupo. As
      // anteriores nunca são excluídas.
      const tx = state.transactions.find((t) => t.id === action.id);
      if (!tx) return state;
      const ids = new Set([
        tx.id,
        ...followingGroupTransactions(state.transactions, tx).map((t) => t.id),
      ]);
      const transactions = state.transactions.filter((t) => !ids.has(t.id));
      if (tx.type !== 'transferencia') return { ...state, transactions };
      return {
        ...state,
        transactions,
        goals: revertTransferGoals(state.goals, tx.transferFrom, tx.transferTo, tx.amount),
      };
    }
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
    case 'CLOSE_MONTH': {
      const rest = (state.closedMonths ?? []).filter(
        (c) => !(c.year === action.record.year && c.month === action.record.month),
      );
      return { ...state, closedMonths: [...rest, action.record] };
    }
    case 'REOPEN_MONTH':
      return {
        ...state,
        closedMonths: (state.closedMonths ?? []).filter(
          (c) => !(c.year === action.year && c.month === action.month),
        ),
      };
    case 'SEND_MONTH_LEFTOVER': {
      // Sem registro de fechamento ou já enviado: não faz nada (evita
      // enviar o que sobrou duas vezes).
      const record = (state.closedMonths ?? []).find(
        (c) => c.year === action.year && c.month === action.month,
      );
      if (!record || record.leftover || action.amount <= 0) return state;
      return {
        ...state,
        goals: state.goals.map((g) =>
          g.id === action.goalId ? { ...g, current: g.current + action.amount } : g,
        ),
        closedMonths: (state.closedMonths ?? []).map((c) =>
          c.year === action.year && c.month === action.month
            ? {
                ...c,
                leftover: {
                  goalId: action.goalId,
                  goalName: action.goalName,
                  amount: action.amount,
                  sentAt: now,
                },
              }
            : c,
        ),
      };
    }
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

/** Versão pública da config do GitHub — o token nunca sai do localStorage. */
export interface GithubConfigPublic {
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

interface AppContextValue {
  state: AppState;
  dispatch: React.Dispatch<Action>;
  // UI global
  page: string;
  setPage: (p: string) => void;
  /** Mês que a tela de fechamento deve abrir (o selecionado no Dashboard). */
  closingMonth: { year: number; month: number } | null;
  setClosingMonth: (m: { year: number; month: number } | null) => void;
  privacy: boolean;
  togglePrivacy: () => void;
  dark: boolean;
  toggleDark: () => void;
  themeMode: ThemeMode;
  setThemeMode: (m: ThemeMode) => void;
  /** Modo de interface (Simples / Completo) — só local, por aparelho. */
  interfaceMode: InterfaceMode;
  setInterfaceMode: (m: InterfaceMode) => void;
  accent: AccentId;
  setAccent: (a: AccentId) => void;
  /** Cores do gráfico do Resumo (tema ou neon) — só local, por aparelho. */
  chartColors: ResumoChartColors;
  setChartColors: (c: ResumoChartColors) => void;
  toast: (t: Omit<ToastMsg, 'id'>) => void;
  toasts: ToastMsg[];
  dismissToast: (id: string) => void;
  // modal de lançamento rápido
  quickOpen: boolean;
  setQuickOpen: (v: boolean) => void;
  /** Modo com que o formulário rápido abre (menu do "+"); null = padrão. */
  quickPreset: { defaultType?: TxType; defaultCardId?: string } | null;
  /** Abre o formulário rápido já no modo certo (menu do "+"). */
  openQuickAdd: (preset?: { defaultType?: TxType; defaultCardId?: string }) => void;
  editingTx: Transaction | null;
  setEditingTx: (t: Transaction | null) => void;
  /** Pop-up de exclusão de parcela: null = fechado. */
  pendingDelete: { tx: Transaction; followingCount: number } | null;
  /** Excluir um lançamento: se faz parte de um grupo parcelado com
      parcelas seguintes, abre o pop-up; senão exclui direto. */
  requestDeleteTx: (tx: Transaction) => void;
  /** Confirma o pop-up de exclusão: só esta ou esta e as seguintes. */
  confirmDeleteTx: (scope: 'only' | 'following') => void;
  cancelDeleteTx: () => void;
  // sincronização via GitHub (data/financas.json)
  syncStatus: SyncStatus;
  syncError: string | null;
  githubConfig: GithubConfigPublic | null;
  githubRepoPrivate: boolean | null;
  syncNow: () => Promise<void>;
  saveGithubConfig: (cfg: GitHubConfig) => Promise<{ ok: boolean; error?: string; isPrivate?: boolean }>;
  clearGithubConfig: () => void;
  conflict: SyncConflict | null;
  resolveConflict: (mode: 'merge' | 'remote' | 'force') => Promise<void>;
  dismissGithubSetup: () => void;
  showGithubSetup: boolean;
  setShowGithubSetup: (v: boolean) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

function toPublicConfig(cfg: GitHubConfig): GithubConfigPublic {
  return { owner: cfg.owner, repo: cfg.repo, branch: cfg.branch || 'main', hasToken: cfg.token.length > 0 };
}

function isOffline(err: unknown): boolean {
  return err instanceof GitHubSyncError && err.code === 'offline';
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, undefined, loadState);
  const [page, setPage] = useState('dashboard');
  const [closingMonth, setClosingMonth] = useState<{ year: number; month: number } | null>(null);
  const [privacy, setPrivacy] = useState(false);
  // ── Tema: modo claro/escuro/sistema + cor de destaque ──────────────────
  const [themeMode, setThemeModeState] = useState<ThemeMode>(loadThemeMode);
  // ── Modo de interface: Simples (só o essencial) ou Completo ────────
  const [interfaceMode, setInterfaceModeState] = useState<InterfaceMode>(loadInterfaceMode);
  useEffect(() => {
    try { localStorage.setItem('orcamento-familiar:interface-mode', interfaceMode); } catch { /* noop */ }
  }, [interfaceMode]);
  const [systemDark, setSystemDark] = useState(
    () =>
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches,
  );
  // Pretão é um modo escuro (as variantes dark: do Tailwind valem) com a
  // classe extra `pretao` no <html> para os sobrescritos de fundo preto
  // puro e neon em index.css. Trocar de modo não muda a cor escolhida.
  const pretao = themeMode === 'pretao';
  const dark = themeMode === 'escuro' || pretao || (themeMode === 'sistema' && systemDark);
  const [accent, setAccentState] = useState<AccentId>(loadAccent);
  // Cores do gráfico do Resumo: seguem o mesmo padrão do accent — estado
  // no contexto (reage em todas as páginas) com persistência local.
  const [chartColors, setChartColorsState] = useState<ResumoChartColors>(loadResumoChartColors);
  useEffect(() => {
    saveResumoChartColors(chartColors);
  }, [chartColors]);
  const setChartColors = useCallback((c: ResumoChartColors) => setChartColorsState(c), []);
  const [toasts, setToasts] = useState<ToastMsg[]>([]);
  // Pop-up de exclusão de parcela (ver DeleteTxModal): quando o
  // lançamento faz parte de um grupo parcelado com parcelas seguintes.
  const [pendingDelete, setPendingDelete] = useState<{
    tx: Transaction;
    followingCount: number;
  } | null>(null);
  const [quickOpen, setQuickOpenState] = useState(false);
  const [quickPreset, setQuickPreset] = useState<{ defaultType?: TxType; defaultCardId?: string } | null>(null);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);

  // Fechar o formulário rápido limpa o preset do menu do "+".
  const setQuickOpen = useCallback((v: boolean) => {
    if (!v) setQuickPreset(null);
    setQuickOpenState(v);
  }, []);
  // Menu do "+": abre o formulário já no modo certo.
  const openQuickAdd = useCallback((preset?: { defaultType?: TxType; defaultCardId?: string }) => {
    setQuickPreset(preset ?? null);
    setQuickOpenState(true);
  }, []);

  // ── Sincronização via GitHub ──────────────────────────────────────────
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(() => (loadGithubConfig() ? 'salvando' : 'nao-conectado'));
  const [syncError, setSyncError] = useState<string | null>(null);
  const [githubConfig, setGithubConfigState] = useState<GithubConfigPublic | null>(() => {
    const cfg = loadGithubConfig();
    return cfg ? toPublicConfig(cfg) : null;
  });
  const [githubRepoPrivate, setGithubRepoPrivate] = useState<boolean | null>(null);
  const [conflict, setConflict] = useState<SyncConflict | null>(null);
  const [showGithubSetup, setShowGithubSetup] = useState<boolean>(() => {
    try {
      if (loadGithubConfig()) return false;
      return localStorage.getItem(GITHUB_SETUP_DISMISSED_KEY) !== '1';
    } catch {
      return false;
    }
  });

  // Refs para ler o valor atual dentro de callbacks assíncronos sem
  // recriá-los (e sem fechar sobre um estado desatualizado).
  const stateRef = useRef(state);
  const configRef = useRef<GitHubConfig | null>(loadGithubConfig());
  const conflictRef = useRef<SyncConflict | null>(null);
  const busyRef = useRef(false); // um push por vez
  const firstRenderRef = useRef(true);
  const saveTimerRef = useRef<number | null>(null);
  // Quando o estado vem do próprio sync remoto, o auto-save deve pular
  // essa mudança para não entrar em loop (subir o que acabou de descer).
  const suppressNextSaveRef = useRef(false);

  useEffect(() => { stateRef.current = state; }, [state]);
  useEffect(() => { conflictRef.current = conflict; }, [conflict]);

  useEffect(() => { saveState(state); }, [state]);

  // Modo do sistema: acompanha a preferência do aparelho em tempo real.
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    document.documentElement.classList.toggle('pretao', pretao);
    // Barras do sistema (PWA): seguem o modo claro/escuro, não o verde fixo.
    // No pretão a barra do topo é preta (#000000, da cor do fundo).
    applyThemeColor(dark, accent, pretao);
    try { localStorage.setItem('orcamento-familiar:theme', themeMode); } catch { /* noop */ }
  }, [dark, pretao, themeMode, accent]);

  // Cor de destaque: aplica no <html> (data-accent) sempre que muda.
  useEffect(() => { applyAccent(accent); }, [accent]);

  const toast = useCallback((t: Omit<ToastMsg, 'id'>) => {
    const id = uid();
    setToasts((prev) => [...prev, { ...t, id }]);
    setTimeout(() => setToasts((prev) => prev.filter((x) => x.id !== id)), 4000);
  }, []);

  // ── Exclusão de lançamento ───────────────────────────────────────────
  // Se faz parte de um grupo parcelado com parcelas seguintes, abre o
  // pop-up (DeleteTxModal); senão exclui direto. As anteriores nunca
  // são tocadas.
  const requestDeleteTx = useCallback(
    (tx: Transaction) => {
      const following = followingGroupTransactions(state.transactions, tx);
      if (following.length === 0) {
        dispatch({ type: 'DELETE_TX', id: tx.id });
        toast({ title: 'Lançamento excluído', description: tx.description, kind: 'success' });
        return;
      }
      setPendingDelete({ tx, followingCount: following.length });
    },
    [state.transactions, toast],
  );
  const confirmDeleteTx = useCallback(
    (scope: 'only' | 'following') => {
      const pending = pendingDelete;
      if (!pending) return;
      const { tx, followingCount } = pending;
      if (scope === 'following') {
        dispatch({ type: 'DELETE_TX_AND_FOLLOWING', id: tx.id });
        toast({
          title: tx.type === 'receita' ? 'Receitas excluídas' : 'Parcelas excluídas',
          description: `${tx.description} · esta e mais ${followingCount} futura${followingCount === 1 ? '' : 's'}`,
          kind: 'success',
        });
      } else {
        dispatch({ type: 'DELETE_TX', id: tx.id });
        toast({ title: 'Lançamento excluído', description: tx.description, kind: 'success' });
      }
      setPendingDelete(null);
    },
    [pendingDelete, toast],
  );
  const cancelDeleteTx = useCallback(() => setPendingDelete(null), []);

  // Busca o remoto e abre o conflito (409 no push). Não sobrescreve nada.
  const handleConflict = useCallback(async (localState: AppState) => {
    const cfg = configRef.current;
    if (!cfg) return;
    try {
      const { state: remote, sha } = await fetchRemote(cfg);
      saveSha(sha);
      setConflict({ local: localState, remote, remoteSha: sha });
      setSyncStatus('conflito');
      setSyncError('O arquivo no GitHub mudou desde a última sincronização. Escolha como resolver.');
    } catch (err) {
      if (isOffline(err)) {
        setSyncStatus('offline');
        setSyncError('Sem conexão com a internet. As alterações serão enviadas quando a conexão voltar.');
      } else {
        setSyncStatus('erro');
        setSyncError(err instanceof Error ? err.message : 'Falha ao verificar o arquivo remoto.');
      }
    }
  }, []);

  // Tenta enviar o estado local para o GitHub com o último sha conhecido.
  const attemptPush = useCallback(async (snapshot: AppState) => {
    const cfg = configRef.current;
    if (!cfg || busyRef.current) return;
    if (conflictRef.current) return; // conflito aberto: o usuário resolve
    busyRef.current = true;
    try {
      const sha = loadSha();
      const { sha: newSha } = await pushRemote(cfg, snapshot, sha);
      saveSha(newSha);
      if (stateRef.current === snapshot) {
        clearPending();
        setSyncStatus('sincronizado');
        setSyncError(null);
      } else {
        // O estado mudou enquanto o push estava no ar — sobe a versão atual.
        savePending({ hasPendingChanges: true, lastLocalUpdate: new Date().toISOString() });
        window.setTimeout(() => { void attemptPush(stateRef.current); }, 500);
      }
    } catch (err) {
      if (err instanceof GitHubConflictError) {
        await handleConflict(snapshot);
      } else if (isOffline(err)) {
        setSyncStatus('offline');
        setSyncError('Sem conexão com a internet. As alterações serão enviadas quando a conexão voltar.');
      } else {
        setSyncStatus('erro');
        setSyncError(err instanceof Error ? err.message : 'Falha ao sincronizar com o GitHub.');
      }
    } finally {
      busyRef.current = false;
    }
  }, [handleConflict]);

  const schedulePush = useCallback((snapshot: AppState) => {
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      if (busyRef.current) {
        schedulePush(stateRef.current);
        return;
      }
      void attemptPush(snapshot);
    }, 2000);
  }, [attemptPush]);

  const syncNow = useCallback(async () => {
    const cfg = configRef.current;
    if (!cfg) {
      setSyncError('Não conectado ao GitHub. Configure a conexão em Configurações.');
      toast({
        title: 'Não conectado',
        description: 'Configure a conexão com o GitHub em Configurações.',
        kind: 'error',
      });
      return;
    }
    try {
      const { state: remote, sha } = await fetchRemote(cfg);
      saveSha(sha);
      const local = stateRef.current;
      if (loadPending().hasPendingChanges) {
        // Há mudanças locais não enviadas: sobe o local, não sobrescreve.
        await attemptPush(local);
        return;
      }
      if (JSON.stringify(remote) !== JSON.stringify(local)) {
        const merged = mergeStatesByTimestamp(local, remote);
        if (JSON.stringify(merged) !== JSON.stringify(local)) {
          suppressNextSaveRef.current = true;
          dispatch({ type: 'REPLACE_STATE', state: merged });
        }
      }
      setSyncStatus('sincronizado');
      setSyncError(null);
    } catch (err) {
      if (isOffline(err)) {
        setSyncStatus('offline');
        setSyncError('Sem conexão com a internet.');
      } else {
        setSyncStatus('erro');
        setSyncError(err instanceof Error ? err.message : 'Falha ao sincronizar.');
      }
    }
  }, [attemptPush, toast]);

  const resolveConflict = useCallback(async (mode: 'merge' | 'remote' | 'force') => {
    const cfg = configRef.current;
    const c = conflictRef.current;
    if (!cfg || !c) return;
    try {
      if (mode === 'merge') {
        const merged = mergeStatesByTimestamp(c.local, c.remote);
        const { sha: newSha } = await pushRemote(cfg, merged, c.remoteSha);
        saveSha(newSha);
        suppressNextSaveRef.current = true;
        dispatch({ type: 'REPLACE_STATE', state: merged });
      } else if (mode === 'remote') {
        suppressNextSaveRef.current = true;
        dispatch({ type: 'REPLACE_STATE', state: c.remote });
        saveSha(c.remoteSha);
      } else {
        // 'force': sobrescreve a nuvem com o estado local.
        const { sha: newSha } = await pushRemote(cfg, c.local, c.remoteSha);
        saveSha(newSha);
      }
      clearPending();
      setConflict(null);
      setSyncStatus('sincronizado');
      setSyncError(null);
    } catch (err) {
      if (err instanceof GitHubConflictError) {
        // O remoto mudou de novo enquanto resolvíamos — busca o atual.
        await handleConflict(stateRef.current);
      } else if (isOffline(err)) {
        setSyncStatus('offline');
        setSyncError('Sem conexão com a internet.');
      } else {
        setSyncStatus('erro');
        setSyncError(err instanceof Error ? err.message : 'Falha ao resolver o conflito.');
      }
    }
  }, [handleConflict]);

  const saveGithubConfig = useCallback(async (
    cfg: GitHubConfig,
  ): Promise<{ ok: boolean; error?: string; isPrivate?: boolean }> => {
    const clean: GitHubConfig = {
      owner: cfg.owner.trim(),
      repo: cfg.repo.trim(),
      branch: cfg.branch?.trim() || 'main',
      token: cfg.token.trim(),
    };
    // O token vai só para o localStorage — nunca para toast, log ou estado.
    saveStoredGithubConfig(clean);
    configRef.current = clean;
    setGithubConfigState(toPublicConfig(clean));
    setShowGithubSetup(false);
    setSyncError(null);

    // Visibilidade do repo (só para avisar se for público; não quebra se falhar).
    const visibility = await getRepoVisibility(clean);
    const isPrivate = visibility === 'private' ? true : visibility === 'public' ? false : undefined;
    setGithubRepoPrivate(isPrivate ?? null);

    try {
      const { state: remote, sha } = await fetchRemote(clean);
      saveSha(sha);
      const local = stateRef.current;
      if (JSON.stringify(remote) !== JSON.stringify(local)) {
        const merged = mergeStatesByTimestamp(local, remote);
        if (JSON.stringify(merged) !== JSON.stringify(local)) {
          suppressNextSaveRef.current = true;
          dispatch({ type: 'REPLACE_STATE', state: merged });
        }
      }
      if (loadPending().hasPendingChanges) {
        setSyncStatus('salvando');
        window.setTimeout(() => { void attemptPush(stateRef.current); }, 500);
      } else {
        setSyncStatus('sincronizado');
      }
      return { ok: true, isPrivate };
    } catch (err) {
      if (err instanceof GitHubSyncError && err.code === 'not-found') {
        // Repo existe mas o arquivo ainda não — tenta criar com o estado atual.
        // Se o repo não existir, o PUT também dá 404 e o erro abaixo cobre.
        try {
          const { sha: newSha } = await pushRemote(clean, stateRef.current, null);
          saveSha(newSha);
          clearPending();
          setSyncStatus('sincronizado');
          return { ok: true, isPrivate };
        } catch (pushErr) {
          if (pushErr instanceof GitHubSyncError && pushErr.code === 'not-found') {
            const msg = 'Repositório não encontrado. Verifique o dono e o nome do repositório.';
            setSyncStatus('erro');
            setSyncError(msg);
            return { ok: false, error: msg };
          }
          if (isOffline(pushErr)) {
            setSyncStatus('offline');
            const msg = 'Sem conexão com a internet.';
            setSyncError(msg);
            return { ok: false, error: msg };
          }
          const msg = pushErr instanceof Error ? pushErr.message : 'Falha ao criar o arquivo no GitHub.';
          setSyncStatus('erro');
          setSyncError(msg);
          return { ok: false, error: msg };
        }
      }
      if (isOffline(err)) {
        setSyncStatus('offline');
        const msg = 'Sem conexão com a internet. A configuração foi salva e a sincronização será tentada quando a conexão voltar.';
        setSyncError(msg);
        return { ok: false, error: msg };
      }
      const msg = err instanceof Error ? err.message : 'Falha ao conectar com o GitHub.';
      setSyncStatus('erro');
      setSyncError(msg);
      return { ok: false, error: msg };
    }
  }, [attemptPush]);

  const clearGithubConfig = useCallback(() => {
    clearStoredGithubConfig();
    configRef.current = null;
    setGithubConfigState(null);
    setGithubRepoPrivate(null);
    setConflict(null);
    setSyncStatus('nao-conectado');
    setSyncError(null);
  }, []);

  const dismissGithubSetup = useCallback(() => {
    try {
      localStorage.setItem(GITHUB_SETUP_DISMISSED_KEY, '1');
    } catch {
      // noop
    }
    setShowGithubSetup(false);
  }, []);

  // ── Sync inicial (montagem): busca o remoto em segundo plano ──────────
  useEffect(() => {
    const cfg = configRef.current;
    if (!cfg) {
      setSyncStatus('nao-conectado');
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const { state: remote, sha } = await fetchRemote(cfg);
        if (cancelled) return;
        saveSha(sha);
        const local = stateRef.current;
        if (JSON.stringify(remote) !== JSON.stringify(local)) {
          const merged = mergeStatesByTimestamp(local, remote);
          if (JSON.stringify(merged) !== JSON.stringify(local)) {
            suppressNextSaveRef.current = true;
            dispatch({ type: 'REPLACE_STATE', state: merged });
          }
        }
        if (loadPending().hasPendingChanges) {
          // Há mudanças locais pendentes: sobe depois, sem sobrescrever.
          setSyncStatus('salvando');
          window.setTimeout(() => { void attemptPush(stateRef.current); }, 1000);
        } else {
          setSyncStatus('sincronizado');
          setSyncError(null);
        }
      } catch (err) {
        if (cancelled) return;
        if (isOffline(err)) {
          setSyncStatus('offline');
          setSyncError('Sem conexão com a internet. As alterações serão enviadas quando a conexão voltar.');
        } else {
          setSyncStatus('erro');
          setSyncError(err instanceof Error ? err.message : 'Falha ao sincronizar com o GitHub.');
        }
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Auto-save com debounce de 2s após qualquer mudança de state ───────
  useEffect(() => {
    if (firstRenderRef.current) {
      firstRenderRef.current = false;
      return;
    }
    if (!configRef.current) return;
    if (suppressNextSaveRef.current) {
      // Mudança vinda do próprio sync remoto — não sobe de volta.
      suppressNextSaveRef.current = false;
      return;
    }
    if (conflictRef.current) return; // conflito aberto: aguarda resolução
    savePending({ hasPendingChanges: true, lastLocalUpdate: new Date().toISOString() });
    setSyncStatus('salvando');
    schedulePush(state);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  // ── Listeners online/offline ───────────────────────────────────────────
  useEffect(() => {
    const onOffline = () => {
      if (configRef.current) setSyncStatus('offline');
    };
    const onOnline = () => {
      if (!configRef.current) return;
      if (loadPending().hasPendingChanges) {
        // Volta com pendências: sobe o local, nunca sobrescreve com o remoto.
        setSyncStatus('salvando');
        void attemptPush(stateRef.current);
      } else {
        void syncNow();
      }
    };
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
    };
  }, [attemptPush, syncNow]);

  const setThemeMode = useCallback((m: ThemeMode) => setThemeModeState(m), []);
  const setInterfaceMode = useCallback((m: InterfaceMode) => setInterfaceModeState(m), []);
  const toggleDark = useCallback(
    () =>
      setThemeModeState((cur) =>
        cur === 'pretao'
          ? 'claro' // sair do pretão pelo atalho rápido volta para o claro
          : cur === 'escuro' || (cur === 'sistema' && systemDark)
            ? 'claro'
            : 'escuro',
      ),
    [systemDark],
  );
  const setAccent = useCallback((a: AccentId) => setAccentState(a), []);

  const value = useMemo<AppContextValue>(() => ({
    state, dispatch, page, setPage,
    closingMonth, setClosingMonth,
    privacy, togglePrivacy: () => setPrivacy((p) => !p),
    dark, toggleDark,
    themeMode, setThemeMode,
    interfaceMode, setInterfaceMode,
    accent, setAccent,
    chartColors, setChartColors,
    toast, toasts, dismissToast: (id) => setToasts((prev) => prev.filter((x) => x.id !== id)),
    quickOpen, setQuickOpen, quickPreset, openQuickAdd, editingTx, setEditingTx,
    pendingDelete, requestDeleteTx, confirmDeleteTx, cancelDeleteTx,
    syncStatus, syncError, githubConfig, githubRepoPrivate,
    syncNow, saveGithubConfig, clearGithubConfig,
    conflict, resolveConflict,
    dismissGithubSetup, showGithubSetup, setShowGithubSetup,
  }), [state, page, closingMonth, setClosingMonth, privacy, dark, toggleDark, themeMode, setThemeMode, interfaceMode, setInterfaceMode, accent, setAccent, chartColors, setChartColors, toast, toasts, quickOpen, setQuickOpen, quickPreset, openQuickAdd, editingTx,
    pendingDelete, requestDeleteTx, confirmDeleteTx, cancelDeleteTx,
    syncStatus, syncError, githubConfig, githubRepoPrivate,
    syncNow, saveGithubConfig, clearGithubConfig, conflict, resolveConflict,
    dismissGithubSetup, showGithubSetup]);

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp fora do AppProvider');
  return ctx;
}

// ── Exportação CSV ────────────────────────────────────────────────────────
export function transactionsToCSV(state: AppState): string {
  const header = 'Data;Descrição;Tipo;Categoria;Titular;Status;Valor (R$);Cartão;Tags\n';
  const catName = (id: string) => state.categories.find((c) => c.id === id)?.name ?? '';
  const cardName = (id?: string) => (id ? state.cards.find((c) => c.id === id)?.name ?? '' : '');
  const typeLabel = (t: Transaction) => (t.type === 'receita' ? 'Receita' : t.type === 'transferencia' ? 'Transferência' : 'Despesa');
  const rows = [...state.transactions]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((t) => [
      t.date.split('-').reverse().join('/'),
      `"${t.description.replace(/"/g, '""')}"`,
      typeLabel(t),
      catName(t.categoryId),
      t.owner,
      t.status,
      t.amount.toFixed(2).replace('.', ','),
      cardName(t.cardId),
      `"${(t.tags ?? []).join(', ').replace(/"/g, '""')}"`,
    ].join(';'));
  return header + rows.join('\n');
}
