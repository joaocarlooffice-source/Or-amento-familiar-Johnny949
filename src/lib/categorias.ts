// ── Helpers puros da página Categorias ──────────────────────────────────
// Funções sem React, testáveis isoladas com Node (ver
// scripts/test-categorias.mjs).
//
// Decisões documentadas:
// - "Mover transações" move SÓ os lançamentos (UPDATE_TX por lançamento).
//   Os valores planejados (planned) NÃO são movidos: a tarefa especifica
//   só os lançamentos, e o planejado pertence ao mês/categoria de origem
//   (o usuário replaneja se quiser). A exclusão de categoria continua
//   movendo planejados junto (regra antiga, mantida).
// - O destino do movimento é sempre outra categoria do MESMO kind
//   (receita → receita, fixa → fixa, cartao → cartao, eventual →
//   eventual) e ativa (não arquivada).
// - "Gráfico" ficou FORA do menu da categoria: o gráfico por categoria
//   já existe na página Gráficos (métrica "Por categoria").
// - Ordenação: Alfabética (nome, pt-BR) ou Por valor (total do mês,
//   do maior para o menor; empate desempatado pelo nome).

import type { Category, Transaction } from '../types';

/**
 * Devolve a lista de lançamentos com todos os da categoria `fromId`
 * reatribuídos para `toId`. Não muda nada quando fromId === toId.
 * A página aplica o resultado com um UPDATE_TX por lançamento movido.
 */
export function moveCategoryTransactions(
  transactions: Transaction[],
  fromId: string,
  toId: string,
): Transaction[] {
  if (fromId === toId) return transactions;
  return transactions.map((t) => (t.categoryId === fromId ? { ...t, categoryId: toId } : t));
}

export type CategorySortMode = 'alfabetica' | 'valor';

/**
 * Ordena as categorias: Alfabética pelo nome (pt-BR) ou Por valor pelo
 * total do mês (maior primeiro; empate vai pelo nome). Não muta a lista.
 */
export function sortCategories(
  categories: Category[],
  mode: CategorySortMode,
  monthTotals: Map<string, number>,
): Category[] {
  const byName = (a: Category, b: Category) => a.name.localeCompare(b.name, 'pt-BR');
  if (mode === 'alfabetica') return [...categories].sort(byName);
  return [...categories].sort((a, b) => {
    const diff = (monthTotals.get(b.id) ?? 0) - (monthTotals.get(a.id) ?? 0);
    return diff !== 0 ? diff : byName(a, b);
  });
}
