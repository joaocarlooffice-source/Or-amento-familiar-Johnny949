import type { AppState, Transaction, TxStatus } from '../types/index.js';
import { MONTHS_SHORT } from '../types/index.js';
import { txMonth } from './format.js';
import { accumulatedBalance, monthTransactions, summarizeMonth, yearSummaries } from './calc.js';

/**
 * Detalhamento dos 4 cartões de resumo do Dashboard ("Ver origem").
 *
 * Tudo vem dos lançamentos existentes — nenhum valor é inventado:
 * - receitas: receitas do mês (sem ignorados nem transferências);
 * - despesas: despesas do mês (sem ignorados nem transferências);
 * - saldo-mes: receitas − despesas do mês;
 * - saldo-atual: saldo inicial + acumulado até o mês, com o resumo por mês.
 *
 * Linhas explicadas (mesmo estilo do Detalhe de categoria): cada cartão
 * mostra Total realizado (só status pago), Valores pendentes (pendente +
 * atrasado — entram no total do cartão, mas ainda não foram efetivados)
 * e a Maior despesa/receita do mês. A soma da lista continua batendo
 * com o valor do cartão: a lista traz todos os lançamentos (pagos e
 * pendentes), e total = realizado + pendentes.
 *
 * `opts` replica as opções do Resumo configurável para o modal bater com
 * o cartão exibido: includeIgnored soma os ignorados; includeOpening
 * só afeta o 'saldo-atual' (sem saldo inicial, o total é só o acumulado
 * dos lançamentos).
 *
 * Funções puras, testáveis sem React (ver src/lib/__tests__/dashboard-detail.test.ts).
 * A soma das listas bate com o valor do cartão — é o que o teste verifica.
 */

export type DetailKind = 'receitas' | 'despesas' | 'saldo-mes' | 'saldo-atual';

export interface DetailOpts {
  includeIgnored?: boolean;
  includeOpeningBalance?: boolean;
}

export interface MonthBreakdownRow {
  year: number;
  /** 0 = linha "anos anteriores"; 1..12 = mês do ano selecionado. */
  month: number;
  label: string;
  receitas: number;
  despesas: number;
  saldoMes: number;
  /** Saldo acumulado até o fim desse mês (ou até dez do ano anterior). */
  acumulado: number;
}

export interface CardDetail {
  kind: DetailKind;
  title: string;
  /** Valor exibido no cartão. */
  total: number;
  receitas: Transaction[];
  despesas: Transaction[];
  openingBalance: number;
  /** Receitas/despesas acumuladas até (year, month), sem ignorados nem transferências. */
  totalReceitasAcum: number;
  totalDespesasAcum: number;
  /** Só preenchido para 'saldo-atual'. */
  months: MonthBreakdownRow[];
  /** Linhas explicadas: só status pago (efetivado) no mês. */
  realizadoReceitas: number;
  realizadoDespesas: number;
  /** Linhas explicadas: pendente + atrasado no mês (entram no total). */
  pendentesReceitas: number;
  pendentesDespesas: number;
  /** Maior lançamento do mês de cada tipo, ou null sem lançamentos. */
  maiorReceita: Transaction | null;
  maiorDespesa: Transaction | null;
}

export const DETAIL_TITLE: Record<DetailKind, string> = {
  receitas: 'Receitas do mês',
  despesas: 'Despesas do mês',
  'saldo-mes': 'Saldo do mês',
  'saldo-atual': 'Saldo atual',
};

/** Página completa correspondente a cada detalhamento. */
export const DETAIL_PAGE: Record<DetailKind, string> = {
  receitas: 'receitas',
  despesas: 'despesas',
  'saldo-mes': 'lancamentos',
  'saldo-atual': 'lancamentos',
};

function byDateDesc(a: Transaction, b: Transaction): number {
  return b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt);
}

export function cardDetail(
  state: AppState,
  year: number,
  month: number,
  kind: DetailKind,
  opts?: DetailOpts,
): CardDetail {
  const includeIgnored = opts?.includeIgnored ?? false;
  const includeOpening = opts?.includeOpeningBalance ?? true;
  const all = monthTransactions(state, year, month);
  const receitas = all
    .filter((t) => t.type === 'receita' && (includeIgnored || !t.ignored))
    .sort(byDateDesc);
  const despesas = all
    .filter((t) => t.type === 'despesa' && (includeIgnored || !t.ignored))
    .sort(byDateDesc);
  const summary = summarizeMonth(state, year, month, { includeIgnored });

  const sumByStatus = (txs: Transaction[], status: TxStatus) =>
    txs.filter((t) => t.status === status).reduce((s, t) => s + t.amount, 0);
  const maior = (txs: Transaction[]) =>
    txs.length > 0 ? txs.reduce((m, t) => (t.amount > m.amount ? t : m), txs[0]) : null;
  const realizadoReceitas = sumByStatus(receitas, 'pago');
  const realizadoDespesas = sumByStatus(despesas, 'pago');
  const pendentesReceitas = receitas.reduce((s, t) => s + t.amount, 0) - realizadoReceitas;
  const pendentesDespesas = despesas.reduce((s, t) => s + t.amount, 0) - realizadoDespesas;

  const months: MonthBreakdownRow[] = [];
  // Acumulados até o mês: saldo inicial + receitas acum. − despesas acum.
  // = saldo atual (accumulatedBalance). Vale para qualquer cartão, mas é
  // a composição exibida no detalhamento do 'saldo-atual'.
  let totalReceitasAcum = 0;
  let totalDespesasAcum = 0;
  for (const t of state.transactions) {
    if (t.type === 'transferencia' || (!includeIgnored && t.ignored)) continue;
    const tm = txMonth(t);
    if (tm.year < year || (tm.year === year && tm.month <= month)) {
      if (t.type === 'receita') totalReceitasAcum += t.amount;
      else totalDespesasAcum += t.amount;
    }
  }
  if (kind === 'saldo-atual') {
    // Anos anteriores: tudo o que entrou/saiu antes do ano selecionado.
    let prevReceitas = 0;
    let prevDespesas = 0;
    for (const t of state.transactions) {
      if (t.type === 'transferencia' || (!includeIgnored && t.ignored)) continue;
      if (txMonth(t).year < year) {
        if (t.type === 'receita') prevReceitas += t.amount;
        else prevDespesas += t.amount;
      }
    }
    if (prevReceitas !== 0 || prevDespesas !== 0) {
      months.push({
        year: year - 1,
        month: 0,
        label: `Até dez/${year - 1}`,
        receitas: prevReceitas,
        despesas: prevDespesas,
        saldoMes: prevReceitas - prevDespesas,
        acumulado: accumulatedBalance(state, year - 1, 12, { includeIgnored }),
      });
    }
    // Meses do ano selecionado, de janeiro até o mês exibido.
    const summaries = yearSummaries(state, year, { includeIgnored });
    for (let m = 1; m <= month; m++) {
      const s = summaries[m - 1];
      months.push({
        year,
        month: m,
        label: `${MONTHS_SHORT[m - 1]}/${year}`,
        receitas: s.receitas,
        despesas: s.despesas,
        saldoMes: s.saldoMes,
        acumulado: accumulatedBalance(state, year, m, { includeIgnored }),
      });
    }
  }

  // Sem saldo inicial, o 'saldo-atual' é só o acumulado dos lançamentos.
  // A tabela mês a mês acompanha: cada "acumulado" perde o saldo inicial,
  // para a conta "saldo inicial (0) + soma dos saldos mensais = saldo
  // atual" continuar fechando.
  const monthsOut = includeOpening
    ? months
    : months.map((m) => ({ ...m, acumulado: m.acumulado - state.openingBalance }));
  const saldoAtualTotal = includeOpening
    ? accumulatedBalance(state, year, month, { includeIgnored })
    : accumulatedBalance(state, year, month, { includeIgnored }) - state.openingBalance;
  const total =
    kind === 'receitas'
      ? summary.receitas
      : kind === 'despesas'
        ? summary.despesas
        : kind === 'saldo-mes'
          ? summary.saldoMes
          : saldoAtualTotal;

  return {
    kind,
    title: DETAIL_TITLE[kind],
    total,
    receitas,
    despesas,
    openingBalance: includeOpening ? state.openingBalance : 0,
    totalReceitasAcum,
    totalDespesasAcum,
    months: monthsOut,
    realizadoReceitas,
    realizadoDespesas,
    pendentesReceitas,
    pendentesDespesas,
    maiorReceita: maior(receitas),
    maiorDespesa: maior(despesas),
  };
}
