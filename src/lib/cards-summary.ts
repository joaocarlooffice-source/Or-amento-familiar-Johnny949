import { MONTHS_SHORT } from '../types/index.js';
import type { AppState } from '../types/index.js';

/**
 * Resumo dos cartões para a seção "Contas e cartões" do Dashboard.
 *
 * Definições (tudo calculado dos cartões e lançamentos existentes):
 * - faturaMes: soma das despesas no cartão com competência no mês exibido
 *   (mesmo critério da fatura por cartão já usada no Dashboard).
 * - proximaFatura: soma das despesas no cartão com competência no mês
 *   seguinte ao exibido, com a referência mês/ano desse mês.
 * - limiteTotal: soma dos limites de todos os cartões.
 * - limiteDisponivel: limiteTotal − faturaMes (pode ficar negativo se a
 *   fatura do mês passar do limite).
 * - faturasAPagar: soma das despesas no cartão com status pendente ou
 *   atrasado, em qualquer data, sem ignorados.
 * - usoPct: faturaMes ÷ limiteTotal (0 sem limite cadastrado).
 *
 * Função pura, testável sem React
 * (ver src/lib/__tests__/cards-summary.test.ts).
 */

export interface CardsSummary {
  /** Fatura total do mês exibido (despesas no cartão, competência do mês). */
  faturaMes: number;
  /** Referência da fatura do mês: "Dez/2026". */
  faturaMesLabel: string;
  /** Fatura do mês seguinte ao exibido. */
  proximaFatura: number;
  /** Referência da próxima fatura: "Jan/2027". */
  proximaFaturaLabel: string;
  limiteTotal: number;
  limiteDisponivel: number;
  faturasAPagar: number;
  faturasAPagarCount: number;
  /** % do limite usado pela fatura do mês (0..∞; sem limite → 0). */
  usoPct: number;
}

function nextMonth(year: number, month: number): { year: number; month: number } {
  return month === 12 ? { year: year + 1, month: 1 } : { year, month: month + 1 };
}

/**
 * Total da fatura de um mês: soma as despesas no cartão com competência
 * naquele mês, sem ignorados — mesma regra de `invoiceTotal`
 * (lib/invoice.ts), reescrita aqui para este módulo não depender dele:
 * o invoice.ts usa imports sem extensão, que o teste isolado (tsc com
 * moduleResolution nodenext) não compila.
 */
function invoiceMonthTotal(state: AppState, year: number, month: number): number {
  return state.transactions
    .filter((t) => {
      if (t.type !== 'despesa' || t.ignored || !t.cardId) return false;
      const [y, m] = t.date.split('-').map(Number);
      return y === year && m === month;
    })
    .reduce((s, t) => s + t.amount, 0);
}

function refLabel(year: number, month: number): string {
  return `${MONTHS_SHORT[month - 1]}/${year}`;
}

export function cardsSummary(state: AppState, year: number, month: number): CardsSummary {
  const faturaMes = invoiceMonthTotal(state, year, month);
  const next = nextMonth(year, month);
  const proximaFatura = invoiceMonthTotal(state, next.year, next.month);
  const limiteTotal = state.cards.reduce((s, c) => s + c.limit, 0);
  const unpaid = state.transactions.filter(
    (t) => t.type === 'despesa' && t.cardId && !t.ignored && t.status !== 'pago',
  );
  const faturasAPagar = unpaid.reduce((s, t) => s + t.amount, 0);
  return {
    faturaMes,
    faturaMesLabel: refLabel(year, month),
    proximaFatura,
    proximaFaturaLabel: refLabel(next.year, next.month),
    limiteTotal,
    limiteDisponivel: limiteTotal - faturaMes,
    faturasAPagar,
    faturasAPagarCount: unpaid.length,
    usoPct: limiteTotal > 0 ? (faturaMes / limiteTotal) * 100 : 0,
  };
}
