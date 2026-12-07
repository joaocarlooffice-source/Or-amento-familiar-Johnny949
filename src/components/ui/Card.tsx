import type { ReactNode } from 'react';

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={`rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_3px_rgba(15,23,42,0.06),0_4px_16px_-4px_rgba(15,23,42,0.08)] dark:border-zinc-800 dark:bg-[#18181B] dark:shadow-[0_1px_3px_rgba(0,0,0,0.4)] ${className ?? ''}`}
    >
      {children}
    </div>
  );
}
