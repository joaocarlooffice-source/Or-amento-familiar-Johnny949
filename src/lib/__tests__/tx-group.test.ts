/**
 * Teste isolado das parcelas "seguintes" de um grupo parcelado
 * (src/lib/tx-group.ts): só as de número maior que a atual entram.
 *
 * Roda sem framework e sem React: compila só este arquivo + tx-group
 * com o tsc e executa com o node.
 *
 *   npx tsc --ignoreConfig src/lib/__tests__/tx-group.test.ts \
 *     --outDir /tmp/txg-test --module nodenext --target es2022 \
 *     --moduleResolution nodenext --esModuleInterop --skipLibCheck --types node
 *   node --test /tmp/txg-test/lib/__tests__/tx-group.test.js
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { followingGroupTransactions } from '../tx-group.js';
import type { Transaction } from '../../types/index.js';

function tx(id: string, groupId: string | undefined, num: number | undefined, type: 'receita' | 'despesa' = 'despesa'): Transaction {
  return {
    id,
    description: `Parcela ${num ?? '-'}`,
    amount: 100,
    type,
    categoryId: 'cat',
    owner: 'casal',
    date: '2027-01-10',
    status: 'pendente',
    recurring:
      groupId !== undefined
        ? { frequency: 'mensal', installmentsTotal: 3, installmentNumber: num, groupId }
        : undefined,
    createdAt: '2026-12-10T00:00:00.000Z',
    updatedAt: '2026-12-10T00:00:00.000Z',
  };
}

const GROUP_A = 'group-a';
const GROUP_B = 'group-b';

describe('followingGroupTransactions', () => {
  it('da 1ª parcela retorna a 2ª e a 3ª; da 2ª só a 3ª; da 3ª nenhuma', () => {
    const all = [tx('a1', GROUP_A, 1), tx('a2', GROUP_A, 2), tx('a3', GROUP_A, 3)];
    assert.deepEqual(
      followingGroupTransactions(all, all[0]).map((t) => t.id),
      ['a2', 'a3'],
    );
    assert.deepEqual(
      followingGroupTransactions(all, all[1]).map((t) => t.id),
      ['a3'],
    );
    assert.deepEqual(followingGroupTransactions(all, all[2]), []);
  });

  it('não mistura grupos diferentes nem lançamentos sem grupo', () => {
    const all = [
      tx('a1', GROUP_A, 1),
      tx('a2', GROUP_A, 2),
      tx('b1', GROUP_B, 1),
      tx('b2', GROUP_B, 2),
      tx('solo', undefined, undefined),
    ];
    assert.deepEqual(
      followingGroupTransactions(all, all[0]).map((t) => t.id),
      ['a2'],
    );
    assert.deepEqual(
      followingGroupTransactions(all, all[2]).map((t) => t.id),
      ['b2'],
    );
    assert.deepEqual(followingGroupTransactions(all, all[4]), []);
  });

  it('lançamento sem número de parcela não puxa ninguém como seguinte', () => {
    const all = [tx('a1', GROUP_A, undefined), tx('a2', GROUP_A, 2)];
    assert.deepEqual(followingGroupTransactions(all, all[0]).map((t) => t.id), ['a2']);
  });

  it('vale também para receita recorrente: da 1ª retorna a 2ª e a 3ª', () => {
    const all = [
      tx('r1', GROUP_A, 1, 'receita'),
      tx('r2', GROUP_A, 2, 'receita'),
      tx('r3', GROUP_A, 3, 'receita'),
    ];
    assert.deepEqual(
      followingGroupTransactions(all, all[0]).map((t) => t.id),
      ['r2', 'r3'],
    );
    assert.deepEqual(
      followingGroupTransactions(all, all[1]).map((t) => t.id),
      ['r3'],
    );
    assert.deepEqual(followingGroupTransactions(all, all[2]), []);
  });
});
