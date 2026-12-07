import { useApp } from '../../store/AppContext';
import { formatBRL } from '../../lib/format';

export function Money({ value, className }: { value: number; className?: string }) {
  const { privacy } = useApp();

  if (privacy) {
    return (
      <span
        className={`inline-block select-none tabular-nums blur-[5px] ${className ?? ''}`}
        aria-label="Valor oculto"
        title="Valor oculto (modo privacidade)"
      >
        R$&nbsp;••••••
      </span>
    );
  }

  return (
    <span className={`tabular-nums ${className ?? ''}`}>{formatBRL(value)}</span>
  );
}
