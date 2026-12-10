/**
 * Teste isolado do "VOU DIGITAR" (valor total ou valor da parcela) e da
 * prévia de parcelas do formulário de lançamento.
 *
 * Roda sem framework e sem React: compila só este arquivo + calculator
 * com o tsc e executa com o node.
 *
 *   npx tsc --ignoreConfig src/lib/__tests__/calculator-value-mode.test.ts \
 *     --outDir /tmp/cvm-test --module nodenext --target es2022 \
 *     --moduleResolution nodenext --esModuleInterop --skipLibCheck --types node
 *   node --test /tmp/cvm-test/__tests__/calculator-value-mode.test.js
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildInstallmentPreview,
  loadTxValueMode,
  saveTxValueMode,
} from '../calculator.js';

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

describe('loadTxValueMode / saveTxValueMode', () => {
  it('padrão é "total" quando nada foi guardado', () => {
    store.clear();
    assert.equal(loadTxValueMode(), 'total');
  });

  it('round-trip guarda a última escolha', () => {
    store.clear();
    saveTxValueMode('parcela');
    assert.equal(loadTxValueMode(), 'parcela');
    saveTxValueMode('total');
    assert.equal(loadTxValueMode(), 'total');
  });

  it('valor guardado inválido volta ao padrão', () => {
    store.clear();
    store.set('orcamento-familiar:tx-value-mode', 'qualquer-coisa');
    assert.equal(loadTxValueMode(), 'total');
  });
});

describe('buildInstallmentPreview', () => {
  it('modo total: R$ 2.867,71 em 3x → 3 parcelas de R$ 955,90', () => {
    const items = buildInstallmentPreview({
      total: 2867.71,
      count: 3,
      first: 1,
      startDate: '2027-01-15',
    });
    assert.deepEqual(
      items.map((p) => [p.number, p.total, p.amount, p.date]),
      [
        [1, 3, 955.9, '2027-01-15'],
        [2, 3, 955.9, '2027-02-15'],
        [3, 3, 955.9, '2027-03-15'],
      ],
    );
  });

  it('parcela inicial 2ª de 3: gera só 2/3 e 3/3, com datas a partir da informada', () => {
    const items = buildInstallmentPreview({
      total: 2867.71,
      count: 3,
      first: 2,
      startDate: '2027-01-15',
    });
    assert.deepEqual(
      items.map((p) => [p.number, p.total, p.amount, p.date]),
      [
        [2, 3, 955.9, '2027-01-15'],
        [3, 3, 955.9, '2027-02-15'],
      ],
    );
  });

  it('modo parcela: R$ 2.867,71 por parcela em 3x → total R$ 8.603,13', () => {
    const items = buildInstallmentPreview({
      total: 8603.13,
      count: 3,
      first: 1,
      startDate: '2027-01-15',
    });
    assert.deepEqual(
      items.map((p) => p.amount),
      [2867.71, 2867.71, 2867.71],
    );
  });
});
