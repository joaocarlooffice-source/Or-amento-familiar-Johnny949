/**
 * Teste isolado do período personalizado ("Período de:") do gráfico do Resumo.
 *
 * Roda sem framework e sem React: compila só este arquivo + resumo-chart
 * com o tsc e executa com o node.
 *
 *   npx tsc --ignoreConfig src/lib/__tests__/resumo-chart-custom-range.test.ts \
 *     --outDir /tmp/rcr-test --module nodenext --target es2022 \
 *     --moduleResolution nodenext --esModuleInterop --skipLibCheck --types node
 *   node --test /tmp/rcr-test/lib/__tests__/resumo-chart-custom-range.test.js
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { AppState, Transaction } from '../../types/index.js';
import {
  buildResumoSeries,
  formatResumoCustomRange,
  formatResumoPeriodRange,
  loadResumoChartCustomRange,
  resumoChartDataBounds,
  saveResumoChartCustomRange,
} from '../resumo-chart.js';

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

function tx(partial: Partial<Transaction> & { id: string; date: string; amount: number }): Transaction {
  return {
    description: partial.id,
    type: 'despesa',
    categoryId: 'cat-desp',
    owner: 'eu',
    status: 'pago',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...partial,
  };
}

/** Estado de exemplo: lançamentos de jun/2026 a fev/2028. */
function makeState(): AppState {
  return {
    version: 1,
    categories: [
      { id: 'cat-rec', name: 'Salário', kind: 'receita', color: '#10b981', icon: 'Wallet' },
      { id: 'cat-desp', name: 'Mercado', kind: 'eventual', color: '#f43f5e', icon: 'ShoppingCart' },
    ],
    transactions: [
      tx({ id: 'd-jun26', date: '2026-06-10', amount: 100 }),
      tx({ id: 'd-dez26', date: '2026-12-05', amount: 200 }),
      tx({ id: 'r-jan27', date: '2027-01-05', amount: 500, type: 'receita', categoryId: 'cat-rec' }),
      tx({ id: 'd-fev27', date: '2027-02-10', amount: 300 }),
      tx({ id: 'd-fev28', date: '2028-02-10', amount: 400, status: 'pendente' }),
    ],
    cards: [],
    goals: [],
    planned: [],
    householdName: 'Família',
    memberNames: { eu: 'João', conjuge: 'Bia' },
    openingBalance: 0,
    createdAt: '2026-01-01T00:00:00.000Z',
  };
}

const key = (y: number, m: number) => y * 12 + (m - 1);
const iso = (y: number, m: number) => `${y}-${String(m).padStart(2, '0')}`;

describe('período personalizado ("Período de:") do gráfico do Resumo', () => {
  it('limites do seletor: do primeiro ao último mês com lançamentos', () => {
    const b = resumoChartDataBounds(makeState());
    assert.equal(b.firstKey, key(2026, 6));
    assert.equal(b.lastKey, key(2028, 2));
  });

  it('janela personalizada é exatamente [De, Até]', () => {
    const series = buildResumoSeries(makeState(), {
      period: 'personalizado',
      customRange: { from: '2026-09', to: '2027-02' },
    });
    assert.deepEqual(series.map((p) => p.key), [
      '2026-09',
      '2026-10',
      '2026-11',
      '2026-12',
      '2027-01',
      '2027-02',
    ]);
    assert.equal(formatResumoPeriodRange(series), 'Período de: set/2026 a fev/2027');
  });

  it('personalizado sem meses futuros termina no mês atual', () => {
    const now = new Date();
    const series = buildResumoSeries(makeState(), {
      period: 'personalizado',
      includeFuture: false,
      customRange: { from: '2026-09', to: '2028-02' },
    });
    assert.equal(series[0].key, '2026-09');
    assert.equal(series[series.length - 1].key, iso(now.getFullYear(), now.getMonth() + 1));
  });

  it('período fixo "6" começa no mês atual e vai 5 meses para frente', () => {
    const now = new Date();
    const cur = key(now.getFullYear(), now.getMonth() + 1);
    const last = Math.min(cur + 5, key(2028, 2));
    const series = buildResumoSeries(makeState(), { period: '6' });
    assert.equal(series[0].key, iso(now.getFullYear(), now.getMonth() + 1));
    assert.equal(series[series.length - 1].key, iso(Math.floor(last / 12), (last % 12) + 1));
  });

  it('período fixo "12" começa no mês atual e vai 11 meses para frente', () => {
    const now = new Date();
    const cur = key(now.getFullYear(), now.getMonth() + 1);
    const last = Math.min(cur + 11, key(2028, 2));
    const series = buildResumoSeries(makeState(), { period: '12' });
    assert.equal(series[0].key, iso(now.getFullYear(), now.getMonth() + 1));
    assert.equal(series[series.length - 1].key, iso(Math.floor(last / 12), (last % 12) + 1));
  });

  it('"Tudo" vai do primeiro ao último mês com lançamentos', () => {
    const series = buildResumoSeries(makeState(), { period: 'tudo' });
    assert.equal(series[0].key, '2026-06');
    assert.equal(series[series.length - 1].key, '2028-02');
  });

  it('período fixo "6" sem meses futuros mostra só o mês atual', () => {
    const now = new Date();
    const series = buildResumoSeries(makeState(), { period: '6', includeFuture: false });
    assert.deepEqual(series.map((p) => p.key), [iso(now.getFullYear(), now.getMonth() + 1)]);
  });

  it('"Tudo" sem meses futuros termina no mês atual', () => {
    const now = new Date();
    const series = buildResumoSeries(makeState(), { period: 'tudo', includeFuture: false });
    assert.equal(series[0].key, '2026-06');
    assert.equal(series[series.length - 1].key, iso(now.getFullYear(), now.getMonth() + 1));
  });

  it('formatResumoCustomRange', () => {
    assert.equal(
      formatResumoCustomRange({ from: '2026-09', to: '2027-02' }),
      'set/2026 a fev/2027',
    );
  });

  it('round-trip do intervalo guardado, e intervalo invertido é rejeitado na leitura', () => {
    saveResumoChartCustomRange({ from: '2026-09', to: '2027-02' });
    assert.deepEqual(loadResumoChartCustomRange(), { from: '2026-09', to: '2027-02' });
    saveResumoChartCustomRange({ from: '2027-02', to: '2026-09' });
    assert.equal(loadResumoChartCustomRange(), null);
  });
});
