import type { Transaction } from '../types/index.js';

/**
 * Parcelas do mesmo grupo com número maior que a atual (as "seguintes").
 * As anteriores nunca entram — nem para mudar status nem para excluir.
 * Lançamento sem grupo (ou grupo sem seguintes) retorna lista vazia.
 */
export function followingGroupTransactions(
  transactions: Transaction[],
  current: Transaction,
): Transaction[] {
  const groupId = current.recurring?.groupId;
  if (!groupId) return [];
  const num = current.recurring?.installmentNumber ?? 0;
  return transactions.filter(
    (t) =>
      t.id !== current.id &&
      t.recurring?.groupId === groupId &&
      (t.recurring.installmentNumber ?? 0) > num,
  );
}
