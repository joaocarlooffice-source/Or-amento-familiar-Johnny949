// Teste isolado (Node) do movimento mensal por conta (página Contas).
// Não precisa de navegador nem de test runner: compila só os módulos puros
// (src/lib/accounts.ts + deps) para /tmp com tsc e roda asserções.
//
// Uso: node scripts/test-contas.mjs   (a partir da raiz do repo)

import { execSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const outDir = mkdtempSync(join(tmpdir(), 'contas-test-'));
execSync(
  `npx tsc --ignoreConfig src/lib/accounts.ts src/lib/calc.ts src/lib/invoice.ts src/lib/format.ts src/types/index.ts ` +
    `--outDir ${outDir} --module commonjs --target es2020 ` +
    `--moduleResolution bundler --skipLibCheck --declaration false --sourceMap false`,
  { stdio: 'inherit' },
);

const require = createRequire(import.meta.url);
const A = require(join(outDir, 'lib', 'accounts.js'));

let passed = 0;
let failed = 0;
function check(name, cond) {
  if (cond) {
    passed++;
    console.log(`  ok  ${name}`);
  } else {
    failed++;
    console.error(`  FALHOU  ${name}`);
  }
}
function eq(name, actual, expected) {
  check(`${name} (esperado ${JSON.stringify(expected)}, obteve ${JSON.stringify(actual)})`, actual === expected);
}

let n = 0;
function tx(over) {
  n++;
  return {
    id: `tx${n}`,
    description: `Lançamento ${n}`,
    amount: 100,
    type: 'despesa',
    categoryId: 'cat-mercado',
    owner: 'eu',
    date: '2026-12-05',
    status: 'pago',
    createdAt: '2026-12-05T00:00:00.000Z',
    updatedAt: '2026-12-05T00:00:00.000Z',
    ...over,
  };
}

const state = {
  version: 1,
  categories: [
    { id: 'cat-mercado', name: 'Mercado', kind: 'eventual', color: '#10b981', icon: 'ShoppingCart' },
    { id: 'cat-salario', name: 'Salário', kind: 'receita', color: '#6366f1', icon: 'Wallet' },
  ],
  transactions: [
    tx({ type: 'receita', categoryId: 'cat-salario', amount: 5000, date: '2026-12-05', account: 'conta-corrente' }),
    tx({ amount: 800, date: '2026-12-10', account: 'conta-corrente' }),
    tx({ amount: 200, date: '2026-12-20', account: 'conta-corrente' }),
    // novembro: fora do mês de referência
    tx({ amount: 999, date: '2026-11-15', account: 'conta-corrente' }),
    // outra conta: fora
    tx({ amount: 50, date: '2026-12-11', account: 'pix' }),
    // transferência para a conta em dez (entrada) e da conta em dez (saída)
    tx({ type: 'transferencia', amount: 300, date: '2026-12-12', transferFrom: 'dinheiro', transferTo: 'conta-corrente' }),
    tx({ type: 'transferencia', amount: 100, date: '2026-12-13', transferFrom: 'conta-corrente', transferTo: 'pix' }),
    // ignorado: fora de tudo
    tx({ amount: 777, date: '2026-12-14', account: 'conta-corrente', ignored: true }),
  ],
  cards: [],
  goals: [],
  planned: [],
  householdName: 'Família',
  memberNames: { eu: 'João', conjuge: 'Esposa' },
  openingBalance: 1000,
  createdAt: '2026-01-01T00:00:00.000Z',
};

console.log('accountMonthMovement (conta-corrente, dez/2026):');
const m = A.accountMonthMovement(state, 'conta-corrente', 2026, 12);
eq('entradas no mês (5000 + 300 da transferência)', m.income, 5300);
eq('saídas no mês (800 + 200 + 100 da transferência)', m.expense, 1100);
eq('movimento do mês', m.balance, 4200);
eq('nº de lançamentos no mês', m.count, 5);

console.log('accountMonthMovement (outros meses/contas):');
const mNov = A.accountMonthMovement(state, 'conta-corrente', 2026, 11);
eq('novembro: só os 999', mNov.expense, 999);
eq('novembro: 1 lançamento', mNov.count, 1);
const mPix = A.accountMonthMovement(state, 'pix', 2026, 12);
eq('pix: entradas (+100 da transferência)', mPix.income, 100);
eq('pix: saídas (despesa 50)', mPix.expense, 50);
eq('pix: 2 lançamentos', mPix.count, 2);
const mVazio = A.accountMonthMovement(state, 'dinheiro', 2026, 11);
eq('mês sem movimento zera tudo', JSON.stringify(mVazio), JSON.stringify({ income: 0, expense: 0, balance: 0, count: 0 }));

console.log(`\n${passed} passaram, ${failed} falharam.`);
process.exit(failed === 0 ? 0 : 1);
