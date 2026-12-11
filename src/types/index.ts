// ── Tipos do domínio: Orçamento Familiar ────────────────────────────────

export type Owner = 'eu' | 'conjuge' | 'casal';
export type TxType = 'receita' | 'despesa' | 'transferencia';
export type CategoryKind = 'receita' | 'fixa' | 'cartao' | 'eventual';
export type TxStatus = 'pago' | 'pendente' | 'atrasado';

/** Conta/origem de uma transferência: dinheiro, conta, Pix, cartão ou meta. */
export type TransferEndpoint =
  | 'dinheiro'
  | 'conta-corrente'
  | 'pix'
  | `cartao:${string}`
  | `meta:${string}`;

/** Conta onde o lançamento foi feito (dinheiro, conta-corrente ou Pix). */
export type TxAccount = 'dinheiro' | 'conta-corrente' | 'pix';

export interface Category {
  id: string;
  name: string;
  kind: CategoryKind;
  color: string;
  icon: string; // nome do ícone Lucide (string, resolvido em lib/icons.ts)
  owner?: Owner;
  budgetMonthly?: number; // teto mensal planejado (R$)
  archived?: boolean; // true: arquivada — some dos seletores, sem apagar os lançamentos
}

export interface Recurrence {
  frequency: 'mensal';
  installmentsTotal?: number; // ex.: compra em 12x
  installmentNumber?: number; // parcela atual (1..N)
  groupId?: string; // agrupa as parcelas de uma mesma compra
}

export interface Transaction {
  id: string;
  description: string;
  amount: number; // valor da parcela/lançamento (sempre positivo; o tipo define o sinal)
  type: TxType;
  categoryId: string;
  owner: Owner;
  date: string; // YYYY-MM-DD (data de vencimento / competência)
  status: TxStatus;
  recurring?: Recurrence;
  cardId?: string;
  goalId?: string;
  notes?: string;
  // ── Campos novos (fase 1) — todos opcionais; dados antigos não os têm ──
  subcategory?: string; // subcategoria livre dentro da categoria
  tags?: string[]; // etiquetas livres (ex.: 'mercado', 'filhos')
  charges?: number; // acréscimos/juros (R$)
  discount?: number; // desconto obtido (R$)
  ignored?: boolean; // true: não entra em nenhum total (só fica na lista)
  account?: TxAccount; // conta de origem/destino do lançamento
  transferFrom?: TransferEndpoint; // origem (só type 'transferencia')
  transferTo?: TransferEndpoint; // destino (só type 'transferencia')
  createdAt: string;
  updatedAt: string;
}

export interface Card {
  id: string;
  name: string;
  holder: Owner;
  limit: number;
  closingDay: number; // 1..31
  dueDay: number; // 1..31
  color: string;
}

export interface Goal {
  id: string;
  name: string;
  target: number;
  current: number;
  monthlyContribution?: number; // aporte mensal planejado (para previsão)
  deadline?: string; // YYYY-MM-DD
  color: string;
  createdAt: string;
}

export interface PlannedCell {
  // valor planejado (orçado) de uma categoria/bloco num mês específico
  categoryId: string; // ou bloco especial: '__receitas' | '__fixas' | '__cartoes' | '__eventuais'
  year: number;
  month: number; // 1..12
  amount: number;
}

export interface AppState {
  version: 1;
  categories: Category[];
  transactions: Transaction[];
  cards: Card[];
  goals: Goal[];
  planned: PlannedCell[];
  householdName: string;
  memberNames: { eu: string; conjuge: string };
  openingBalance: number; // saldo inicial (acumulado anterior ao ano vigente)
  /** Meses fechados (registro do fechamento — sincroniza entre aparelhos).
      Opcional: dados antigos sem o campo ganham lista vazia na leitura. */
  closedMonths?: ClosedMonth[];
  createdAt: string;
}

/**
 * Registro de um mês fechado: quando fechou e o resumo final do mês
 * (após a revisão dos pendentes). Fechar não apaga nem altera nada além
 * dos status marcados na revisão; reabrir só remove este registro.
 */
export interface ClosedMonth {
  year: number;
  month: number; // 1..12
  closedAt: string; // ISO — quando o mês foi fechado
  receitas: number;
  receitasRecebidas: number;
  receitasAReceber: number;
  despesas: number;
  despesasPagas: number;
  despesasAPagar: number;
  saldoMes: number;
  previsaoFechamento: number;
  /** Aporte do que sobrou para uma meta, se enviado após o fechamento. */
  leftover?: { goalId: string; goalName: string; amount: number; sentAt: string };
}

export type PageKey =
  | 'dashboard'
  | 'receitas'
  | 'despesas'
  | 'grade'
  | 'lancamentos'
  | 'cartoes'
  | 'metas'
  | 'graficos'
  | 'contas'
  | 'categorias'
  | 'calendario'
  | 'fechamento'
  | 'config';

export const MONTHS_PT = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
];

export const MONTHS_SHORT = [
  'Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun',
  'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez',
];
