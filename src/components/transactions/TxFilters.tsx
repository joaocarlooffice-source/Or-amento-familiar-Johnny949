// ── Filtro transversal por tag + categoria ────────────────────────────────
// Tags são um recorte transversal: um lançamento pode ter várias tags e
// uma tag atravessa categorias. Este filtro (tag combinada com categoria)
// é usado nos extratos (Contas) e no dia (Calendário). Nas páginas de
// lista (Lançamentos) já existe busca por tag — aqui o filtro é local à
// conta/dia exibido.

import { useMemo } from 'react';
import type { Transaction } from '../../types';
import { AppSelect } from '../ui/Select';

export interface TxFilterState {
  tag: string; // 'all' = todas
  categoryId: string; // 'all' = todas
}

export const EMPTY_TX_FILTER: TxFilterState = { tag: 'all', categoryId: 'all' };

export function filterTransactions(txs: Transaction[], f: TxFilterState): Transaction[] {
  return txs.filter((t) => {
    if (f.tag !== 'all' && !(t.tags ?? []).includes(f.tag)) return false;
    if (f.categoryId !== 'all' && t.categoryId !== f.categoryId) return false;
    return true;
  });
}

export function TxFilters({
  txs,
  categories,
  value,
  onChange,
}: {
  /** Lançamentos em exibição — as opções saem deles (só tags/categorias presentes). */
  txs: Transaction[];
  /** Nome/cor de cada categoria (para o rótulo das opções). */
  categories: { id: string; name: string; color: string }[];
  value: TxFilterState;
  onChange: (f: TxFilterState) => void;
}) {
  const catById = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories],
  );

  const tagOptions = useMemo(() => {
    const tags = new Set<string>();
    for (const t of txs) for (const tag of t.tags ?? []) tags.add(tag);
    return [
      { value: 'all', label: 'Todas as tags' },
      ...[...tags].sort((a, b) => a.localeCompare(b)).map((tag) => ({ value: tag, label: `#${tag}` })),
    ];
  }, [txs]);

  const categoryOptions = useMemo(() => {
    const ids = new Set<string>();
    for (const t of txs) ids.add(t.categoryId);
    return [
      { value: 'all', label: 'Todas as categorias' },
      ...[...ids]
        .map((id) => catById.get(id))
        .filter((c): c is { id: string; name: string; color: string } => !!c)
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((c) => ({
          value: c.id,
          label: c.name,
          icon: (
            <span
              className="inline-block h-3 w-3 rounded-full"
              style={{ backgroundColor: c.color }}
              aria-hidden
            />
          ),
        })),
    ];
  }, [txs, catById]);

  // Sem tags nem categorias variadas, não há o que filtrar.
  if (tagOptions.length <= 1 && categoryOptions.length <= 1) return null;

  return (
    <div className="grid grid-cols-2 gap-2">
      <AppSelect
        label="Filtrar por tag"
        value={value.tag}
        onChange={(tag) => onChange({ ...value, tag })}
        options={tagOptions}
      />
      <AppSelect
        label="Filtrar por categoria"
        value={value.categoryId}
        onChange={(categoryId) => onChange({ ...value, categoryId })}
        options={categoryOptions}
      />
    </div>
  );
}
