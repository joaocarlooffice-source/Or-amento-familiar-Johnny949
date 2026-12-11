import type { Transaction } from '../types/index.js';

/** Sufixo " (n/N)" que a criação de parcelas acrescenta à descrição. */
const INSTALLMENT_SUFFIX_RE = / \(\d+\/\d+\)$/;

/** Remove o sufixo " (n/N)" do fim da descrição, se houver. */
export function stripInstallmentSuffix(description: string): string {
  return description.replace(INSTALLMENT_SUFFIX_RE, '');
}

/** A descrição termina com o sufixo " (n/N)" do parcelamento? */
export function hasInstallmentSuffix(description: string): boolean {
  return INSTALLMENT_SUFFIX_RE.test(description);
}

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
