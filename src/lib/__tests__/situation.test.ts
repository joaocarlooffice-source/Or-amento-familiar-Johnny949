/**
 * Teste isolado da discriminação por situação (Receitas/Despesas).
 *
 * Roda sem framework e sem React: compila só este arquivo + situation
 * com o tsc e executa com o node.
 *
 *   npx tsc --ignoreConfig src/lib/__tests__/situation.test.ts \
 *     --outDir /tmp/sit-test --module nodenext --target es2022 \
 *     --moduleResolution nodenext --esModuleInterop --skipLibCheck --types node
 *   node --test /tmp/sit-test/lib/__tests__/situation.test.js
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { Transaction } from '../../types/index.js';
import { classifySituation, situationBreakdown } from '../situation.js';

function tx(partial: Partial<Transaction> & { id: string; date: string; amount: number }): Transaction {
  return {
    description: partial.id,
    type: 'despesa',
    categoryId: 'cat',
    owner: 'eu',
    status: 'pendente',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...partial,
  };
}

// Hoje fixo: 2026-02-15.
const TODAY = '2026-02-15';

describe('classificação por situação', () => {
  it('pago é efetivada, qualquer que seja a data', () => {
    assert.equal(classifySituation(tx({ id: 'a', date: '2026-02-01', amount: 10, status: 'pago' }), TODAY), 'efetivada');
    assert.equal(classifySituation(tx({ id: 'b', date: '2026-03-01', amount: 10, status: 'pago' }), TODAY), 'efetivada');
  });

  it('pendente/atrasado com data < hoje é vencida', () => {
    assert.equal(classifySituation(tx({ id: 'a', date: '2026-02-14', amount: 10 }), TODAY), 'vencida');
    assert.equal(
      classifySituation(tx({ id: 'b', date: '2026-02-14', amount: 10, status: 'atrasado' }), TODAY),
      'vencida',
    );
  });

  it('vence hoje ou em até 7 dias é próximo do vencimento (limite inclusivo)', () => {
    assert.equal(classifySituation(tx({ id: 'a', date: '2026-02-15', amount: 10 }), TODAY), 'proximo');
    assert.equal(classifySituation(tx({ id: 'b', date: '2026-02-22', amount: 10 }), TODAY), 'proximo');
    assert.equal(classifySituation(tx({ id: 'c', date: '2026-02-23', amount: 10 }), TODAY), 'distante');
  });

  it('depois de hoje + 7 dias é distante do vencimento', () => {
    assert.equal(classifySituation(tx({ id: 'a', date: '2026-03-10', amount: 10 }), TODAY), 'distante');
  });
});

describe('discriminação (totais e % por fatia)', () => {
  it('soma por fatia e % sobre o total da lista', () => {
    const txs = [
      tx({ id: 'pago', date: '2026-02-01', amount: 100, status: 'pago' }),
      tx({ id: 'venc', date: '2026-02-10', amount: 50 }),
      tx({ id: 'prox', date: '2026-02-20', amount: 30 }),
      tx({ id: 'dist', date: '2026-03-10', amount: 20 }),
    ];
    const b = situationBreakdown(txs, TODAY);
    assert.equal(b.total, 200);
    assert.equal(b.totalCount, 4);
    assert.deepEqual(
      b.rows.map((r) => [r.key, r.count, r.total, r.pct]),
      [
        ['efetivada', 1, 100, 50],
        ['proximo', 1, 30, 15],
        ['vencida', 1, 50, 25],
        ['distante', 1, 20, 10],
      ],
    );
    // As fatias somam o total.
    assert.equal(b.rows.reduce((s, r) => s + r.total, 0), b.total);
    assert.equal(b.rows.reduce((s, r) => s + r.pct, 0), 100);
  });

  it('lista vazia: tudo zerado, % em 0 (sem divisão por zero)', () => {
    const b = situationBreakdown([], TODAY);
    assert.equal(b.total, 0);
    assert.deepEqual(b.rows.map((r) => r.pct), [0, 0, 0, 0]);
  });
});
