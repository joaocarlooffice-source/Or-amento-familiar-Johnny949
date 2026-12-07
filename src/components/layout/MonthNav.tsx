import { ChevronLeft, ChevronRight } from 'lucide-react';
import { MONTHS_PT } from '../../types';

export function MonthNav({
  year,
  month,
  onChange,
}: {
  year: number;
  month: number;
  onChange: (year: number, month: number) => void;
}) {
  const currentYear = new Date().getFullYear();
  const years: number[] = [];
  for (let y = currentYear - 2; y <= currentYear + 2; y++) years.push(y);

  const prev = () => {
    if (month === 1) onChange(year - 1, 12);
    else onChange(year, month - 1);
  };
  const next = () => {
    if (month === 12) onChange(year + 1, 1);
    else onChange(year, month + 1);
  };

  return (
    <div className="flex items-center gap-1 sm:gap-2">
      <button
        type="button"
        onClick={prev}
        aria-label="Mês anterior"
        className="rounded-full p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
      >
        <ChevronLeft className="h-5 w-5" />
      </button>

      <div className="flex min-w-0 items-center gap-2">
        <span className="truncate text-base font-semibold text-slate-800 sm:text-lg dark:text-zinc-100">
          {MONTHS_PT[month - 1]} de {year}
        </span>
        <select
          value={year}
          onChange={(e) => onChange(Number(e.target.value), month)}
          aria-label="Selecionar ano"
          className="shrink-0 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-sm font-medium text-slate-600 shadow-sm transition focus:border-emerald-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300"
        >
          {years.map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </select>
      </div>

      <button
        type="button"
        onClick={next}
        aria-label="Próximo mês"
        className="rounded-full p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
      >
        <ChevronRight className="h-5 w-5" />
      </button>
    </div>
  );
}
