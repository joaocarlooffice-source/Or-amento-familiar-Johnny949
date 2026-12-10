/**
 * Teste isolado do detalhamento dos 4 cartões do Dashboard ("Ver origem").
 *
 * Roda sem framework e sem React: compila só este arquivo + dashboard-detail
 * + calc + format com o tsc e executa com o node.
 *
 *   npx tsc --ignoreConfig src/lib/__tests__/dashboard-detail.test.ts \
 *     --outDir /tmp/dd-test --module nodenext --target es2022 \
 *     --moduleResolution nodenext --esModuleInterop --skipLibCheck --types node
 *   node --test /tmp/dd-test/lib/__tests__/dashboard-detail.test.js
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { AppState, Transaction } from '../../types/index.js';
import { accumulatedBalance, summarizeMonth } from '../calc.js';
import { cardDetail } from '../dashboard-detail.js';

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

/** Estado de exemplo: saldo inicial 1.000, movimento em dez/2025, jan e fev/2026. */
function makeState(): AppState {
  return {
    version: 1,
    categories: [
      { id: 'cat-rec', name: 'Salário', kind: 'receita', color: '#10b981', icon: 'Wallet' },
      { id: 'cat-desp', name: 'Mercado', kind: 'eventual', color: '#f43f5e', icon: 'ShoppingCart' },
    ],
    transactions: [
      // Dez/2025 (anos anteriores): +700 −100 = +600
      tx({ id: 'r-dez', date: '2025-12-10', amount: 700, type: 'receita', categoryId: 'cat-rec' }),
      tx({ id: 'd-dez', date: '2025-12-15', amount: 100 }),
      // Jan/2026: +5.000 −2.000 = +3.000
      tx({ id: 'r-jan', date: '2026-01-05', amount: 5000, type: 'receita', categoryId: 'cat-rec' }),
      tx({ id: 'd-jan', date: '2026-01-12', amount: 2000 }),
      // Fev/2026: +3.000 −3.500 = −500; ignorado (999) e transferência (500) fora dos totais
      tx({ id: 'r-fev', date: '2026-02-03', amount: 3000, type: 'receita', categoryId: 'cat-rec' }),
      tx({ id: 'd-fev', date: '2026-02-10', amount: 3500 }),
      tx({ id: 'd-fev-ign', date: '2026-02-11', amount: 999, ignored: true }),
      tx({
        id: 't-fev',
        date: '2026-02-12',
        amount: 500,
        type: 'transferencia',
        transferFrom: 'dinheiro',
        transferTo: 'conta-corrente',
      }),
    ],
    cards: [],
    goals: [],
    planned: [],
    householdName: 'Teste',
    memberNames: { eu: 'Eu', conjuge: 'Cônjuge' },
    openingBalance: 1000,
    createdAt: '2026-01-01T00:00:00.000Z',
  };
}

const sum = (txs: Transaction[]) => txs.reduce((s, t) => s + t.amount, 0);

describe('detalhamento dos cartões do Dashboard', () => {
  const state = makeState();
  const summary = summarizeMonth(state, 2026, 2);

  it('Receitas: a lista soma o valor do cartão', () => {
    const d = cardDetail(state, 2026, 2, 'receitas');
    assert.equal(d.total, 3000);
    assert.equal(d.total, summary.receitas);
    assert.equal(sum(d.receitas), d.total);
    assert.deepEqual(d.receitas.map((t) => t.id), ['r-fev']);
    // A lista de despesas vem junto no objeto, mas o total de Receitas
    // só soma as receitas — o modal de Receitas não a exibe.
    assert.equal(sum(d.receitas), d.total);
  });

  it('Despesas: a lista soma o valor do cartão (ignorado e transferência fora)', () => {
    const d = cardDetail(state, 2026, 2, 'despesas');
    assert.equal(d.total, 3500);
    assert.equal(d.total, summary.despesas);
    assert.equal(sum(d.despesas), d.total);
    assert.deepEqual(d.despesas.map((t) => t.id), ['d-fev']);
  });

  it('Saldo do mês: receitas − despesas, com as duas listas', () => {
    const d = cardDetail(state, 2026, 2, 'saldo-mes');
    assert.equal(d.total, -500);
    assert.equal(d.total, summary.saldoMes);
    assert.equal(sum(d.receitas) - sum(d.despesas), d.total);
    assert.equal(d.receitas.length, 1);
    assert.equal(d.despesas.length, 1);
  });

  it('Saldo atual: composição — inicial + receitas acum. − despesas acum.', () => {
    const d = cardDetail(state, 2026, 2, 'saldo-atual');
    assert.equal(d.totalReceitasAcum, 8700);
    assert.equal(d.totalDespesasAcum, 5600);
    assert.equal(d.openingBalance + d.totalReceitasAcum - d.totalDespesasAcum, d.total);
  });

  it('Saldo atual: saldo inicial + resumo por mês, sem inventar valores', () => {
    const d = cardDetail(state, 2026, 2, 'saldo-atual');
    assert.equal(d.total, 4100);
    assert.equal(d.total, accumulatedBalance(state, 2026, 2));
    assert.equal(d.openingBalance, 1000);
    // A conta fecha: saldo inicial + soma dos saldos mensais = saldo atual.
    const somaMeses = d.months.reduce((s, m) => s + m.saldoMes, 0);
    assert.equal(d.openingBalance + somaMeses, d.total);
    // Linhas: anos anteriores (+600), jan/2026 (+3.000) e fev/2026 (−500).
    assert.deepEqual(
      d.months.map((m) => [m.label, m.receitas, m.despesas, m.saldoMes, m.acumulado]),
      [
        ['Até dez/2025', 700, 100, 600, 1600],
        ['Jan/2026', 5000, 2000, 3000, 4600],
        ['Fev/2026', 3000, 3500, -500, 4100],
      ],
    );
  });

  it('Despesas: linhas explicadas — realizado + pendentes = total; maior despesa', () => {
    // Fev/2026: despesa paga 3.500; nada pendente no mês.
    const d = cardDetail(state, 2026, 2, 'despesas');
    assert.equal(d.realizadoDespesas, 3500);
    assert.equal(d.pendentesDespesas, 0);
    assert.equal(d.realizadoDespesas + d.pendentesDespesas, d.total);
    assert.equal(d.maiorDespesa?.id, 'd-fev');
  });

  it('Receitas com pendente: realizado + pendentes = total; maior receita', () => {
    const withPending: AppState = {
      ...state,
      transactions: [
        ...state.transactions,
        tx({ id: 'r-fev-pend', date: '2026-02-20', amount: 800, type: 'receita', categoryId: 'cat-rec', status: 'pendente' }),
        tx({ id: 'r-fev-atras', date: '2026-02-01', amount: 200, type: 'receita', categoryId: 'cat-rec', status: 'atrasado' }),
      ],
    };
    const d = cardDetail(withPending, 2026, 2, 'receitas');
    assert.equal(d.total, 4000);
    assert.equal(d.realizadoReceitas, 3000);
    assert.equal(d.pendentesReceitas, 1000);
    assert.equal(d.realizadoReceitas + d.pendentesReceitas, d.total);
    assert.equal(d.maiorReceita?.id, 'r-fev');
    // O saldo do mês também soma realizado + pendentes dos dois lados.
    const dm = cardDetail(withPending, 2026, 2, 'saldo-mes');
    assert.equal(dm.total, 500);
    assert.equal(dm.realizadoReceitas - dm.realizadoDespesas, -500);
    assert.equal(dm.pendentesReceitas - dm.pendentesDespesas, 1000);
  });

  it('opts includeIgnored soma os ignorados; includeOpeningBalance=false tira o saldo inicial', () => {
    const d = cardDetail(state, 2026, 2, 'despesas', { includeIgnored: true });
    assert.equal(d.total, 4499); // 3.500 + 999 ignorado
    assert.equal(d.despesas.length, 2);
    const s = cardDetail(state, 2026, 2, 'saldo-atual', { includeOpeningBalance: false });
    assert.equal(s.total, 3100); // 4.100 − 1.000 de saldo inicial
    assert.equal(s.openingBalance, 0);
    assert.equal(s.openingBalance + s.months.reduce((sum, m) => sum + m.saldoMes, 0), s.total);
  });
});
