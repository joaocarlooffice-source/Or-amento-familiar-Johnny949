/**
 * Teste isolado do resumo dos cartões (seção "Contas e cartões").
 *
 * Roda sem framework e sem React: compila só este arquivo + cards-summary
 * + invoice + calc + format com o tsc e executa com o node.
 *
 *   npx tsc --ignoreConfig src/lib/__tests__/cards-summary.test.ts \
 *     --outDir /tmp/cs-test --module nodenext --target es2022 \
 *     --moduleResolution nodenext --esModuleInterop --skipLibCheck --types node
 *   node --test /tmp/cs-test/lib/__tests__/cards-summary.test.js
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { AppState, Transaction } from '../../types/index.js';
import { cardsSummary } from '../cards-summary.js';

function tx(partial: Partial<Transaction> & { id: string; date: string; amount: number }): Transaction {
  return {
    description: partial.id,
    type: 'despesa',
    categoryId: 'cat',
    owner: 'eu',
    status: 'pago',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...partial,
  };
}

function makeState(): AppState {
  return {
    version: 1,
    categories: [{ id: 'cat', name: 'Cartão', kind: 'cartao', color: '#f43f5e', icon: 'CreditCard' }],
    transactions: [
      tx({ id: 'dez', date: '2026-12-05', amount: 400, cardId: 'c1' }),
      tx({ id: 'jan', date: '2027-01-10', amount: 600, cardId: 'c1' }),
      tx({ id: 'jan-pend', date: '2027-01-15', amount: 100, cardId: 'c2', status: 'pendente' }),
      tx({ id: 'jan-ign', date: '2027-01-12', amount: 999, cardId: 'c1', ignored: true }),
      tx({ id: 'sem-cartao', date: '2026-12-08', amount: 50 }),
    ],
    cards: [
      { id: 'c1', name: 'Nubank', holder: 'eu', limit: 2000, closingDay: 10, dueDay: 19, color: '#7c3aed' },
      { id: 'c2', name: 'Itaú', holder: 'eu', limit: 1000, closingDay: 5, dueDay: 7, color: '#f97316' },
    ],
    goals: [],
    planned: [],
    householdName: 'Teste',
    memberNames: { eu: 'Eu', conjuge: 'Cônjuge' },
    openingBalance: 0,
    createdAt: '2026-01-01T00:00:00.000Z',
  };
}

describe('resumo dos cartões', () => {
  const state = makeState();

  it('fatura do mês, próxima fatura com referência, limites e % usado', () => {
    const s = cardsSummary(state, 2026, 12);
    assert.equal(s.faturaMes, 400); // só dez/2026, sem cartão e ignorado fora
    assert.equal(s.faturaMesLabel, 'Dez/2026');
    assert.equal(s.proximaFatura, 700); // jan/2027: 600 + 100 pendente
    assert.equal(s.proximaFaturaLabel, 'Jan/2027');
    assert.equal(s.limiteTotal, 3000);
    assert.equal(s.limiteDisponivel, 2600);
    assert.equal(s.usoPct, (400 / 3000) * 100);
  });

  it('faturas a pagar somam só as despesas no cartão não pagas', () => {
    const s = cardsSummary(state, 2026, 12);
    assert.equal(s.faturasAPagar, 100);
    assert.equal(s.faturasAPagarCount, 1);
  });

  it('sem cartões: limites e % usado em 0', () => {
    const s = cardsSummary({ ...state, cards: [], transactions: [] }, 2026, 12);
    assert.equal(s.limiteTotal, 0);
    assert.equal(s.limiteDisponivel, 0);
    assert.equal(s.usoPct, 0);
    assert.equal(s.faturaMes, 0);
  });
});
