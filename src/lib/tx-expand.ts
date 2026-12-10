import type { Transaction } from '../types/index.js';
import { addMonthsISO, uid } from './format.js';

/**
 * Entrada da expansão: um lançamento novo, sem id/datas de controle.
 * Mesmo formato do `NewTransactionInput` do store (definido aqui para
 * este módulo não depender do AppContext e continuar testável isolado).
 */
export interface ExpandTxInput extends Omit<Transaction, 'id' | 'createdAt' | 'updatedAt'> {
  installments?: number; // >1: gera N parcelas mensais
  repeatMonths?: number; // recorrência: repete nos próximos N meses (inclui o mês atual)
  firstInstallment?: number; // parcela atual (2..N): gera só de firstInstallment até N
  /**
   * true: com Efetivada ligada, TODAS as parcelas geradas entram como
   * Pagas ("Esta e as seguintes também"). Ausente/false: só a primeira
   * herda o 'pago'; as seguintes entram como pendente.
   */
  payFollowing?: boolean;
}

/**
 * Expande um lançamento novo em 1..N transações mensais (parcelas ou
 * repetição). Chamado só para receita/despesa — transferência é tratada
 * à parte no reducer (um único lançamento).
 *
 * Status: só a primeira transação gerada herda o status informado
 * (ex.: 'pago' quando Efetivada está ligada). As seguintes entram como
 * 'pendente' quando o status informado é 'pago' — uma parcela futura
 * ainda não foi paga — exceto com `payFollowing: true` ("Esta e as
 * seguintes também"), que marca todas como pagas. Com status
 * 'pendente', todas ficam pendentes. Assim, o Resumo conta só a
 * parcela lançada como realizado e as futuras como previsto.
 */
export function expandNewTransaction(input: ExpandTxInput, now: string): Transaction[] {
  const { installments, repeatMonths, firstInstallment, payFollowing, ...base } = input;
  const txs: Transaction[] = [];
  const n = installments && installments > 1 ? installments : repeatMonths && repeatMonths > 1 ? repeatMonths : 1;
  const groupId = n > 1 ? uid() : undefined;
  // Parcela inicial: quando informada (2..N), gera só de first até N.
  // A data informada é a da parcela atual, então as datas avançam
  // mensalmente a partir dela. Valor fora de 1..N (ou ausente) vira 1.
  const first =
    installments && installments > 1 && firstInstallment && firstInstallment >= 1 && firstInstallment <= n
      ? Math.floor(firstInstallment)
      : 1;
  for (let i = first; i <= n; i++) {
    const date = addMonthsISO(base.date, i - first);
    txs.push({
      ...base,
      id: uid(),
      date,
      description: n > 1 ? `${base.description} (${i}/${n})` : base.description,
      status:
        i === first
          ? base.status
          : base.status === 'pago'
            ? payFollowing
              ? 'pago'
              : 'pendente'
            : base.status,
      recurring:
        n > 1
          ? {
              frequency: 'mensal',
              installmentsTotal: installments && installments > 1 ? installments : undefined,
              installmentNumber: i,
              groupId,
            }
          : base.recurring,
      createdAt: now,
      updatedAt: now,
    });
  }
  return txs;
}
