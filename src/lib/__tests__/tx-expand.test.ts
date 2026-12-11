/**
 * Teste isolado da expansão de parcelas/repetições do ADD_TX
 * (src/lib/tx-expand.ts): só a primeira transação gerada herda o
 * status "pago" (Efetivada ligada); as seguintes entram como pendente.
 *
 * Roda sem framework e sem React: compila só este arquivo + tx-expand
 * com o tsc e executa com o node.
 *
 *   npx tsc --ignoreConfig src/lib/__tests__/tx-expand.test.ts \
 *     --outDir /tmp/txe-test --module nodenext --target es2022 \
 *     --moduleResolution nodenext --esModuleInterop --skipLibCheck --types node
 *   node --test /tmp/txe-test/__tests__/tx-expand.test.js
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { expandNewTransaction, type ExpandTxInput } from '../tx-expand.js';

const NOW = '2026-12-10T12:00:00.000Z';

function baseTx(overrides: Partial<ExpandTxInput> = {}): ExpandTxInput {
  return {
    description: 'Faculdade',
    amount: 300,
    type: 'despesa',
    categoryId: 'cat-educacao',
    owner: 'casal',
    date: '2027-01-10',
    status: 'pago',
    ...overrides,
  };
}

describe('expandNewTransaction — status das parcelas', () => {
  it('3 parcelas com Efetivada ligada: só a 1ª é paga, as outras pendentes', () => {
    const txs = expandNewTransaction(baseTx({ installments: 3 }), NOW);
    assert.equal(txs.length, 3);
    assert.deepEqual(
      txs.map((t) => t.status),
      ['pago', 'pendente', 'pendente'],
    );
    assert.deepEqual(
      txs.map((t) => t.recurring?.installmentNumber),
      [1, 2, 3],
    );
    assert.deepEqual(
      txs.map((t) => t.date),
      ['2027-01-10', '2027-02-10', '2027-03-10'],
    );
    assert.deepEqual(
      txs.map((t) => t.description),
      ['Faculdade (1/3)', 'Faculdade (2/3)', 'Faculdade (3/3)'],
    );
    // mesmo grupo, ids diferentes
    const groupId = txs[0].recurring?.groupId;
    assert.ok(groupId);
    assert.ok(txs.every((t) => t.recurring?.groupId === groupId));
    assert.equal(new Set(txs.map((t) => t.id)).size, 3);
  });

  it('lançando a 2ª de 3 como paga: só a 2ª é paga, a 3ª é pendente', () => {
    const txs = expandNewTransaction(baseTx({ installments: 3, firstInstallment: 2 }), NOW);
    assert.equal(txs.length, 2);
    assert.deepEqual(
      txs.map((t) => t.status),
      ['pago', 'pendente'],
    );
    assert.deepEqual(
      txs.map((t) => t.recurring?.installmentNumber),
      [2, 3],
    );
    assert.deepEqual(
      txs.map((t) => t.date),
      ['2027-01-10', '2027-02-10'],
    );
  });

  it('3 parcelas com Efetivada ligada e "esta e as seguintes": todas pagas', () => {
    const txs = expandNewTransaction(baseTx({ installments: 3, payFollowing: true }), NOW);
    assert.equal(txs.length, 3);
    assert.ok(txs.every((t) => t.status === 'pago'));
  });

  it('3 parcelas com Efetivada ligada e "esta e as seguintes" a partir da 2ª: 2ª e 3ª pagas', () => {
    const txs = expandNewTransaction(
      baseTx({ installments: 3, firstInstallment: 2, payFollowing: true }),
      NOW,
    );
    assert.equal(txs.length, 2);
    assert.ok(txs.every((t) => t.status === 'pago'));
  });

  it('3 parcelas com Efetivada desligada: todas pendentes', () => {
    const txs = expandNewTransaction(baseTx({ installments: 3, status: 'pendente' }), NOW);
    assert.equal(txs.length, 3);
    assert.ok(txs.every((t) => t.status === 'pendente'));
  });

  it('lançamento único pago: mantém o status e não cria grupo', () => {
    const txs = expandNewTransaction(baseTx({}), NOW);
    assert.equal(txs.length, 1);
    assert.equal(txs[0].status, 'pago');
    assert.equal(txs[0].description, 'Faculdade');
    assert.equal(txs[0].recurring, undefined);
  });

  it('repetição mensal com Efetivada ligada: só o 1º mês é pago', () => {
    const txs = expandNewTransaction(baseTx({ repeatMonths: 3 }), NOW);
    assert.equal(txs.length, 3);
    assert.deepEqual(
      txs.map((t) => t.status),
      ['pago', 'pendente', 'pendente'],
    );
  });

  it('receita com repetição mensal por 3 meses: gera 3 receitas, uma por mês, no mesmo grupo', () => {
    const txs = expandNewTransaction(
      baseTx({ type: 'receita', categoryId: 'cat-minha-renda', repeatMonths: 3 }),
      NOW,
    );
    assert.equal(txs.length, 3);
    assert.deepEqual(
      txs.map((t) => t.date),
      ['2027-01-10', '2027-02-10', '2027-03-10'],
    );
    assert.deepEqual(
      txs.map((t) => t.description),
      ['Faculdade (1/3)', 'Faculdade (2/3)', 'Faculdade (3/3)'],
    );
    assert.deepEqual(
      txs.map((t) => t.recurring?.installmentNumber),
      [1, 2, 3],
    );
    assert.ok(txs.every((t) => t.type === 'receita'));
    assert.ok(txs.every((t) => t.amount === 300));
    const groupId = txs[0].recurring?.groupId;
    assert.ok(groupId);
    assert.ok(txs.every((t) => t.recurring?.groupId === groupId));
    assert.equal(new Set(txs.map((t) => t.id)).size, 3);
  });

  it('parcela inicial fora de 1..N vira 1ª', () => {
    const txs = expandNewTransaction(baseTx({ installments: 3, firstInstallment: 9 }), NOW);
    assert.equal(txs.length, 3);
    assert.equal(txs[0].recurring?.installmentNumber, 1);
    assert.equal(txs[0].status, 'pago');
  });
});
