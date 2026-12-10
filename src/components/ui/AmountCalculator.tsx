// ── Calculadora embutida ────────────────────────────────────────────────
// Teclado numérico em bottom sheet (Framer Motion) que abre ao tocar no
// campo Valor (quando a chave de Configurações está ligada) ou pelo ícone
// de calculadora ao lado do campo. Avaliador seguro em lib/calculator.ts
// (sem eval/Function). Reutilizável para valor, parcela, encargos e desconto.

import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, Delete, X } from 'lucide-react';
import { evaluateExpression, formatAmountInput, parseAmount } from '../../lib/calculator';

export const CALCULATOR_KEY = 'orcamento-familiar:calculator';

/** Padrão LIGADA. Salva em localStorage ('1'/'0'). */
export function loadCalculatorEnabled(): boolean {
  try {
    const raw = localStorage.getItem(CALCULATOR_KEY);
    return raw === null ? true : raw === '1';
  } catch {
    return true;
  }
}

export function saveCalculatorEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(CALCULATOR_KEY, enabled ? '1' : '0');
  } catch {
    // armazenamento indisponível — a preferência só vale nesta sessão
  }
}

function isOperator(ch: string): boolean {
  return ch === '+' || ch === '-' || ch === '−' || ch === '×' || ch === '÷' || ch === '*' || ch === '/';
}

/** Trecho numérico atual (após o último operador) — para controlar a vírgula. */
function currentSegment(expr: string): string {
  const parts = expr.split(/[+\-−×÷*/]/);
  return parts[parts.length - 1] ?? '';
}

export function AmountCalculator({
  open,
  initialValue,
  title,
  onConfirm,
  onClose,
}: {
  open: boolean;
  /** Valor atual do campo (ex.: "123,45") — vira a expressão inicial. */
  initialValue?: string;
  title: string;
  /** Recebe o resultado em número (R$). */
  onConfirm: (value: number) => void;
  onClose: () => void;
}) {
  const [expr, setExpr] = useState('');

  // Ao abrir, começa do valor atual do campo (ou vazio).
  useEffect(() => {
    if (open) setExpr(initialValue ?? '');
  }, [open, initialValue]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const result = useMemo(() => evaluateExpression(expr), [expr]);
  const plainValue = useMemo(() => (result === null ? parseAmount(expr) : NaN), [expr, result]);
  /** Valor que o ✓ vai aplicar: resultado da expressão, ou o número digitado. */
  const confirmValue = result !== null ? result : Number.isFinite(plainValue) ? plainValue : null;
  const canConfirm = confirmValue !== null && confirmValue > 0;

  const pressDigit = (d: string) => setExpr((e) => e + d);
  const pressComma = () =>
    setExpr((e) => {
      const seg = currentSegment(e);
      if (seg.includes(',') || seg.includes('.')) return e;
      if (e === '' || isOperator(e[e.length - 1] ?? '')) return `${e}0,`;
      return `${e},`;
    });
  const pressOperator = (op: string) =>
    setExpr((e) => {
      if (e === '') return e;
      const last = e[e.length - 1] ?? '';
      if (isOperator(last)) return e.slice(0, -1) + op;
      return e + op;
    });
  const pressEquals = () => {
    if (result !== null) setExpr(formatAmountInput(result));
  };
  const pressConfirm = () => {
    if (canConfirm && confirmValue !== null) onConfirm(confirmValue);
  };

  const keyCls =
    'flex h-14 items-center justify-center rounded-2xl text-xl font-semibold tabular-nums transition active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent';
  const numKeyCls = `${keyCls} bg-slate-100 text-slate-800 hover:bg-slate-200 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700`;
  const opKeyCls = `${keyCls} bg-accent-soft text-accent hover:bg-accent-soft`;
  const utilKeyCls = `${keyCls} bg-slate-50 text-slate-500 hover:bg-slate-100 dark:bg-zinc-800/60 dark:text-zinc-400 dark:hover:bg-zinc-800`;

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          role="dialog"
          aria-modal="true"
          aria-label={title}
        >
          <button
            type="button"
            aria-label="Fechar calculadora"
            onClick={onClose}
            className="absolute inset-0 cursor-default bg-slate-900/50 backdrop-blur-[2px] dark:bg-black/60"
          />
          <motion.div
            className="relative w-full max-w-md rounded-t-3xl bg-white px-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))] pt-3 shadow-2xl sm:rounded-3xl dark:bg-zinc-900 dark:shadow-black/60"
            initial={{ y: 120, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 120, opacity: 0 }}
            transition={{ type: 'spring', damping: 30, stiffness: 340 }}
          >
            {/* Alça do bottom sheet */}
            <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-slate-200 dark:bg-zinc-700" aria-hidden />
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-500 dark:text-zinc-400">{title}</h2>
              <button
                type="button"
                onClick={onClose}
                aria-label="Fechar calculadora"
                className="rounded-full p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:hover:bg-zinc-800 dark:hover:text-zinc-300"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Visor: expressão + resultado */}
            <div className="mb-4 rounded-2xl border border-slate-100 bg-slate-50/70 px-4 py-3 text-right dark:border-zinc-800 dark:bg-zinc-800/50">
              <p className="min-h-6 break-all text-lg font-medium tabular-nums text-slate-500 dark:text-zinc-400">
                {expr || '0'}
              </p>
              <p className="font-display mt-1 truncate text-3xl font-bold tabular-nums text-slate-900 dark:text-white">
                {result !== null
                  ? result.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
                  : confirmValue !== null
                    ? confirmValue.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
                    : '—'}
              </p>
            </div>

            {/* Teclado */}
            <div className="grid grid-cols-4 gap-2" role="group" aria-label="Teclado da calculadora">
              <button type="button" onClick={() => setExpr('')} className={utilKeyCls} aria-label="Limpar tudo">
                C
              </button>
              <button
                type="button"
                onClick={() => setExpr((e) => e.slice(0, -1))}
                className={utilKeyCls}
                aria-label="Apagar um dígito"
              >
                <Delete className="h-5 w-5" />
              </button>
              <button type="button" onClick={() => pressOperator('÷')} className={opKeyCls} aria-label="Dividir">
                ÷
              </button>
              <button type="button" onClick={() => pressOperator('×')} className={opKeyCls} aria-label="Multiplicar">
                ×
              </button>

              {['7', '8', '9'].map((d) => (
                <button key={d} type="button" onClick={() => pressDigit(d)} className={numKeyCls}>
                  {d}
                </button>
              ))}
              <button type="button" onClick={() => pressOperator('−')} className={opKeyCls} aria-label="Subtrair">
                −
              </button>

              {['4', '5', '6'].map((d) => (
                <button key={d} type="button" onClick={() => pressDigit(d)} className={numKeyCls}>
                  {d}
                </button>
              ))}
              <button type="button" onClick={() => pressOperator('+')} className={opKeyCls} aria-label="Somar">
                +
              </button>

              {['1', '2', '3'].map((d) => (
                <button key={d} type="button" onClick={() => pressDigit(d)} className={numKeyCls}>
                  {d}
                </button>
              ))}
              <button
                type="button"
                onClick={pressEquals}
                className={opKeyCls}
                aria-label="Calcular"
                disabled={result === null}
              >
                =
              </button>

              <button type="button" onClick={() => pressDigit('00')} className={numKeyCls}>
                00
              </button>
              <button type="button" onClick={() => pressDigit('0')} className={numKeyCls}>
                0
              </button>
              <button type="button" onClick={pressComma} className={numKeyCls} aria-label="Vírgula decimal">
                ,
              </button>
              <button
                type="button"
                onClick={pressConfirm}
                className={`${keyCls} bg-accent text-white hover:bg-accent-hover disabled:opacity-40`}
                aria-label="Confirmar valor"
                disabled={!canConfirm}
              >
                <Check className="h-6 w-6" strokeWidth={3} />
              </button>
            </div>
            <p className="mt-3 text-center text-xs text-slate-400 dark:text-zinc-500">
              Toque em ✓ para aplicar o resultado no campo.
            </p>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
