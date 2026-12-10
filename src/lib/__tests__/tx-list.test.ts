/**
 * Teste isolado dos filtros, ordenações, banner e resumo de transações
 * (frente "Transações, Calendário e Metas").
 *
 * Roda sem framework e sem React: compila só este arquivo + tx-list +
 * format + types com o tsc e executa com o node.
 *
 *   npx tsc --ignoreConfig src/lib/__tests__/tx-list.test.ts \
 *     --outDir /tmp/tx-list-test --module nodenext --target es2022 \
 *     --moduleResolution nodenext --esModuleInterop --skipLibCheck --types node
 *   node --test /tmp/tx-list-test/lib/__tests__/tx-list.test.js
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { AppState, Category, Goal, Transaction } from '../../types/index.js';
import {
  applyTxListFilters,
  classifySituation,
  countActiveTxFilters,
  EMPTY_TX_LIST_FILTERS,
  isGoalDone,
  monthTransactionsByRef,
  overdueFromPreviousMonths,
  quickPeriodRange,
  recurrenceKind,
  referenceDateOf,
  sortTransactions,
  summarizeTxList,
  txListToCSV,
  type TxListFilters,
  type TxSortKey,
} from '../tx-list.js';

// Hoje fixo nos testes: quarta-feira, 10/12/2026.
const TODAY = '2026-12-10';

function tx(partial: Partial<Transaction> & { id: string; date: string; amount: number }): Transaction {
  return {
    description: partial.id,
    type: 'despesa',
    categoryId: 'cat-desp',
    owner: 'eu',
    status: 'pendente',
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...partial,
  };
}

const CATS: Category[] = [
  { id: 'cat-rec', name: 'Salário', kind: 'receita', color: '#10b981', icon: 'Wallet' },
  { id: 'cat-desp', name: 'Mercado', kind: 'eventual', color: '#f43f5e', icon: 'ShoppingCart' },
  { id: 'cat-cartao', name: 'Cartão', kind: 'cartao', color: '#6366f1', icon: 'CreditCard' },
];

const CARDS: { id: string; name: string; holder: 'eu'; limit: number; closingDay: number; dueDay: number; color: string }[] = [
  { id: 'card-1', name: 'Nubank', holder: 'eu', limit: 1000, closingDay: 5, dueDay: 12, color: '#8a05be' },
];

function ids(txs: Transaction[]): string[] {
  return txs.map((t) => t.id);
}

describe('classifySituation — definições de vencimento', () => {
  it('pago nunca é vencido, mesmo com data antiga', () => {
    assert.equal(classifySituation(tx({ id: 'a', date: '2026-11-01', amount: 1, status: 'pago' }), TODAY), 'efetivadas');
  });
  it('data < hoje e não pago = vencidas', () => {
    assert.equal(classifySituation(tx({ id: 'a', date: '2026-12-09', amount: 1 }), TODAY), 'vencidas');
    assert.equal(classifySituation(tx({ id: 'b', date: '2026-12-09', amount: 1, status: 'atrasado' }), TODAY), 'vencidas');
  });
  it('hoje e até 7 dias = próximo do vencimento', () => {
    assert.equal(classifySituation(tx({ id: 'a', date: '2026-12-10', amount: 1 }), TODAY), 'proximo-vencimento');
    assert.equal(classifySituation(tx({ id: 'b', date: '2026-12-17', amount: 1 }), TODAY), 'proximo-vencimento');
  });
  it('depois de 7 dias = distante do vencimento', () => {
    assert.equal(classifySituation(tx({ id: 'a', date: '2026-12-18', amount: 1 }), TODAY), 'distante-vencimento');
  });
});

describe('recurrenceKind', () => {
  it('sem recurring = à vista', () => {
    assert.equal(recurrenceKind(tx({ id: 'a', date: TODAY, amount: 1 })), 'a-vista');
  });
  it('installmentsTotal > 1 = parcelada', () => {
    assert.equal(
      recurrenceKind(tx({ id: 'a', date: TODAY, amount: 1, recurring: { frequency: 'mensal', installmentsTotal: 12, installmentNumber: 3, groupId: 'g1' } })),
      'parcelada',
    );
  });
  it('recurring sem installmentsTotal = recorrente', () => {
    assert.equal(
      recurrenceKind(tx({ id: 'a', date: TODAY, amount: 1, recurring: { frequency: 'mensal', installmentNumber: 2, groupId: 'g2' } })),
      'recorrente',
    );
  });
});

describe('quickPeriodRange', () => {
  it('hoje e ontem', () => {
    assert.deepEqual(quickPeriodRange('hoje', '', TODAY), { start: '2026-12-10', end: '2026-12-10' });
    assert.deepEqual(quickPeriodRange('ontem', '', TODAY), { start: '2026-12-09', end: '2026-12-09' });
  });
  it('esta semana é segunda a domingo (10/12/2026 é quinta)', () => {
    assert.deepEqual(quickPeriodRange('esta-semana', '', TODAY), { start: '2026-12-07', end: '2026-12-13' });
  });
  it('este mês cobre o mês inteiro', () => {
    assert.deepEqual(quickPeriodRange('este-mes', '', TODAY), { start: '2026-12-01', end: '2026-12-31' });
  });
  it('dia usa a data escolhida; sem data não filtra', () => {
    assert.deepEqual(quickPeriodRange('dia', '2026-12-05', TODAY), { start: '2026-12-05', end: '2026-12-05' });
    assert.equal(quickPeriodRange('dia', '', TODAY), null);
  });
});

describe('applyTxListFilters', () => {
  const all = [
    tx({ id: 'vencida', date: '2026-12-01', amount: 100 }), // terça
    tx({ id: 'hoje-paga', date: '2026-12-10', amount: 200, status: 'pago' }), // quinta
    tx({ id: 'proxima', date: '2026-12-12', amount: 300 }), // sábado
    tx({ id: 'distante', date: '2026-12-25', amount: 400 }), // sexta
    tx({ id: 'parcela', date: '2026-12-15', amount: 500, recurring: { frequency: 'mensal', installmentsTotal: 10, installmentNumber: 2, groupId: 'g' } }),
    tx({ id: 'recorrente', date: '2026-12-20', amount: 600, recurring: { frequency: 'mensal', installmentNumber: 1, groupId: 'h' } }), // domingo
  ];
  const f = (over: Partial<TxListFilters>): TxListFilters => ({ ...EMPTY_TX_LIST_FILTERS, ...over });

  it('situação: vencidas, efetivadas, próximo e distante', () => {
    assert.deepEqual(ids(applyTxListFilters(all, f({ situation: 'vencidas' }), TODAY)), ['vencida']);
    assert.deepEqual(ids(applyTxListFilters(all, f({ situation: 'efetivadas' }), TODAY)), ['hoje-paga']);
    assert.deepEqual(ids(applyTxListFilters(all, f({ situation: 'proximo-vencimento' }), TODAY)), ['proxima', 'parcela']);
    assert.deepEqual(ids(applyTxListFilters(all, f({ situation: 'distante-vencimento' }), TODAY)), ['distante', 'recorrente']);
    assert.deepEqual(ids(applyTxListFilters(all, f({ situation: 'nao-efetivadas' }), TODAY)), [
      'vencida', 'proxima', 'distante', 'parcela', 'recorrente',
    ]);
  });
  it('dia da semana: sábado (5) e domingo (6)', () => {
    assert.deepEqual(ids(applyTxListFilters(all, f({ weekdays: [5] }), TODAY)), ['proxima']);
    assert.deepEqual(ids(applyTxListFilters(all, f({ weekdays: [6] }), TODAY)), ['recorrente']);
  });
  it('filtro rápido: hoje, esta semana', () => {
    assert.deepEqual(ids(applyTxListFilters(all, f({ quickPeriod: 'hoje' }), TODAY)), ['hoje-paga']);
    assert.deepEqual(ids(applyTxListFilters(all, f({ quickPeriod: 'esta-semana' }), TODAY)), ['hoje-paga', 'proxima']);
  });
  it('recorrência: à vista, parceladas, recorrentes', () => {
    assert.deepEqual(ids(applyTxListFilters(all, f({ recurrence: 'a-vista' }), TODAY)), ['vencida', 'hoje-paga', 'proxima', 'distante']);
    assert.deepEqual(ids(applyTxListFilters(all, f({ recurrence: 'parceladas' }), TODAY)), ['parcela']);
    assert.deepEqual(ids(applyTxListFilters(all, f({ recurrence: 'recorrentes' }), TODAY)), ['recorrente']);
  });
  it('filtros combinam (E): situação + recorrência', () => {
    assert.deepEqual(
      ids(applyTxListFilters(all, f({ situation: 'proximo-vencimento', recurrence: 'parceladas' }), TODAY)),
      ['parcela'],
    );
  });
  it('countActiveTxFilters conta cada grupo ativo uma vez', () => {
    assert.equal(countActiveTxFilters(EMPTY_TX_LIST_FILTERS), 0);
    assert.equal(countActiveTxFilters(f({ situation: 'vencidas', weekdays: [0, 1], recurrence: 'a-vista' })), 3);
  });
});

describe('sortTransactions', () => {
  const all = [
    tx({ id: 'b-bolacha', date: '2026-12-05', amount: 30, description: 'Bolacha', createdAt: '2026-12-03T00:00:00.000Z' }),
    tx({ id: 'a-arroz', date: '2026-12-01', amount: 100, description: 'Arroz', createdAt: '2026-12-01T00:00:00.000Z', status: 'pago' }),
    tx({ id: 'c-carne', date: '2026-12-10', amount: 50, description: 'Carne', createdAt: '2026-12-02T00:00:00.000Z', cardId: 'card-1', categoryId: 'cat-cartao' }),
  ];
  const sort = (key: TxSortKey) => ids(sortTransactions(all, key, CATS, CARDS));

  it('descrição A–Z', () => {
    assert.deepEqual(sort('descricao'), ['a-arroz', 'b-bolacha', 'c-carne']);
  });
  it('vencimento crescente e decrescente', () => {
    assert.deepEqual(sort('vencimento-asc'), ['a-arroz', 'b-bolacha', 'c-carne']);
    assert.deepEqual(sort('vencimento-desc'), ['c-carne', 'b-bolacha', 'a-arroz']);
  });
  it('lançamento (createdAt) crescente e decrescente', () => {
    assert.deepEqual(sort('lancamento-asc'), ['a-arroz', 'c-carne', 'b-bolacha']);
    assert.deepEqual(sort('lancamento-desc'), ['b-bolacha', 'c-carne', 'a-arroz']);
  });
  it('efetivação: pagos primeiro (por data), não pagos no fim nos dois sentidos', () => {
    assert.deepEqual(sort('efetivacao-asc'), ['a-arroz', 'b-bolacha', 'c-carne']);
    assert.deepEqual(sort('efetivacao-desc'), ['a-arroz', 'b-bolacha', 'c-carne']);
  });
  it('valor crescente e decrescente', () => {
    assert.deepEqual(sort('valor-asc'), ['b-bolacha', 'c-carne', 'a-arroz']);
    assert.deepEqual(sort('valor-desc'), ['a-arroz', 'c-carne', 'b-bolacha']);
  });
  it('categoria A–Z (Cartão < Mercado)', () => {
    assert.deepEqual(sort('categoria'), ['c-carne', 'a-arroz', 'b-bolacha']);
  });
  it('conta: cartão (Nubank) antes de Sem conta', () => {
    assert.deepEqual(sort('conta'), ['c-carne', 'a-arroz', 'b-bolacha']);
  });
});

describe('overdueFromPreviousMonths — banner', () => {
  it('só despesas não pagas com data anterior a 01/12', () => {
    const all = [
      tx({ id: 'nov-pendente', date: '2026-11-20', amount: 10 }),
      tx({ id: 'nov-paga', date: '2026-11-20', amount: 10, status: 'pago' }),
      tx({ id: 'dez-pendente', date: '2026-12-02', amount: 10 }),
      tx({ id: 'nov-receita', date: '2026-11-20', amount: 10, type: 'receita', categoryId: 'cat-rec' }),
      tx({ id: 'nov-atrasada', date: '2026-11-05', amount: 10, status: 'atrasado' }),
    ];
    assert.deepEqual(ids(overdueFromPreviousMonths(all, TODAY)), ['nov-pendente', 'nov-atrasada']);
  });
});

describe('summarizeTxList — resumo do dia', () => {
  it('receitas, despesas, cartões, saldo e transferências; ignorados fora', () => {
    const day = [
      tx({ id: 'r', date: TODAY, amount: 1000, type: 'receita', categoryId: 'cat-rec' }),
      tx({ id: 'd', date: TODAY, amount: 200 }),
      tx({ id: 'c', date: TODAY, amount: 300, cardId: 'card-1', categoryId: 'cat-cartao' }),
      tx({ id: 't', date: TODAY, amount: 150, type: 'transferencia', transferFrom: 'dinheiro', transferTo: 'conta-corrente' }),
      tx({ id: 'ign', date: TODAY, amount: 9999, ignored: true }),
    ];
    assert.deepEqual(summarizeTxList(day, CATS), {
      receitas: 1000,
      despesas: 500,
      cartoes: 300,
      saldo: 500,
      transferencias: 150,
    });
  });
});

describe('referenceDateOf / monthTransactionsByRef', () => {
  const state: AppState = {
    version: 1,
    categories: CATS,
    transactions: [
      // Criado em novembro, vence em dezembro, pago.
      tx({ id: 'a', date: '2026-12-05', amount: 10, status: 'pago', createdAt: '2026-11-28T10:00:00.000Z' }),
      // Criado e vence em dezembro, pendente.
      tx({ id: 'b', date: '2026-12-06', amount: 20, createdAt: '2026-12-02T10:00:00.000Z' }),
      // Criado em dezembro, vence em janeiro, pago.
      tx({ id: 'c', date: '2027-01-03', amount: 30, status: 'pago', createdAt: '2026-12-20T10:00:00.000Z' }),
    ],
    cards: [],
    goals: [],
    planned: [],
    householdName: '',
    memberNames: { eu: '', conjuge: '' },
    openingBalance: 0,
    createdAt: '',
  };

  it('lançamento usa createdAt; vencimento usa date; efetivação só pagos', () => {
    const a = state.transactions[0];
    assert.equal(referenceDateOf(a, 'lancamento'), '2026-11-28');
    assert.equal(referenceDateOf(a, 'vencimento'), '2026-12-05');
    assert.equal(referenceDateOf(a, 'efetivacao'), '2026-12-05');
    assert.equal(referenceDateOf(state.transactions[1], 'efetivacao'), null);
  });
  it('mês de dezembro por referência', () => {
    assert.deepEqual(ids(monthTransactionsByRef(state, 2026, 12, 'lancamento')), ['b', 'c']);
    assert.deepEqual(ids(monthTransactionsByRef(state, 2026, 12, 'vencimento')), ['a', 'b']);
    assert.deepEqual(ids(monthTransactionsByRef(state, 2026, 12, 'efetivacao')), ['a']);
  });
});

describe('isGoalDone — abas de Metas', () => {
  it('realizado = current >= target', () => {
    const g = (current: number, target: number): Goal => ({
      id: 'g', name: 'g', target, current, color: '#000', createdAt: '',
    });
    assert.equal(isGoalDone(g(100, 100)), true);
    assert.equal(isGoalDone(g(150, 100)), true);
    assert.equal(isGoalDone(g(99, 100)), false);
  });
});

describe('txListToCSV', () => {
  it('mesmo padrão da exportação do app: ; e decimais com vírgula', () => {
    const csv = txListToCSV(
      [tx({ id: 'a', date: '2026-12-05', amount: 1234.5, description: 'Mercado "X"' })],
      CATS,
      CARDS,
    );
    const lines = csv.trim().split('\n');
    assert.equal(lines[0], 'Data;Descrição;Tipo;Categoria;Titular;Status;Valor (R$);Cartão;Tags');
    assert.ok(lines[1].startsWith('05/12/2026;"Mercado ""X"""'));
    assert.ok(lines[1].includes('1234,50'));
  });
});
