const TONE_STYLES = {
  green: 'bg-emerald-500',
  amber: 'bg-amber-500',
  red: 'bg-rose-500',
  // Tom de destaque do tema — progresso neutro (reserva, fatia dos gastos).
  // Os tons semânticos (green/amber/red) continuam para limites e tetos.
  accent: 'bg-accent',
} as const;

export function ProgressBar({
  value,
  tone = 'green',
}: {
  value: number;
  tone?: 'green' | 'amber' | 'red' | 'accent';
}) {
  const pct = Math.max(0, Math.min(100, value));
  return (
    <div
      className="h-2 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-zinc-800"
      role="progressbar"
      aria-valuenow={Math.round(pct)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div
        className={`h-full rounded-full transition-[width] duration-500 ease-out ${TONE_STYLES[tone]}`}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}
