// ── Filtros, ordenações e resumos da lista de transações ─────────────────
// Funções puras (sem React) usadas por Lançamentos e Calendário.
// Testáveis isoladas com Node — ver src/lib/__tests__/tx-list.test.ts.
//
// Decisões documentadas:
// - Situação de vencimento ("vencidas", "próximo do vencimento" e
//   "distante do vencimento") usa a data de vencimento (`date`) e o status:
//   vencidas = data < hoje e status diferente de 'pago'; próximo do
//   vencimento = vence em até 7 dias (inclui hoje) e não está pago;
//   distante = vence depois de 7 dias e não está pago. "Efetivadas" =
//   status 'pago'; "não efetivadas" = qualquer status diferente de 'pago'.
//   Um lançamento pago nunca aparece como vencido/próximo/distante,
//   mesmo com data antiga.
// - Recorrência: "à vista" = sem `recurring`; "parcelada" =
//   `recurring.installmentsTotal > 1` (compra em N vezes, gerada pelo
//   formulário de compra no cartão ou de despesa parcelada); "recorrente"
//   = tem `recurring` mas sem `installmentsTotal` (repetição mensal sem
//   número fixo de parcelas). Parcelas de uma mesma compra compartilham
//   `recurring.groupId`.
// - Filtro rápido (Hoje, Ontem, Esta semana, Este mês, Escolher dia)
//   compara a data de vencimento (`date`) com o dia de hoje. "Esta semana"
//   é segunda a domingo da semana atual. O filtro vale dentro do mês em
//   exibição: se o mês na tela não contém o dia pedido, a lista fica vazia.
// - Ordenação por efetivação: o modelo NÃO guarda uma data de efetivação
//   separada — usa-se a data de vencimento (`date`) dos lançamentos com
//   status 'pago' como aproximação, e os não pagos vão sempre para o fim
//   (tanto no crescente quanto no decrescente).
// - Busca da lista mensal (Despesas/Receitas): casa com a descrição, as
//   tags e o nome da categoria, sem diferenciar maiúsculas/minúsculas.
// - Ordenação da lista mensal: padrão por data (mais recente); opções
//   valor (menor/maior) e nome (A–Z/Z–A). A escolha é guardada no
//   aparelho, separada por tipo (despesa/receita); a busca não é guardada.
// - Ordenação por conta: cartão (nome do cartão), senão o campo `account`
//   (Dinheiro, Conta corrente ou Pix); sem nenhum dos dois, "Sem conta".
// - Data de referência (Calendário): "Lançamento" usa `createdAt`,
//   "Vencimento" usa `date` e "Efetivação" só inclui lançamentos pagos
//   (status 'pago'), usando `date` como aproximação da data em que foram
//   efetivados — mesma definição da frente de Gráficos.
// - Exportação CSV: mesmo padrão da exportação de lançamentos do app
//   (separador ';', decimais com vírgula, pt-BR). XLSX e PDF ficam de fora
//   por decisão de escopo — o CSV já abre no Excel/Planilhas.
// - Banner de vencidas: despesas de meses anteriores = data anterior ao
//   primeiro dia do mês atual e status diferente de 'pago' (pendente ou
//   atrasado). Receitas vencidas não entram no banner.

import type { AppState, Card, Category, Goal, Transaction, TxStatus } from '../types/index.js';
import { txMonth } from './format.js';

// ── Tipos ────────────────────────────────────────────────────────────────

/** Situação de vencimento/efetivação de um lançamento. */
export type TxSituation =
  | 'todas'
  | 'nao-efetivadas'
  | 'efetivadas'
  | 'proximo-vencimento'
  | 'distante-vencimento'
  | 'vencidas';

/** Tipo de recorrência de um lançamento. */
export type TxRecurrenceFilter = 'todas' | 'a-vista' | 'parceladas' | 'recorrentes';

/** Filtro rápido por período (compara a data de vencimento com hoje). */
export type TxQuickPeriod = 'nenhum' | 'hoje' | 'ontem' | 'esta-semana' | 'este-mes' | 'dia';

/** Chave de ordenação da lista de transações. */
export type TxSortKey =
  | 'descricao'
  | 'vencimento-asc'
  | 'vencimento-desc'
  | 'lancamento-asc'
  | 'lancamento-desc'
  | 'efetivacao-asc'
  | 'efetivacao-desc'
  | 'valor-asc'
  | 'valor-desc'
  | 'categoria'
  | 'conta';

/** Qual data posiciona o lançamento no tempo (Calendário). */
export type ReferenceDate = 'lancamento' | 'vencimento' | 'efetivacao';

/** Filtros do painel "Filtros" da página Lançamentos. */
export interface TxListFilters {
  /** 'all' = todas as categorias. */
  categoryId: string;
  situation: TxSituation;
  /** Dias da semana selecionados (0 = segunda … 6 = domingo); vazio = todos. */
  weekdays: number[];
  quickPeriod: TxQuickPeriod;
  /** Dia escolhido quando quickPeriod === 'dia' (YYYY-MM-DD). */
  chosenDate: string;
  recurrence: TxRecurrenceFilter;
}

export const EMPTY_TX_LIST_FILTERS: TxListFilters = {
  categoryId: 'all',
  situation: 'todas',
  weekdays: [],
  quickPeriod: 'nenhum',
  chosenDate: '',
  recurrence: 'todas',
};

export const DEFAULT_TX_SORT: TxSortKey = 'vencimento-desc';

// ── Datas (ISO, sem fuso horário) ────────────────────────────────────────

export function toISODateLocal(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function todayISO(ref: Date = new Date()): string {
  return toISODateLocal(ref);
}

/** Dia da semana de uma data ISO: 0 = segunda … 6 = domingo. */
export function isoWeekday(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return (new Date(y, m - 1, d).getDay() + 6) % 7;
}

/** Dias entre hoje e a data (negativo = já passou; 0 = hoje). */
export function daysUntil(iso: string, today: string): number {
  const [y1, m1, d1] = today.split('-').map(Number);
  const [y2, m2, d2] = iso.split('-').map(Number);
  const a = new Date(y1, m1 - 1, d1).getTime();
  const b = new Date(y2, m2 - 1, d2).getTime();
  return Math.round((b - a) / 86400000);
}

/** Intervalo ISO [início, fim] de um filtro rápido, relativo a `today`. */
export function quickPeriodRange(period: TxQuickPeriod, chosenDate: string, today: string): { start: string; end: string } | null {
  const [y, m, d] = today.split('-').map(Number);
  const base = new Date(y, m - 1, d);
  const iso = (dt: Date) => toISODateLocal(dt);
  switch (period) {
    case 'hoje':
      return { start: today, end: today };
    case 'ontem': {
      const dt = new Date(base);
      dt.setDate(dt.getDate() - 1);
      const s = iso(dt);
      return { start: s, end: s };
    }
    case 'esta-semana': {
      // Segunda a domingo da semana atual.
      const dow = (base.getDay() + 6) % 7; // 0 = segunda
      const start = new Date(base);
      start.setDate(base.getDate() - dow);
      const end = new Date(start);
      end.setDate(start.getDate() + 6);
      return { start: iso(start), end: iso(end) };
    }
    case 'este-mes': {
      const start = `${y}-${String(m).padStart(2, '0')}-01`;
      const last = new Date(y, m, 0).getDate();
      return { start, end: `${y}-${String(m).padStart(2, '0')}-${String(last).padStart(2, '0')}` };
    }
    case 'dia':
      return chosenDate ? { start: chosenDate, end: chosenDate } : null;
    default:
      return null;
  }
}

// ── Classificação ────────────────────────────────────────────────────────

/** Status que conta como "efetivado". */
export const STATUS_EFETIVADO: TxStatus = 'pago';

/** Situação de vencimento/efetivação de um lançamento (ver decisões acima). */
export function classifySituation(tx: Transaction, today: string): TxSituation {
  if (tx.status === STATUS_EFETIVADO) return 'efetivadas';
  const diff = daysUntil(tx.date, today);
  if (diff < 0) return 'vencidas';
  if (diff <= 7) return 'proximo-vencimento';
  return 'distante-vencimento';
}

/** Tipo de recorrência de um lançamento (ver decisões acima). */
export function recurrenceKind(tx: Transaction): 'a-vista' | 'parcelada' | 'recorrente' {
  if (!tx.recurring) return 'a-vista';
  if (tx.recurring.installmentsTotal && tx.recurring.installmentsTotal > 1) return 'parcelada';
  return 'recorrente';
}

// ── Filtros ──────────────────────────────────────────────────────────────

/**
 * Aplica os filtros do painel "Filtros" (combinam com E). Não filtra por
 * tipo, titular, status bruto nem busca — esses continuam na página.
 */
export function applyTxListFilters(txs: Transaction[], f: TxListFilters, today: string): Transaction[] {
  const range = quickPeriodRange(f.quickPeriod, f.chosenDate, today);
  return txs.filter((t) => {
    if (f.categoryId !== 'all' && t.categoryId !== f.categoryId) return false;
    if (f.situation !== 'todas') {
      // 'nao-efetivadas' não é uma classificação única: é qualquer
      // lançamento com status diferente de 'pago' (vencido, próximo ou
      // distante do vencimento).
      if (f.situation === 'nao-efetivadas') {
        if (t.status === STATUS_EFETIVADO) return false;
      } else if (classifySituation(t, today) !== f.situation) {
        return false;
      }
    }
    if (f.weekdays.length > 0 && !f.weekdays.includes(isoWeekday(t.date))) return false;
    if (range && (t.date < range.start || t.date > range.end)) return false;
    if (f.recurrence !== 'todas') {
      const kind = recurrenceKind(t);
      if (f.recurrence === 'a-vista' && kind !== 'a-vista') return false;
      if (f.recurrence === 'parceladas' && kind !== 'parcelada') return false;
      if (f.recurrence === 'recorrentes' && kind !== 'recorrente') return false;
    }
    return true;
  });
}

/**
 * Busca da lista mensal (Despesas/Receitas): casa com a descrição, com
 * qualquer tag e com o nome da categoria, sem diferenciar maiúsculas de
 * minúsculas. Busca vazia casa com tudo.
 */
export function matchTxSearch(tx: Transaction, query: string, categoryName: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  if (tx.description.toLowerCase().includes(q)) return true;
  if ((tx.tags ?? []).some((tag) => tag.toLowerCase().includes(q))) return true;
  return categoryName.toLowerCase().includes(q);
}

/** Quantos filtros do painel estão ativos (para o selo do botão "Filtros"). */
export function countActiveTxFilters(f: TxListFilters): number {
  let n = 0;
  if (f.categoryId !== 'all') n++;
  if (f.situation !== 'todas') n++;
  if (f.weekdays.length > 0) n++;
  if (f.quickPeriod !== 'nenhum') n++;
  if (f.recurrence !== 'todas') n++;
  return n;
}

// ── Ordenação ────────────────────────────────────────────────────────────

const ACCOUNT_LABELS: Record<string, string> = {
  dinheiro: 'Dinheiro',
  'conta-corrente': 'Conta corrente',
  pix: 'Pix',
  'sem-conta': 'Sem conta',
};

/** Nome de exibição da conta de um lançamento (cartão usa o nome cadastrado). */
export function txAccountLabel(tx: Transaction, cards: Card[]): string {
  if (tx.cardId) {
    return cards.find((c) => c.id === tx.cardId)?.name ?? 'Cartão';
  }
  return ACCOUNT_LABELS[tx.account ?? 'sem-conta'] ?? 'Sem conta';
}

function cmpStr(a: string, b: string): number {
  return a.localeCompare(b, 'pt-BR');
}

/**
 * Ordena a lista. Desempate estável: descrição (A–Z) e depois id, para a
 * ordem não dançar entre renderizações. Na ordenação por efetivação os
 * não pagos vão sempre para o fim.
 */
export function sortTransactions(
  txs: Transaction[],
  sort: TxSortKey,
  categories: Category[],
  cards: Card[],
): Transaction[] {
  const catName = (id: string) => categories.find((c) => c.id === id)?.name ?? 'Sem categoria';
  const tie = (a: Transaction, b: Transaction) =>
    cmpStr(a.description, b.description) || cmpStr(a.id, b.id);
  const sorted = [...txs];
  switch (sort) {
    case 'descricao':
      sorted.sort((a, b) => cmpStr(a.description, b.description) || cmpStr(a.date, b.date));
      break;
    case 'vencimento-asc':
      sorted.sort((a, b) => cmpStr(a.date, b.date) || tie(a, b));
      break;
    case 'vencimento-desc':
      sorted.sort((a, b) => cmpStr(b.date, a.date) || tie(a, b));
      break;
    case 'lancamento-asc':
      sorted.sort((a, b) => cmpStr(a.createdAt, b.createdAt) || tie(a, b));
      break;
    case 'lancamento-desc':
      sorted.sort((a, b) => cmpStr(b.createdAt, a.createdAt) || tie(a, b));
      break;
    case 'efetivacao-asc':
      sorted.sort((a, b) => {
        const pa = a.status === STATUS_EFETIVADO;
        const pb = b.status === STATUS_EFETIVADO;
        if (pa !== pb) return pa ? -1 : 1; // não pagos para o fim
        if (!pa) return tie(a, b);
        return cmpStr(a.date, b.date) || tie(a, b);
      });
      break;
    case 'efetivacao-desc':
      sorted.sort((a, b) => {
        const pa = a.status === STATUS_EFETIVADO;
        const pb = b.status === STATUS_EFETIVADO;
        if (pa !== pb) return pa ? -1 : 1; // não pagos para o fim
        if (!pa) return tie(a, b);
        return cmpStr(b.date, a.date) || tie(a, b);
      });
      break;
    case 'valor-asc':
      sorted.sort((a, b) => a.amount - b.amount || tie(a, b));
      break;
    case 'valor-desc':
      sorted.sort((a, b) => b.amount - a.amount || tie(a, b));
      break;
    case 'categoria':
      sorted.sort((a, b) => cmpStr(catName(a.categoryId), catName(b.categoryId)) || tie(a, b));
      break;
    case 'conta':
      sorted.sort((a, b) => cmpStr(txAccountLabel(a, cards), txAccountLabel(b, cards)) || tie(a, b));
      break;
  }
  return sorted;
}

// ── Ordenação da lista mensal (Despesas/Receitas) ───────────────────────

/**
 * Ordenação da lista mensal. 'data' é o padrão de sempre (mais recente
 * primeiro); as demais são as opções do controle ao lado da busca.
 */
export type TxMonthSortKey = 'data' | 'valor-asc' | 'valor-desc' | 'nome-az' | 'nome-za';

export const TX_MONTH_SORT_OPTIONS: { value: TxMonthSortKey; label: string }[] = [
  { value: 'data', label: 'Mais recentes' },
  { value: 'valor-asc', label: 'Valor: menor para maior' },
  { value: 'valor-desc', label: 'Valor: maior para menor' },
  { value: 'nome-az', label: 'Nome: A–Z' },
  { value: 'nome-za', label: 'Nome: Z–A' },
];

export const DEFAULT_TX_MONTH_SORT: TxMonthSortKey = 'data';

const TX_MONTH_SORT_KEYS: TxMonthSortKey[] = ['data', 'valor-asc', 'valor-desc', 'nome-az', 'nome-za'];

/**
 * Ordena a lista mensal. 'data' e 'nome-za' são ordenações próprias desta
 * lista; valor e nome A–Z reutilizam `sortTransactions` (mesmo desempate:
 * descrição e depois id). Aplica-se DEPOIS do filtro de situação e da
 * busca: situação → busca → ordenação.
 */
export function sortMonthList(
  txs: Transaction[],
  sort: TxMonthSortKey,
  categories: Category[],
  cards: Card[],
): Transaction[] {
  switch (sort) {
    case 'valor-asc':
      return sortTransactions(txs, 'valor-asc', categories, cards);
    case 'valor-desc':
      return sortTransactions(txs, 'valor-desc', categories, cards);
    case 'nome-az':
      return sortTransactions(txs, 'descricao', categories, cards);
    case 'nome-za': {
      const sorted = [...txs];
      sorted.sort(
        (a, b) =>
          cmpStr(b.description, a.description) || cmpStr(b.date, a.date) || cmpStr(a.id, b.id),
      );
      return sorted;
    }
    case 'data':
    default: {
      const sorted = [...txs];
      sorted.sort((a, b) => cmpStr(b.date, a.date) || cmpStr(a.description, b.description));
      return sorted;
    }
  }
}

const TX_MONTH_SORT_KEY_PREFIX = 'orcamento-familiar:tx-month-sort:';

/** Ordenação guardada no aparelho para este tipo (padrão: 'data'). */
export function loadTxMonthSort(type: 'despesa' | 'receita'): TxMonthSortKey {
  try {
    const raw = localStorage.getItem(TX_MONTH_SORT_KEY_PREFIX + type);
    if (raw && (TX_MONTH_SORT_KEYS as string[]).includes(raw)) return raw as TxMonthSortKey;
  } catch {
    // localStorage indisponível: usa o padrão.
  }
  return DEFAULT_TX_MONTH_SORT;
}

/** Guarda a ordenação escolhida no aparelho, para este tipo. */
export function saveTxMonthSort(type: 'despesa' | 'receita', sort: TxMonthSortKey): void {
  try {
    localStorage.setItem(TX_MONTH_SORT_KEY_PREFIX + type, sort);
  } catch {
    // localStorage indisponível: a escolha só vale nesta sessão.
  }
}

// ── Banner de despesas vencidas de meses anteriores ──────────────────────

/** Primeiro dia do mês atual (YYYY-MM-DD). */
export function firstDayOfCurrentMonth(today: string): string {
  return today.slice(0, 8) + '01';
}

/**
 * Despesas vencidas de meses anteriores: data anterior ao primeiro dia do
 * mês atual e status diferente de 'pago'. Receitas não entram no banner.
 */
export function overdueFromPreviousMonths(txs: Transaction[], today: string): Transaction[] {
  const first = firstDayOfCurrentMonth(today);
  return txs.filter((t) => t.type === 'despesa' && t.status !== STATUS_EFETIVADO && t.date < first);
}

// ── Resumo de um conjunto de lançamentos (rodapé do dia no Calendário) ───

export interface TxListSummary {
  receitas: number;
  despesas: number;
  /** Despesas pagas no cartão (cardId ou categoria de cartão). */
  cartoes: number;
  saldo: number;
  /** Total de transferências (não entra no saldo). */
  transferencias: number;
}

/**
 * Receitas, despesas, cartões, saldo e transferências de uma lista.
 * Lançamentos ignorados ficam fora de todos os totais, igual ao resto do
 * app. Transferências não entram no saldo (só mudam dinheiro de lugar).
 */
export function summarizeTxList(txs: Transaction[], categories: Category[]): TxListSummary {
  let receitas = 0;
  let despesas = 0;
  let cartoes = 0;
  let transferencias = 0;
  for (const t of txs) {
    if (t.ignored) continue;
    if (t.type === 'transferencia') {
      transferencias += t.amount;
      continue;
    }
    if (t.type === 'receita') {
      receitas += t.amount;
    } else {
      despesas += t.amount;
      const kind = categories.find((c) => c.id === t.categoryId)?.kind;
      if (t.cardId || kind === 'cartao') cartoes += t.amount;
    }
  }
  return { receitas, despesas, cartoes, saldo: receitas - despesas, transferencias };
}

// ── Data de referência (Calendário) ──────────────────────────────────────

/**
 * Data que posiciona o lançamento no tempo, conforme a referência:
 * - 'lancamento': dia em que foi criado (`createdAt`);
 * - 'vencimento': data de vencimento/competência (`date`);
 * - 'efetivacao': só lançamentos pagos; usa `date` como aproximação da
 *   data de efetivação (o modelo não guarda a data do pagamento) —
 *   não pagos retornam null e ficam fora do calendário.
 */
export function referenceDateOf(tx: Transaction, ref: ReferenceDate): string | null {
  if (ref === 'lancamento') return tx.createdAt.slice(0, 10);
  if (ref === 'vencimento') return tx.date;
  return tx.status === STATUS_EFETIVADO ? tx.date : null;
}

/** Lançamentos do mês (ano/mês da data de referência), sem os ignorados. */
export function monthTransactionsByRef(
  state: AppState,
  year: number,
  month: number,
  ref: ReferenceDate,
): Transaction[] {
  return state.transactions.filter((t) => {
    if (t.ignored) return false;
    const d = referenceDateOf(t, ref);
    if (!d) return false;
    const tm = txMonth({ date: d });
    return tm.year === year && tm.month === month;
  });
}

// ── Metas ────────────────────────────────────────────────────────────────

/** Meta realizada = valor guardado atingiu (ou passou) o alvo. */
export function isGoalDone(goal: Goal): boolean {
  return goal.current >= goal.target;
}

// ── Exportação CSV ───────────────────────────────────────────────────────

/**
 * CSV de uma lista de lançamentos (ex.: a lista filtrada de Lançamentos).
 * Mesmo padrão de `transactionsToCSV` (AppContext): separador ';',
 * decimais com vírgula, campos com texto entre aspas. XLSX e PDF ficam
 * de fora por decisão de escopo.
 */
export function txListToCSV(txs: Transaction[], categories: Category[], cards: Card[]): string {
  const header = 'Data;Descrição;Tipo;Categoria;Titular;Status;Valor (R$);Cartão;Tags\n';
  const catName = (id: string) => categories.find((c) => c.id === id)?.name ?? '';
  const cardName = (id?: string) => (id ? cards.find((c) => c.id === id)?.name ?? '' : '');
  const typeLabel = (t: Transaction) =>
    t.type === 'receita' ? 'Receita' : t.type === 'transferencia' ? 'Transferência' : 'Despesa';
  const rows = [...txs]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((t) =>
      [
        t.date.split('-').reverse().join('/'),
        `"${t.description.replace(/"/g, '""')}"`,
        typeLabel(t),
        catName(t.categoryId),
        t.owner,
        t.status,
        t.amount.toFixed(2).replace('.', ','),
        cardName(t.cardId),
        `"${(t.tags ?? []).join(', ').replace(/"/g, '""')}"`,
      ].join(';'),
    );
  return header + rows.join('\n');
}
