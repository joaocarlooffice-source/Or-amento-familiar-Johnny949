import type { Owner, TxStatus } from '../../types';
import { useApp } from '../../store/AppContext';
import { ownerLabel } from '../../lib/owner';

const STATUS_STYLES: Record<TxStatus, { label: string; classes: string }> = {
  pago: {
    label: 'Pago',
    classes:
      'bg-emerald-50 text-emerald-700 ring-emerald-600/20 dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-400/20',
  },
  pendente: {
    label: 'Pendente',
    classes:
      'bg-amber-50 text-amber-700 ring-amber-600/20 dark:bg-amber-500/10 dark:text-amber-300 dark:ring-amber-400/20',
  },
  atrasado: {
    label: 'Atrasado',
    classes:
      'bg-rose-50 text-rose-700 ring-rose-600/20 dark:bg-rose-500/10 dark:text-rose-300 dark:ring-rose-400/20',
  },
};

export function StatusBadge({ status }: { status: TxStatus }) {
  const style = STATUS_STYLES[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${style.classes}`}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {style.label}
    </span>
  );
}

const OWNER_STYLES: Record<Owner, string> = {
  eu: 'bg-sky-50 text-sky-700 ring-sky-600/20 dark:bg-sky-500/10 dark:text-sky-300 dark:ring-sky-400/20',
  conjuge:
    'bg-violet-50 text-violet-700 ring-violet-600/20 dark:bg-violet-500/10 dark:text-violet-300 dark:ring-violet-400/20',
  casal:
    'bg-emerald-50 text-emerald-700 ring-emerald-600/20 dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-400/20',
};

/** Selo do titular: o nome vem dos membros configurados (João / Bia). */
export function OwnerBadge({ owner }: { owner: Owner }) {
  const { state } = useApp();
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${OWNER_STYLES[owner]}`}
    >
      {ownerLabel(owner, state.memberNames)}
    </span>
  );
}
