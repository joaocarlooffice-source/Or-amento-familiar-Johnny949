// Teste isolado (Node) dos helpers puros da página Categorias.
// Não precisa de navegador nem de test runner: compila só os módulos puros
// (src/lib/categorias.ts + types) para /tmp com tsc e roda asserções.
//
// Uso: node scripts/test-categorias.mjs   (a partir da raiz do repo)

import { execSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const outDir = mkdtempSync(join(tmpdir(), 'categorias-test-'));
execSync(
  `npx tsc --ignoreConfig src/lib/categorias.ts src/types/index.ts ` +
    `--outDir ${outDir} --module commonjs --target es2020 ` +
    `--moduleResolution bundler --skipLibCheck --declaration false --sourceMap false`,
  { stdio: 'inherit' },
);

const require = createRequire(import.meta.url);
const C = require(join(outDir, 'lib', 'categorias.js'));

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

const txs = [
  tx({ amount: 100 }),
  tx({ amount: 200 }),
  tx({ amount: 300, categoryId: 'cat-lazer' }),
  tx({ type: 'receita', categoryId: 'cat-salario', amount: 5000 }),
];

console.log('moveCategoryTransactions:');
const moved = C.moveCategoryTransactions(txs, 'cat-mercado', 'cat-lazer');
eq('move 2 lançamentos de Mercado para Lazer', moved.filter((t) => t.categoryId === 'cat-lazer').length, 3);
eq('nenhum lançamento fica em Mercado', moved.filter((t) => t.categoryId === 'cat-mercado').length, 0);
eq('receita de outra categoria não muda', moved.find((t) => t.id === 'tx4').categoryId, 'cat-salario');
eq('lançamentos movidos são objetos novos', moved[0] !== txs[0], true);
eq('lançamentos não movidos mantêm a referência', moved[2] === txs[2], true);
eq('lista original não é mutada', txs[0].categoryId, 'cat-mercado');
const same = C.moveCategoryTransactions(txs, 'cat-mercado', 'cat-mercado');
check('mover para a mesma categoria devolve a mesma lista', same === txs);

console.log('sortCategories:');
const cats = [
  { id: 'c1', name: 'Mercado', kind: 'eventual', color: '#10b981', icon: 'ShoppingCart' },
  { id: 'c2', name: 'Aluguel', kind: 'fixa', color: '#6366f1', icon: 'Home' },
  { id: 'c3', name: 'Lazer', kind: 'eventual', color: '#f472b6', icon: 'Gamepad2' },
];
const totals = new Map([['c1', 500], ['c2', 1200], ['c3', 500]]);
eq(
  'alfabética por nome',
  C.sortCategories(cats, 'alfabetica', totals).map((c) => c.name).join(','),
  'Aluguel,Lazer,Mercado',
);
eq(
  'por valor: maior primeiro, empate pelo nome',
  C.sortCategories(cats, 'valor', totals).map((c) => c.name).join(','),
  'Aluguel,Lazer,Mercado',
);
eq('categoria sem total no mês vale zero', C.sortCategories(cats, 'valor', new Map()).map((c) => c.name).join(','), 'Aluguel,Lazer,Mercado');
check('lista original não é mutada', cats[0].name === 'Mercado');

console.log(`\n${passed} passaram, ${failed} falharam.`);
process.exit(failed === 0 ? 0 : 1);
