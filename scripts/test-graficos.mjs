// Teste isolado (Node) dos cálculos da página Gráficos.
// Não precisa de navegador nem de test runner: compila só os módulos puros
// (src/lib/graficos.ts + deps) para /tmp com tsc e roda asserções em cima.
//
// Uso: node scripts/test-graficos.mjs   (a partir da raiz do repo)

import { execSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const outDir = mkdtempSync(join(tmpdir(), 'graficos-test-'));
execSync(
  `npx tsc --ignoreConfig src/lib/graficos.ts src/lib/calc.ts src/lib/format.ts src/types/index.ts ` +
    `--outDir ${outDir} --module commonjs --target es2020 ` +
    `--moduleResolution bundler --skipLibCheck --declaration false --sourceMap false`,
  { stdio: 'inherit' },
);

const require = createRequire(import.meta.url);
const G = require(join(outDir, 'lib', 'graficos.js'));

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

// ── Estado fictício ───────────────────────────────────────────────────────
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
    { id: 'cat-mercado', name: 'Mercado', kind: 'eventual', color: '#10b981', icon: 'ShoppingCart', budgetMonthly: 1000 },
    { id: 'cat-salario', name: 'Salário', kind: 'receita', color: '#6366f1', icon: 'Wallet' },
    { id: 'cat-lazer', name: 'Lazer', kind: 'eventual', color: '#f472b6', icon: 'Gamepad2' },
  ],
  transactions: [
    tx({ type: 'receita', categoryId: 'cat-salario', amount: 5000, date: '2026-10-05' }), // out
    tx({ type: 'receita', categoryId: 'cat-salario', amount: 5000, date: '2026-11-05' }), // nov
    tx({ type: 'receita', categoryId: 'cat-salario', amount: 5000, date: '2026-12-05' }), // dez
    tx({ amount: 800, date: '2026-10-10', owner: 'eu' }),
    tx({ amount: 1200, date: '2026-11-10', owner: 'eu' }),
    tx({ amount: 1000, date: '2026-12-10', owner: 'eu', subcategory: 'Feira', tags: ['feira'] }),
    tx({ amount: 400, date: '2026-12-11', owner: 'conjuge', categoryId: 'cat-lazer' }),
    tx({ amount: 700, date: '2026-12-12', owner: 'eu', status: 'pendente' }), // não efetivada
    tx({ amount: 300, date: '2026-12-13', owner: 'eu', status: 'atrasado' }), // não efetivada
    tx({ amount: 9999, date: '2026-12-14', owner: 'eu', ignored: true }), // ignorado: fora
    tx({ type: 'transferencia', amount: 2000, date: '2026-12-15', owner: 'eu' }), // fora
    tx({ amount: 250, date: '2026-12-16', owner: 'eu', cardId: 'card-nubank', account: undefined }),
    tx({ amount: 150, date: '2026-12-17', owner: 'eu', account: 'pix' }),
    tx({ amount: 600, date: '2026-09-20', owner: 'eu' }), // antes do período (entra no acumulado)
  ],
  cards: [{ id: 'card-nubank', name: 'Nubank', holder: 'eu', limit: 5000, closingDay: 12, dueDay: 19, color: '#7c3aed' }],
  goals: [{ id: 'goal-1', name: 'Reserva', target: 10000, current: 4800, color: '#10b981', createdAt: '2026-01-01T00:00:00.000Z' }],
  planned: [],
  householdName: 'Família',
  memberNames: { eu: 'João', conjuge: 'Esposa' },
  openingBalance: 1000,
  createdAt: '2026-01-01T00:00:00.000Z',
};

const ALL = { owner: 'todos', categoryId: 'todas', status: 'todas', txType: 'todos', account: 'todas', tag: 'todas' };
const REF = new Date(2026, 11, 10); // 10/dez/2026

console.log('periodMonths:');
const m3 = G.periodMonths(3, REF);
eq('3 meses retorna 3 pontos', m3.length, 3);
eq('termina no mês atual (dez/2026)', `${m3[2].year}-${m3[2].month}`, '2026-12');
eq('ordem cronológica', m3.map((m) => m.label).join(','), 'Out,Nov,Dez');
const m12jan = G.periodMonths(12, new Date(2027, 0, 15));
eq('12 meses cruza o ano', `${m12jan[0].year}-${m12jan[0].month}..${m12jan[11].year}-${m12jan[11].month}`, '2026-2..2027-1');

console.log('dayBuckets:');
const d30 = G.dayBuckets(30, REF);
eq('30 dias retorna 30 pontos', d30.length, 30);
eq('termina hoje', d30[29].key, '2026-12-10');
eq('começa 29 dias antes', d30[0].key, '2026-11-11');

console.log('monthlySeries (3 meses, sem filtro):');
const s3 = G.monthlySeries(state, m3, ALL);
eq('dez receitas', s3[2].receitas, 5000);
eq('dez despesas (1000+400+700+300+250+150, sem ignorado/transferência)', s3[2].despesas, 2800);
eq('dez saldo', s3[2].saldo, 2200);
eq('out saldo', s3[0].saldo, 4200);
eq('acumulado dez', s3[2].acumulado, 1000 + (5000 - 800) + (5000 - 1200) + (5000 - 2800) - 600);
eq('acumulado out inclui set/2026 (600 antes do período)', s3[0].acumulado, 1000 + (5000 - 800) - 600);

console.log('dailySeries (últimos 30 dias):');
const sd = G.dailySeries(state, d30, ALL);
eq('dia 05/dez receitas', sd.find((p) => p.key === '2026-12-05').receitas, 5000);
eq('dia 10/dez despesas', sd.find((p) => p.key === '2026-12-10').despesas, 1000);
eq('dia sem lançamento tem zero', sd.find((p) => p.key === '2026-11-20').despesas, 0);
eq('acumulado no último dia (1000 + 15000 − 3600 até 10/dez)', sd[29].acumulado, 12400);

console.log('filtro por titular muda os totais:');
const sEu = G.monthlySeries(state, m3, { ...ALL, owner: 'eu' });
const sConjuge = G.monthlySeries(state, m3, { ...ALL, owner: 'conjuge' });
eq('dez despesas só Eu (sem os 400 do cônjuge)', sEu[2].despesas, 2400);
eq('dez despesas só Cônjuge', sConjuge[2].despesas, 400);
eq('dez receitas Eu', sEu[2].receitas, 5000);
eq('dez receitas Cônjuge (nenhuma)', sConjuge[2].receitas, 0);

console.log('filtro de situação (efetivadas = só pago):');
const sEf = G.monthlySeries(state, m3, { ...ALL, status: 'efetivadas' });
eq('dez despesas efetivadas (sem pendente 700 e atrasado 300)', sEf[2].despesas, 1800);
const sPend = G.monthlySeries(state, m3, { ...ALL, status: 'pendente' });
eq('dez despesas só pendentes', sPend[2].despesas, 700);
const sAtr = G.monthlySeries(state, m3, { ...ALL, status: 'atrasado' });
eq('dez despesas só atrasadas', sAtr[2].despesas, 300);

console.log('filtro por categoria:');
const sCat = G.monthlySeries(state, m3, { ...ALL, categoryId: 'cat-lazer' });
eq('dez despesas só Lazer', sCat[2].despesas, 400);
eq('dez receitas só Lazer (nenhuma)', sCat[2].receitas, 0);

console.log('filtro por tipo de lançamento:');
const sRec = G.monthlySeries(state, m3, { ...ALL, txType: 'receita' });
eq('só receitas: dez despesas zeradas', sRec[2].despesas, 0);
eq('só receitas: dez receitas intactas', sRec[2].receitas, 5000);
const sDes = G.monthlySeries(state, m3, { ...ALL, txType: 'despesa' });
eq('só despesas: dez receitas zeradas', sDes[2].receitas, 0);

console.log('filtro por conta/cartão:');
const sCard = G.monthlySeries(state, m3, { ...ALL, account: 'cartao:card-nubank' });
eq('só Nubank: dez despesas', sCard[2].despesas, 250);
const sPix = G.monthlySeries(state, m3, { ...ALL, account: 'pix' });
eq('só Pix: dez despesas', sPix[2].despesas, 150);

console.log('filtro por tag:');
const sTag = G.monthlySeries(state, m3, { ...ALL, tag: 'feira' });
eq('só tag feira: dez despesas', sTag[2].despesas, 1000);
eq('só tag feira: dez receitas zeradas', sTag[2].receitas, 0);

console.log('byCategorySeries:');
const range3 = G.bucketRange(m3);
const cats = G.byCategorySeries(state, range3, ALL);
eq('categorias com despesa no período', cats.length, 2);
eq('maior gasto primeiro (Mercado)', cats[0].name, 'Mercado');
eq('total Mercado (inclui pendente/atrasado)', cats[0].total, 800 + 1200 + 1000 + 700 + 300 + 250 + 150);
eq('total Lazer', cats[1].total, 400);

console.log('bySubcategorySeries:');
const subs = G.bySubcategorySeries(state, range3, ALL);
eq('fatias de subcategoria', subs.length, 3);
eq('Mercado › Feira', subs.find((s) => s.name === 'Mercado › Feira')?.total, 1000);
eq('Mercado (geral) sem a Feira', subs.find((s) => s.name === 'Mercado (geral)')?.total, 3400);
eq('Lazer (geral)', subs.find((s) => s.name === 'Lazer (geral)')?.total, 400);

console.log('byAccountSeries:');
const accs = G.byAccountSeries(state, range3, ALL);
const nubank = accs.find((a) => a.name === 'Nubank');
const pix = accs.find((a) => a.name === 'Pix');
const semConta = accs.find((a) => a.name === 'Sem conta');
eq('Nubank agrupa o gasto do cartão', nubank?.total, 250);
eq('Pix agrupa o gasto em Pix', pix?.total, 150);
eq('Sem conta soma o restante', semConta?.total, 800 + 1200 + 1000 + 400 + 700 + 300);
eq('cor do cartão vem do cadastro', nubank?.color, '#7c3aed');

console.log('accountEvolutionSeries:');
const evo = G.accountEvolutionSeries(state, m3, ALL);
eq('linhas de conta', evo.accounts.length, 3);
const rowOut = evo.rows[0];
const rowDez = evo.rows[2];
eq('out sem-conta (5000-800-600 de set)', rowOut['sem-conta'], 3600);
eq('dez sem-conta', rowDez['sem-conta'], 10000);
eq('dez Nubank', rowDez['cartao:card-nubank'], -250);
eq('dez Pix', rowDez['pix'], -150);

console.log('resolveChartType:');
check('rosca + evolução acumulada → barras com fallback', (() => {
  const r = G.resolveChartType('rosca', 'acumulado');
  return r.effective === 'barras' && r.fallback === true;
})());
check('pizza + fluxo → barras com fallback', (() => {
  const r = G.resolveChartType('pizza', 'fluxo');
  return r.effective === 'barras' && r.fallback === true;
})());
check('rosca + por subcategoria → rosca, sem fallback', (() => {
  const r = G.resolveChartType('rosca', 'subcategoria');
  return r.effective === 'rosca' && r.fallback === false;
})());
check('pizza + por conta → pizza, sem fallback', (() => {
  const r = G.resolveChartType('pizza', 'conta');
  return r.effective === 'pizza' && r.fallback === false;
})());
check('linha + por categoria → barras com fallback', (() => {
  const r = G.resolveChartType('linha', 'categoria');
  return r.effective === 'barras' && r.fallback === true;
})());
check('linha + fluxo → linha, sem fallback', (() => {
  const r = G.resolveChartType('linha', 'fluxo');
  return r.effective === 'linha' && r.fallback === false;
})());
check('área + evolução por conta → área, sem fallback', (() => {
  const r = G.resolveChartType('area', 'patrimonio');
  return r.effective === 'area' && r.fallback === false;
})());

console.log('periodTotals:');
const tot = G.periodTotals(s3);
eq('total receitas 3 meses', tot.receitas, 15000);
eq('total despesas 3 meses', tot.despesas, 800 + 1200 + 2800);
eq('total saldo', tot.saldo, 15000 - (800 + 1200 + 2800));

console.log('comparePeriods (out–dez vs. jul–set):');
const cmp = G.comparePeriods(state, m3, ALL);
eq('receitas A', cmp.receitasA, 15000);
eq('despesas A', cmp.despesasA, 4800);
eq('receitas B (nenhuma)', cmp.receitasB, 0);
eq('despesas B (só os 600 de set)', cmp.despesasB, 600);
eq('variação despesas R$', cmp.variacaoDespesas, 4200);
eq('variação despesas %', cmp.pctDespesas, 700);
eq('variação receitas % é null com B zero', cmp.pctReceitas, null);

console.log('financialHealth:');
const health = G.financialHealth(state, m3, ALL);
eq('nota (100+75+68+100)/4', health.score, 86);
eq('comprometimento 32% → 100', health.pillars.find((p) => p.id === 'comprometimento')?.value, 100);
eq('reserva 3 meses → 75', health.pillars.find((p) => p.id === 'reserva')?.value, 75);
eq('teto: min(1, 3000/4400) → 68', health.pillars.find((p) => p.id === 'teto')?.value, 68);
eq('meses no azul 3/3 → 100', health.pillars.find((p) => p.id === 'meses-azuis')?.value, 100);

console.log('reportsToCSV:');
const csv = G.reportsToCSV(s3, tot);
const lines = csv.split('\n');
eq('cabeçalho', lines[0], 'Mês;Receitas (R$);Despesas (R$);Saldo (R$);Saldo acumulado (R$)');
eq('linha de out', lines[1], 'Out 2026;5000,00;800,00;4200,00;4600,00');
eq('rodapé total', lines[lines.length - 1], 'Total;15000,00;4800,00;10200,00;10600,00');

// ── Segunda leva: evolução semanal, Fixas x Parceladas, data de ────────
// referência e exclusão de categorias do gráfico. Fixture própria para
// não mexer nas asserções da primeira leva.
const stateRef = {
  ...state,
  categories: [
    { id: 'cat-mercado', name: 'Mercado', kind: 'eventual', color: '#10b981', icon: 'ShoppingCart' },
    { id: 'cat-aluguel', name: 'Aluguel', kind: 'fixa', color: '#6366f1', icon: 'Home' },
    { id: 'cat-salario', name: 'Salário', kind: 'receita', color: '#f472b6', icon: 'Wallet' },
  ],
  transactions: [
    // lançado em nov, vencimento em dez (testa Lançamento × Vencimento)
    tx({ amount: 100, date: '2026-12-05', createdAt: '2026-11-28T00:00:00.000Z' }),
    tx({ amount: 200, categoryId: 'cat-aluguel', date: '2026-12-06', createdAt: '2026-12-06T00:00:00.000Z' }),
    // pendente e parcelada (3x): entra em vencimento/lançamento, fora de efetivação
    tx({ amount: 300, date: '2026-12-07', createdAt: '2026-12-07T00:00:00.000Z', status: 'pendente', recurring: { frequency: 'mensal', installmentsTotal: 3, installmentNumber: 1 } }),
    // parcelada (2x) e paga
    tx({ amount: 400, date: '2026-12-08', createdAt: '2026-12-08T00:00:00.000Z', recurring: { frequency: 'mensal', installmentsTotal: 2, installmentNumber: 1 } }),
    tx({ type: 'receita', categoryId: 'cat-salario', amount: 5000, date: '2026-12-05', createdAt: '2026-12-05T00:00:00.000Z' }),
    // sem createdAt: cai para a data de vencimento
    tx({ amount: 50, date: '2026-12-09', createdAt: undefined }),
  ],
  cards: [],
  goals: [],
  planned: [],
  openingBalance: 0,
};

console.log('weekBuckets:');
const wDez = G.weekBuckets(2026, 12);
eq('dezembro tem 5 semanas', wDez.length, 5);
eq('rótulos das semanas de dez', wDez.map((w) => w.label).join(','), '01 a 06,07 a 13,14 a 20,21 a 27,28 a 31');
eq('última semana de dez termina dia 31', wDez[4].end, '2026-12-31');
const wFev = G.weekBuckets(2027, 2);
eq('fevereiro/2027 tem 5 semanas', wFev.length, 5);
eq('última semana de fev/2027 encurta (28 a 28)', wFev[4].label, '28 a 28');
eq('semana de 10/dez é a 2ª (índice 1)', G.currentWeekIndex(wDez, REF), 1);
eq('semana de 03/dez é a 1ª (índice 0)', G.currentWeekIndex(wDez, new Date(2026, 11, 3)), 0);
eq('fora do mês retorna null', G.currentWeekIndex(wDez, new Date(2027, 0, 5)), null);

console.log('weeklySeries (semanas de dez, vencimento):');
const ws = G.weeklySeries(stateRef, wDez, ALL);
eq('semana 01–06 despesas (100 + 200)', ws[0].despesas, 300);
eq('semana 07–13 despesas (300 + 400 + 50)', ws[1].despesas, 750);
eq('semana 14–20 sem despesas', ws[2].despesas, 0);
eq('semana 01–06 receitas (salário 5000)', ws[0].receitas, 5000);

console.log('weeklyComparison (ref 10/dez — semana atual é a 2ª):');
const wc = G.weeklyComparison(stateRef, 2026, 12, ALL, REF);
eq('semana atual (índice)', wc.currentWeekIndex, 1);
eq('total da semana atual', wc.currentWeekTotal, 750);
eq('total da semana anterior', wc.previousWeekTotal, 300);
eq('total do mês atual', wc.currentMonthTotal, 1050);
eq('total do mês anterior (zero)', wc.previousMonthTotal, 0);
eq('frase compara com a semana anterior', wc.phrase.scope, 'semana');
eq('frase: R$ 450 a mais', wc.phrase.diff, 450);
eq('frase: direção mais', wc.phrase.direction, 'mais');
eq('frase: texto', wc.phrase.text.replace(/\s/g, ' '), 'Você gastou R$ 450,00 a mais que na semana anterior.');
eq('linha de comparação: mesma semana de nov é zero', wc.weeks[1].anterior, 0);

console.log('weeklyComparison (ref 03/dez — 1ª semana compara o mês):');
const wc1 = G.weeklyComparison(stateRef, 2026, 12, ALL, new Date(2026, 11, 3));
eq('semana atual é a 1ª', wc1.currentWeekIndex, 0);
eq('semana anterior é null na 1ª semana', wc1.previousWeekTotal, null);
eq('frase compara o mês', wc1.phrase.scope, 'mes');
eq('frase: R$ 1050 a mais que no mês anterior', wc1.phrase.diff, 1050);
eq('frase: texto do mês', wc1.phrase.text.replace(/\s/g, ' '), 'Você gastou R$ 1.050,00 a mais que no mês anterior.');

console.log('fixedVsInstallments (período out–dez):');
const fxp = G.fixedVsInstallments(stateRef, G.bucketRange(m3), ALL);
eq('fixas (aluguel 200)', fxp.fixas, 200);
eq('parceladas (300 + 400)', fxp.parceladas, 700);
eq('outras (mercado à vista 100 + 50)', fxp.outras, 150);
eq('total fecha', fxp.total, 1050);

console.log('data de referência (dez/2026):');
const sVenc = G.monthlySeries(stateRef, m3, { ...ALL, referenceDate: 'vencimento' });
eq('vencimento: dez despesas (todas)', sVenc[2].despesas, 1050);
const sLanc = G.monthlySeries(stateRef, m3, { ...ALL, referenceDate: 'lancamento' });
eq('lançamento: dez despesas (sem os 100 lançados em nov)', sLanc[2].despesas, 950);
eq('lançamento: nov despesas (os 100 lançados em nov)', sLanc[1].despesas, 100);
const sEfet = G.monthlySeries(stateRef, m3, { ...ALL, referenceDate: 'efetivacao' });
eq('efetivação: dez despesas (só pagos: 100+200+400+50)', sEfet[2].despesas, 750);
eq('efetivação: nov despesas (nada pago em nov)', sEfet[1].despesas, 0);
const sEfetCat = G.byCategorySeries(stateRef, G.bucketRange(m3), { ...ALL, referenceDate: 'efetivacao' });
eq('efetivação: Mercado soma só os pagos (100+400+50)', sEfetCat.find((c) => c.name === 'Mercado')?.total, 550);

console.log('categorias excluídas do gráfico:');
const sExcl = G.monthlySeries(stateRef, m3, { ...ALL, excludedCategoryIds: ['cat-mercado'] });
eq('sem Mercado: dez despesas só Aluguel', sExcl[2].despesas, 200);
const catsExcl = G.byCategorySeries(stateRef, G.bucketRange(m3), { ...ALL, excludedCategoryIds: ['cat-mercado'] });
eq('sem Mercado: só Aluguel na composição', catsExcl.length, 1);
eq('sem Mercado: Aluguel total', catsExcl[0]?.total, 200);

console.log(`\n${passed} passaram, ${failed} falharam.`);
process.exit(failed === 0 ? 0 : 1);
