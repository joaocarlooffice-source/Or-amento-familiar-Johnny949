/**
 * Teste isolado do detalhe de categoria (modal "Detalhes da categoria").
 *
 * Roda sem framework e sem React: compila só este arquivo + category-detail
 * + calc + format com o tsc e executa com o node.
 *
 *   npx tsc --ignoreConfig src/lib/__tests__/category-detail.test.ts \
 *     --outDir /tmp/cd-test --module nodenext --target es2022 \
 *     --moduleResolution nodenext --esModuleInterop --skipLibCheck --types node
 *   node --test /tmp/cd-test/lib/__tests__/category-detail.test.js
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { AppState, Transaction } from '../../types/index.js';
import { categoryDetail } from '../category-detail.js';

function tx(partial: Partial<Transaction> & { id: string; date: string; amount: number }): Transaction {
  return {
    description: partial.id,
    type: 'despesa',
    categoryId: 'cat-mercado',
    owner: 'eu',
    status: 'pago',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...partial,
  };
}

/**
 * Estado de exemplo. Hoje fixo: 2026-02-15 (fevereiro tem 28 dias em 2026).
 * Categoria Mercado em fev/2026: pago 300 + 200, pendente 150, atrasado 50,
 * ignorado 999 (fora de tudo). Em jan/2026: pago 400. Outra categoria: 777.
 */
function makeState(): AppState {
  return {
    version: 1,
    categories: [
      { id: 'cat-mercado', name: 'Mercado', kind: 'eventual', color: '#f43f5e', icon: 'ShoppingCart' },
      { id: 'cat-salario', name: 'Salário', kind: 'receita', color: '#10b981', icon: 'Wallet' },
    ],
    transactions: [
      tx({ id: 'm-jan', date: '2026-01-10', amount: 400 }),
      tx({ id: 'm-fev-1', date: '2026-02-03', amount: 300 }),
      tx({ id: 'm-fev-2', date: '2026-02-10', amount: 200 }),
      tx({ id: 'm-fev-pend', date: '2026-02-20', amount: 150, status: 'pendente' }),
      tx({ id: 'm-fev-atras', date: '2026-02-05', amount: 50, status: 'atrasado' }),
      tx({ id: 'm-fev-ign', date: '2026-02-12', amount: 999, ignored: true }),
      tx({ id: 'outra', date: '2026-02-08', amount: 777, categoryId: 'cat-salario', type: 'receita' }),
    ],
    cards: [],
    goals: [],
    planned: [],
    householdName: 'Teste',
    memberNames: { eu: 'Eu', conjuge: 'Cônjuge' },
    openingBalance: 0,
    createdAt: '2026-01-01T00:00:00.000Z',
  };
}

const TODAY = new Date(2026, 1, 15); // 15/fev/2026

describe('detalhe de categoria', () => {
  const state = makeState();

  it('realizado soma só os pagos; pendentes ficam separados e fora das médias', () => {
    const d = categoryDetail(state, 'cat-mercado', 2026, 2, TODAY);
    assert.equal(d.realizado, 500);
    assert.equal(d.realizadoCount, 2);
    assert.equal(d.pendentes, 200);
    assert.equal(d.pendentesCount, 2);
    // A lista traz todos os não ignorados do mês, mais recentes primeiro;
    // o ignorado (999) fica fora.
    assert.deepEqual(d.txs.map((t) => t.id), ['m-fev-pend', 'm-fev-2', 'm-fev-atras', 'm-fev-1']);
  });

  it('média diária e projeção usam só o realizado e os dias decorridos/restantes', () => {
    const d = categoryDetail(state, 'cat-mercado', 2026, 2, TODAY);
    assert.equal(d.diasNoMes, 28);
    assert.equal(d.diasDecorridos, 15);
    assert.equal(d.diasRestantes, 13);
    assert.equal(d.mediaDiaria, 500 / 15);
    assert.equal(d.projecao, (500 / 15) * 13);
  });

  it('total do ano soma só os pagos da categoria em 2026', () => {
    const d = categoryDetail(state, 'cat-mercado', 2026, 2, TODAY);
    assert.equal(d.totalAno, 900); // 400 (jan) + 500 (fev pagos)
  });

  it('maior despesa do mês é o maior lançamento, pendente ou pago', () => {
    const d = categoryDetail(state, 'cat-mercado', 2026, 2, TODAY);
    assert.equal(d.maior?.id, 'm-fev-1');
    assert.equal(d.maior?.amount, 300);
  });

  it('mês passado: decorridos = mês inteiro, restantes = 0, projeção = 0', () => {
    const d = categoryDetail(state, 'cat-mercado', 2026, 1, TODAY);
    assert.equal(d.diasNoMes, 31);
    assert.equal(d.diasDecorridos, 31);
    assert.equal(d.diasRestantes, 0);
    assert.equal(d.mediaDiaria, 400 / 31);
    assert.equal(d.projecao, 0);
  });

  it('mês futuro: sem decorridos, média e projeção em 0', () => {
    const d = categoryDetail(state, 'cat-mercado', 2026, 3, TODAY);
    assert.equal(d.diasDecorridos, 0);
    assert.equal(d.diasRestantes, 31);
    assert.equal(d.mediaDiaria, 0);
    assert.equal(d.projecao, 0);
    assert.equal(d.realizado, 0);
    assert.equal(d.maior, null);
  });

  it('categoria sem lançamentos no mês: tudo zerado no mês; ano soma o resto do ano', () => {
    const d = categoryDetail(state, 'cat-salario', 2026, 1, TODAY);
    assert.equal(d.realizado, 0);
    assert.equal(d.pendentes, 0);
    assert.equal(d.maior, null);
    assert.deepEqual(d.txs, []);
    // No ano, a categoria tem a receita de fev (777) — o total anual olha
    // o ano inteiro, não só o mês exibido.
    assert.equal(d.totalAno, 777);
  });
});
