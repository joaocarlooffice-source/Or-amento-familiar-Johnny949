/**
 * Teste isolado do agrupamento de "Por categoria" por NOME (categorias
 * duplicadas somam num só grupo) e do detalhe de categoria com vários ids.
 *
 * Roda sem framework e sem React: compila só este arquivo + category-detail
 * + calc + format com o tsc e executa com o node.
 *
 *   npx tsc --ignoreConfig src/lib/__tests__/category-group.test.ts \
 *     --outDir /tmp/cg-test --module nodenext --target es2022 \
 *     --moduleResolution nodenext --esModuleInterop --skipLibCheck --types node
 *   node --test /tmp/cg-test/lib/__tests__/category-group.test.js
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { AppState, Category, Transaction } from '../../types/index.js';
import { categoryDetail, groupTxByCategoryName } from '../category-detail.js';

function tx(partial: Partial<Transaction> & { id: string }): Transaction {
  return {
    description: partial.id,
    amount: 100,
    type: 'despesa',
    categoryId: 'cat-edu-1',
    owner: 'eu',
    date: '2027-01-10',
    status: 'pendente',
    createdAt: '2027-01-10T10:00:00',
    updatedAt: '2027-01-10T10:00:00',
    ...partial,
  };
}

const CATEGORIES: Category[] = [
  { id: 'cat-edu-1', name: 'Educação', kind: 'eventual', color: '#111111', icon: 'Book' },
  { id: 'cat-edu-2', name: 'Educação', kind: 'eventual', color: '#222222', icon: 'GraduationCap' },
  { id: 'cat-edu-3', name: 'Educação', kind: 'eventual', color: '#333333', icon: 'Book' },
  { id: 'cat-mercado', name: 'Mercado', kind: 'eventual', color: '#444444', icon: 'ShoppingCart' },
];

describe('groupTxByCategoryName', () => {
  it('soma categorias com o mesmo nome num só grupo', () => {
    const txs = [
      tx({ id: 'a', categoryId: 'cat-edu-1', amount: 102.66 }),
      tx({ id: 'b', categoryId: 'cat-edu-2', amount: 1343 }),
      tx({ id: 'c', categoryId: 'cat-edu-3', amount: 3926.71 }),
      tx({ id: 'd', categoryId: 'cat-mercado', amount: 500 }),
    ];
    const groups = groupTxByCategoryName(txs, CATEGORIES);
    assert.equal(groups.length, 2);
    assert.equal(groups[0]?.name, 'Educação');
    assert.equal(groups[0]?.total, 5372.37);
    assert.deepEqual(groups[0]?.categoryIds, ['cat-edu-1', 'cat-edu-2', 'cat-edu-3']);
    assert.equal(groups[1]?.name, 'Mercado');
    assert.equal(groups[1]?.total, 500);
  });

  it('ordena por total decrescente e usa cor/ícone da maior categoria do grupo', () => {
    const txs = [
      tx({ id: 'a', categoryId: 'cat-edu-1', amount: 100 }),
      tx({ id: 'b', categoryId: 'cat-edu-2', amount: 5000 }),
      tx({ id: 'c', categoryId: 'cat-mercado', amount: 200 }),
    ];
    const groups = groupTxByCategoryName(txs, CATEGORIES);
    assert.equal(groups[0]?.name, 'Educação');
    // A maior do grupo é cat-edu-2 (cor #222222, ícone GraduationCap).
    assert.equal(groups[0]?.color, '#222222');
    assert.equal(groups[0]?.icon, 'GraduationCap');
  });

  it('lançamento sem categoria conhecida cai em "Sem categoria"', () => {
    const txs = [tx({ id: 'a', categoryId: 'inexistente', amount: 50 })];
    const groups = groupTxByCategoryName(txs, CATEGORIES);
    assert.equal(groups.length, 1);
    assert.equal(groups[0]?.name, 'Sem categoria');
    assert.equal(groups[0]?.total, 50);
  });

  it('lista vazia não gera grupos', () => {
    assert.deepEqual(groupTxByCategoryName([], CATEGORIES), []);
  });
});

describe('categoryDetail com vários ids', () => {
  const TODAY = new Date(2027, 0, 15); // 15/jan/2027
  const state: AppState = {
    version: 1,
    categories: CATEGORIES,
    transactions: [
      tx({ id: 'e1', categoryId: 'cat-edu-1', amount: 100, status: 'pago', date: '2027-01-05' }),
      tx({ id: 'e2', categoryId: 'cat-edu-2', amount: 200, status: 'pendente', date: '2027-01-08' }),
      tx({ id: 'e3', categoryId: 'cat-edu-3', amount: 300, status: 'pago', date: '2027-01-12' }),
      tx({ id: 'm1', categoryId: 'cat-mercado', amount: 999, status: 'pago', date: '2027-01-09' }),
      tx({ id: 'ign', categoryId: 'cat-edu-1', amount: 777, status: 'pago', date: '2027-01-09', ignored: true }),
    ],
    cards: [],
    goals: [],
    planned: [],
    householdName: 'Teste',
    memberNames: { eu: 'Eu', conjuge: 'Cônjuge' },
    openingBalance: 0,
    createdAt: '2027-01-01T00:00:00.000Z',
  };

  it('soma todas as categorias do grupo no mês (realizado, pendentes e lista)', () => {
    const d = categoryDetail(state, ['cat-edu-1', 'cat-edu-2', 'cat-edu-3'], 2027, 1, TODAY);
    assert.equal(d.categoryName, 'Educação');
    assert.equal(d.realizado, 400); // 100 + 300 pagos
    assert.equal(d.pendentes, 200);
    assert.deepEqual(d.txs.map((t) => t.id), ['e3', 'e2', 'e1']); // mais recentes primeiro
    assert.equal(d.maior?.id, 'e3');
  });

  it('um só id continua funcionando igual (compatibilidade)', () => {
    const d = categoryDetail(state, 'cat-edu-2', 2027, 1, TODAY);
    assert.equal(d.realizado, 0);
    assert.equal(d.pendentes, 200);
    assert.deepEqual(d.txs.map((t) => t.id), ['e2']);
  });
});
