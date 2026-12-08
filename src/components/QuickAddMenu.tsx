// ── Menu do botão "+" (fase 3) ───────────────────────────────────────────
// Abre subindo acima do "+", com as 4 opções de lançamento rápido.
// Fecha ao escolher, ao tocar fora ou com Esc.

import { useEffect, useRef } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowLeftRight, CreditCard, Minus, Plus } from 'lucide-react';
import type { TxType } from '../types';

export type QuickAddChoice =
  | { kind: 'receita' }
  | { kind: 'despesa' }
  | { kind: 'transferencia' }
  | { kind: 'despesa-cartao' };

export type QuickAddPreset = { defaultType?: TxType; defaultCardId?: string };

const OPTIONS: {
  choice: QuickAddChoice;
  label: string;
  hint: string;
  icon: typeof Plus;
  iconCls: string;
}[] = [
  {
    choice: { kind: 'transferencia' },
    label: 'Transferência',
    hint: 'Mover entre contas, cartão ou reserva',
    icon: ArrowLeftRight,
    iconCls: 'bg-slate-100 text-slate-600 dark:bg-zinc-800 dark:text-zinc-300',
  },
  {
    choice: { kind: 'receita' },
    label: 'Receita',
    hint: 'Salário, venda, reembolso…',
    icon: Plus,
    iconCls: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-400',
  },
  {
    choice: { kind: 'despesa' },
    label: 'Despesa',
    hint: 'Conta, compra à vista, Pix…',
    icon: Minus,
    iconCls: 'bg-rose-50 text-rose-600 dark:bg-rose-500/10 dark:text-rose-400',
  },
  {
    choice: { kind: 'despesa-cartao' },
    label: 'Despesa no cartão',
    hint: 'Compra no crédito, com parcelas',
    icon: CreditCard,
    iconCls: 'bg-accent-soft text-accent',
  },
];

export function QuickAddMenu({
  open,
  onClose,
  onSelect,
  align = 'center',
}: {
  open: boolean;
  onClose: () => void;
  onSelect: (choice: QuickAddChoice) => void;
  /** Alinhamento horizontal em relação ao botão "+". */
  align?: 'center' | 'left';
}) {
  const ref = useRef<HTMLDivElement>(null);

  // Fecha ao tocar fora ou com Esc.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent | TouchEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    // O clique que abriu o menu não deve fechá-lo na mesma hora.
    const t = window.setTimeout(() => {
      document.addEventListener('mousedown', onDown);
      document.addEventListener('touchstart', onDown);
    }, 0);
    document.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('touchstart', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          ref={ref}
          role="menu"
          aria-label="Novo lançamento"
          initial={{ opacity: 0, y: 16, scale: 0.96, x: align === 'center' ? '-50%' : 0 }}
          animate={{ opacity: 1, y: 0, scale: 1, x: align === 'center' ? '-50%' : 0 }}
          exit={{ opacity: 0, y: 12, scale: 0.96, x: align === 'center' ? '-50%' : 0 }}
          transition={{ type: 'spring', stiffness: 480, damping: 34 }}
          className={`absolute bottom-[calc(100%+10px)] z-50 w-72 origin-bottom rounded-3xl border border-slate-200/80 bg-white p-2 shadow-[0_8px_32px_-8px_rgba(15,23,42,0.25)] dark:border-zinc-800 dark:bg-zinc-900 dark:shadow-black/50 ${
            align === 'center' ? 'left-1/2' : 'left-0'
          }`}
          style={{ transformOrigin: 'bottom center' }}
        >
          <p className="px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400 dark:text-zinc-500">
            Novo lançamento
          </p>
          <ul className="space-y-0.5">
            {OPTIONS.map(({ choice, label, hint, icon: Icon, iconCls }, i) => (
              <motion.li
                key={label}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.04 * i, duration: 0.18 }}
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => onSelect(choice)}
                  className="flex w-full items-center gap-3 rounded-2xl px-2.5 py-2.5 text-left transition hover:bg-slate-50 active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:hover:bg-zinc-800/70"
                >
                  <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${iconCls}`}>
                    <Icon className="h-5 w-5" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-slate-800 dark:text-zinc-100">
                      {label}
                    </span>
                    <span className="block truncate text-xs text-slate-500 dark:text-zinc-400">
                      {hint}
                    </span>
                  </span>
                </button>
              </motion.li>
            ))}
          </ul>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
