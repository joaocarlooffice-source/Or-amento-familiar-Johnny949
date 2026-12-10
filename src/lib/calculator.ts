// ── Calculadora e conversões de campos numéricos ────────────────────────
// Avaliador seguro de expressões (sem eval/Function): tokeniza e calcula
// com precedência correta (× e ÷ antes de + e −). Vírgula = separador
// decimal. Também concentra as conversões string → número do formulário
// (o "bug do 1": campos numéricos são string e só viram número ao salvar).

import { addMonthsISO } from './format.js';

/** Aceita "1.234,56", "1234,56" ou "1234.56" (com ou sem "R$"). */
export function parseAmount(raw: string): number {
  const s = raw.trim().replace(/[R$\s]/g, '');
  if (!s) return NaN;
  const normalized = s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s;
  const n = Number(normalized);
  return Number.isFinite(n) ? n : NaN;
}

/**
 * Converte um campo numérico em string para contagem com clamp.
 * '' → min · '0' → min · '6' → 6 · '60' (max 48) → 48 · '30' (max 24) → 24.
 * O campo aceita vazio enquanto o usuário digita; a conversão só acontece
 * ao salvar (ou ao derivar a prévia), nunca no onChange.
 */
export function clampCount(raw: string, max: number, min = 1): number {
  const n = Math.floor(Number(raw));
  if (!Number.isFinite(n) || n < min) return min;
  if (n > max) return max;
  return n;
}

/** Formata um número como valor pt-BR com 2 casas ("165,50"). */
export function formatAmountInput(value: number): string {
  return value.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** Arredonda para centavos (evita 0,1 + 0,2 = 0,30000000000000004). */
export function roundCents(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Avalia "263×3", "120+45,50", "10+2×3" etc. Retorna null quando a
 * expressão está incompleta ou é inválida (nunca lança exceção).
 * Operadores aceitos: + − × ÷ (e os ASCII * /). Suporta '-' unário.
 */
export function evaluateExpression(expr: string): number | null {
  const clean = expr
    .replace(/\s/g, '')
    .replace(/,/g, '.')
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/−/g, '-'); // sinal de menos tipográfico (U+2212) do teclado
  if (!clean || /[^0-9.+\-*/]/.test(clean)) return null;

  const tokens: (number | string)[] = [];
  let i = 0;
  while (i < clean.length) {
    const ch = clean[i]!;
    if (/[0-9.]/.test(ch)) {
      let j = i;
      let dots = 0;
      while (j < clean.length && /[0-9.]/.test(clean[j]!)) {
        if (clean[j] === '.') dots++;
        j++;
      }
      if (dots > 1) return null;
      const num = Number(clean.slice(i, j));
      if (!Number.isFinite(num)) return null;
      tokens.push(num);
      i = j;
    } else if (ch === '+' || ch === '-' || ch === '*' || ch === '/') {
      // '-' unário no início ou logo após outro operador.
      if (ch === '-' && (tokens.length === 0 || typeof tokens[tokens.length - 1] === 'string')) {
        let j = i + 1;
        let dots = 0;
        if (j >= clean.length || !/[0-9.]/.test(clean[j]!)) return null;
        while (j < clean.length && /[0-9.]/.test(clean[j]!)) {
          if (clean[j] === '.') dots++;
          j++;
        }
        if (dots > 1) return null;
        const num = -Number(clean.slice(i + 1, j));
        if (!Number.isFinite(num)) return null;
        tokens.push(num);
        i = j;
      } else {
        tokens.push(ch);
        i++;
      }
    } else {
      return null;
    }
  }
  if (tokens.length === 0) return null;
  if (typeof tokens[0] === 'string' || typeof tokens[tokens.length - 1] === 'string') return null;

  // 1ª passada: × e ÷ (precedência maior).
  const first: (number | string)[] = [tokens[0]!];
  for (let k = 1; k < tokens.length; k += 2) {
    const op = tokens[k] as string;
    const next = tokens[k + 1] as number;
    if (op === '*' || op === '/') {
      const prev = first.pop() as number;
      if (op === '/' && next === 0) return null;
      first.push(op === '*' ? prev * next : prev / next);
    } else {
      first.push(op, next);
    }
  }
  // 2ª passada: + e −.
  let result = first[0] as number;
  for (let k = 1; k < first.length; k += 2) {
    const op = first[k] as string;
    const next = first[k + 1] as number;
    result = op === '+' ? result + next : result - next;
  }
  if (!Number.isFinite(result)) return null;
  return roundCents(result);
}

export interface InstallmentPreviewItem {
  number: number; // parcela atual (ex.: 3)
  total: number; // total de parcelas (ex.: 6)
  amount: number; // valor desta parcela
  date: string; // YYYY-MM-DD (data mensal a partir da data informada)
}

/**
 * Prévia das parcelas que o ADD_TX vai gerar: da parcela `first` até
 * `count`, com datas mensais a partir de `startDate` e o valor de cada
 * parcela (total ÷ count, em centavos — igual ao que o reducer salva).
 */
export function buildInstallmentPreview(opts: {
  total: number;
  count: number;
  first: number;
  startDate: string;
}): InstallmentPreviewItem[] {
  const { total, count, first, startDate } = opts;
  const per = roundCents(total / count);
  const items: InstallmentPreviewItem[] = [];
  for (let n = first; n <= count; n++) {
    items.push({ number: n, total: count, amount: per, date: addMonthsISO(startDate, n - first) });
  }
  return items;
}

/**
 * O que o usuário digita no formulário (VOU DIGITAR): o valor total ou o
 * valor de cada parcela. Vale para a compra no cartão e para a despesa
 * comum parcelada — é uma só preferência, guardada no aparelho para as
 * próximas vezes. Padrão 'total'.
 */
export type TxValueMode = 'total' | 'parcela';

const TX_VALUE_MODE_KEY = 'orcamento-familiar:tx-value-mode';

export function loadTxValueMode(): TxValueMode {
  try {
    const raw = localStorage.getItem(TX_VALUE_MODE_KEY);
    if (raw === 'total' || raw === 'parcela') return raw;
  } catch {
    // armazenamento indisponível — usa o padrão
  }
  return 'total';
}

export function saveTxValueMode(mode: TxValueMode): void {
  try {
    localStorage.setItem(TX_VALUE_MODE_KEY, mode);
  } catch {
    // armazenamento indisponível — a escolha só vale nesta sessão
  }
}
