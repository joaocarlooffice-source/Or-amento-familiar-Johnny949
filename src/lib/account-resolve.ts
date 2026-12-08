// ── Resolução da Conta única do formulário de lançamento ────────────────
// O formulário tem UM único seletor "Conta" (logo depois do Valor) com os
// valores: 'dinheiro' | 'conta-corrente' | 'pix' | `cartao:<cardId>`.
// Este módulo é puro (sem React/estado) para poder ser testado isolado.
//
// Regras:
// - Dinheiro / Conta corrente / Pix → account, nunca cardId.
// - `cartao:<id>` → cardId (só na despesa; receita nunca vai para cartão).
// - Cartão desconhecido (id fora da lista conhecida, ex.: preset com
//   defaultCardId de um cartão excluído) → despesa sem cartão
//   (account 'conta-corrente'), nunca trava.
// - Valor desconhecido/vazio → 'conta-corrente' (padrão seguro).

import type { Transaction, TxAccount, TxType } from '../types';

/** Valor do seletor único de Conta. */
export type ContaValue = TxAccount | `cartao:${string}` | string;

export const ACCOUNT_VALUES: TxAccount[] = ['dinheiro', 'conta-corrente', 'pix'];

export function isContaValue(value: string): value is TxAccount {
  return (ACCOUNT_VALUES as string[]).includes(value);
}

/** Extrai o id de `cartao:<id>` (ou null quando não é um valor de cartão). */
export function cardIdOfContaValue(value: string): string | null {
  if (!value.startsWith('cartao:')) return null;
  const id = value.slice('cartao:'.length);
  return id === '' ? null : id;
}

export interface ResolveAccountOptions {
  /** Tipo do lançamento; receita nunca resolve para cartão. */
  type?: TxType;
  /**
   * Ids dos cartões cadastrados. Quando informado, um `cartao:<id>` fora
   * da lista cai para despesa sem cartão. Quando omitido, qualquer
   * `cartao:<id>` é aceito (caso da edição, que preserva o cardId salvo
   * mesmo que o cartão tenha sido excluído depois).
   */
  knownCardIds?: string[];
}

export interface ResolvedAccount {
  cardId?: string;
  account?: TxAccount;
}

/**
 * Resolve o valor do seletor único de Conta em { cardId, account }.
 * Nunca devolve os dois ao mesmo tempo: cartão escolhido → só cardId;
 * conta escolhida → só account.
 */
export function resolveAccountSelection(
  value: string,
  opts: ResolveAccountOptions = {},
): ResolvedAccount {
  const cardId = cardIdOfContaValue(value);
  if (cardId !== null) {
    // Receita não vai para cartão de crédito.
    if (opts.type === 'receita') return { account: 'conta-corrente' };
    // Cartão inexistente → despesa sem cartão (não trava).
    if (opts.knownCardIds && !opts.knownCardIds.includes(cardId)) {
      return { account: 'conta-corrente' };
    }
    return { cardId };
  }
  if (isContaValue(value)) return { account: value };
  return { account: 'conta-corrente' };
}

/**
 * Valor inicial do seletor para um lançamento novo a partir do preset do
 * menu do "+": só "Despesa no cartão" (defaultCardId) abre com a Conta
 * num cartão — e só se o cartão ainda existir. Todo o resto abre em
 * Conta corrente.
 */
export function initialContaValue(
  defaultCardId: string | undefined,
  knownCardIds: string[],
): ContaValue {
  if (defaultCardId && knownCardIds.includes(defaultCardId)) {
    return `cartao:${defaultCardId}`;
  }
  return 'conta-corrente';
}

/**
 * Valor do seletor correspondente a um lançamento já salvo (edição):
 * despesa com cardId → `cartao:<id>` (mesmo que o cartão não exista
 * mais — o formulário preserva o cardId salvo); senão a account salva
 * (ou Conta corrente quando não há nenhuma).
 */
export function contaValueDe(tx: Pick<Transaction, 'type' | 'cardId' | 'account'>): ContaValue {
  if (tx.type === 'despesa' && tx.cardId) return `cartao:${tx.cardId}`;
  return tx.account ?? 'conta-corrente';
}
