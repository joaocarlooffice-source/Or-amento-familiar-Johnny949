import { motion } from 'framer-motion';
import type { LucideIcon } from 'lucide-react';
import { Money } from './Money';

const TONE_STYLES = {
  income: {
    icon: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-400',
    value: 'text-emerald-600 dark:text-emerald-400',
  },
  expense: {
    icon: 'bg-rose-50 text-rose-600 dark:bg-rose-500/10 dark:text-rose-400',
    value: 'text-rose-600 dark:text-rose-400',
  },
  neutral: {
    icon: 'bg-slate-100 text-slate-500 dark:bg-zinc-800 dark:text-zinc-400',
    value: 'text-slate-800 dark:text-zinc-100',
  },
  accent: {
    icon: 'bg-emerald-500 text-white dark:bg-emerald-500 dark:text-white',
    value: 'text-emerald-600 dark:text-emerald-400',
  },
} as const;

export function StatCard({
  label,
  value,
  icon: Icon,
  tone,
  sub,
}: {
  label: string;
  value: number;
  icon: LucideIcon;
  tone: 'income' | 'expense' | 'neutral' | 'accent';
  sub?: string;
}) {
  const style = TONE_STYLES[tone];
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: 'easeOut' }}
      className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_3px_rgba(15,23,42,0.06),0_4px_16px_-4px_rgba(15,23,42,0.08)] sm:p-5 dark:border-zinc-800 dark:bg-[#18181B]"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-slate-500 dark:text-zinc-400">
            {label}
          </p>
          <Money
            value={value}
            className={`mt-1 block text-xl font-bold tracking-tight sm:text-2xl ${style.value}`}
          />
          {sub && (
            <p className="mt-1 truncate text-xs text-slate-400 dark:text-zinc-500">{sub}</p>
          )}
        </div>
        <div
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${style.icon}`}
        >
          <Icon className="h-5 w-5" strokeWidth={2} />
        </div>
      </div>
    </motion.div>
  );
}
