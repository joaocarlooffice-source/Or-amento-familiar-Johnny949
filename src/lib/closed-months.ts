// ── Meses fechados ──────────────────────────────────────────────────────
// Registro do fechamento do mês: fica em `state.closedMonths` e sincroniza
// entre os aparelhos junto com o resto dos dados (campo aditivo — dados
// antigos sem ele ganham lista vazia na leitura).

import type { AppState, ClosedMonth } from '../types/index.js';
import { MONTHS_PT } from '../types/index.js';

/** Registro do mês fechado, se houver (undefined = mês aberto). */
export function closedMonthOf(state: AppState, year: number, month: number): ClosedMonth | undefined {
  return (state.closedMonths ?? []).find((c) => c.year === year && c.month === month);
}

/** "dezembro/2026" — rótulo curto do mês. */
export function monthLabel(year: number, month: number): string {
  return `${(MONTHS_PT[month - 1] ?? '').toLowerCase()}/${year}`;
}
