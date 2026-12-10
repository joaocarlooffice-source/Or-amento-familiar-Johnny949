/**
 * Teste isolado da busca e da ordenação da lista mensal (Despesas/Receitas).
 *
 * Roda sem framework e sem React: compila só este arquivo + tx-list
 * com o tsc e executa com o node.
 *
 *   npx tsc --ignoreConfig src/lib/__tests__/tx-month-sort.test.ts \
 *     --outDir /tmp/tms-test --module nodenext --target es2022 \
 *     --moduleResolution nodenext --esModuleInterop --skipLibCheck --types node
 *   node --test /tmp/tms-test/lib/__tests__/tx-month-sort.test.js
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { Transaction } from '../../types/index.js';
import {
  loadTxMonthSort,
  matchTxSearch,
  saveTxMonthSort,
  sortMonthList,
} from '../tx-list.js';

// localStorage mínimo para o Node (o lib protege com try/catch, mas o
// round-trip precisa de um armazenamento de verdade).
const store = new Map<string, string>();
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => {
    store.set(k, v);
  },
  removeItem: (k: string) => {
    store.delete(k);
  },
  clear: () => store.clear(),
  key: (i: number) => [...store.keys()][i] ?? null,
  get length() {
    return store.size;
  },
} as Storage;

function tx(partial: Partial<Transaction> & { id: string }): Transaction {
  return {
    description: 'Lançamento',
    amount: 100,
    type: 'despesa',
    categoryId: 'cat-1',
    owner: 'eu',
    date: '2027-01-10',
    status: 'pendente',
    createdAt: '2027-01-10T10:00:00',
    updatedAt: '2027-01-10T10:00:00',
    ...partial,
  };
}

describe('matchTxSearch', () => {
  const t = tx({ id: '1', description: 'Faculdade João', tags: ['estudo'] });

  it('casa com a descrição (sem diferenciar maiúsculas)', () => {
    assert.equal(matchTxSearch(t, 'faculdade', 'Educação'), true);
    assert.equal(matchTxSearch(t, 'FACULDADE', 'Educação'), true);
  });

  it('casa com o nome da categoria', () => {
    assert.equal(matchTxSearch(t, 'educação', 'Educação'), true);
    assert.equal(matchTxSearch(t, 'educa', 'Educação'), true);
  });

  it('casa com as tags', () => {
    assert.equal(matchTxSearch(t, 'estudo', 'Educação'), true);
  });

  it('não casa quando nada combina', () => {
    assert.equal(matchTxSearch(t, 'mercado', 'Educação'), false);
  });

  it('busca vazia casa com tudo', () => {
    assert.equal(matchTxSearch(t, '   ', 'Educação'), true);
  });
});

describe('sortMonthList', () => {
  const list = [
    tx({ id: 'a', description: 'Banana', amount: 50, date: '2027-01-05' }),
    tx({ id: 'b', description: 'Abacate', amount: 200, date: '2027-01-20' }),
    tx({ id: 'c', description: 'Cenoura', amount: 10, date: '2027-01-12' }),
  ];

  it('padrão (data): mais recente primeiro', () => {
    assert.deepEqual(
      sortMonthList(list, 'data', [], []).map((t) => t.id),
      ['b', 'c', 'a'],
    );
  });

  it('valor: menor para maior', () => {
    assert.deepEqual(
      sortMonthList(list, 'valor-asc', [], []).map((t) => t.id),
      ['c', 'a', 'b'],
    );
  });

  it('valor: maior para menor', () => {
    assert.deepEqual(
      sortMonthList(list, 'valor-desc', [], []).map((t) => t.id),
      ['b', 'a', 'c'],
    );
  });

  it('nome: A–Z', () => {
    assert.deepEqual(
      sortMonthList(list, 'nome-az', [], []).map((t) => t.id),
      ['b', 'a', 'c'],
    );
  });

  it('nome: Z–A', () => {
    assert.deepEqual(
      sortMonthList(list, 'nome-za', [], []).map((t) => t.id),
      ['c', 'a', 'b'],
    );
  });

  it('não altera a lista original', () => {
    const copy = [...list];
    sortMonthList(list, 'valor-asc', [], []);
    assert.deepEqual(
      list.map((t) => t.id),
      copy.map((t) => t.id),
    );
  });
});

describe('loadTxMonthSort / saveTxMonthSort', () => {
  it('padrão é "data" quando nada foi guardado', () => {
    store.clear();
    assert.equal(loadTxMonthSort('despesa'), 'data');
  });

  it('round-trip por tipo, sem vazar entre despesa e receita', () => {
    store.clear();
    saveTxMonthSort('despesa', 'valor-desc');
    saveTxMonthSort('receita', 'nome-az');
    assert.equal(loadTxMonthSort('despesa'), 'valor-desc');
    assert.equal(loadTxMonthSort('receita'), 'nome-az');
  });

  it('valor guardado inválido volta ao padrão', () => {
    store.clear();
    store.set('orcamento-familiar:tx-month-sort:despesa', 'qualquer-coisa');
    assert.equal(loadTxMonthSort('despesa'), 'data');
  });
});
