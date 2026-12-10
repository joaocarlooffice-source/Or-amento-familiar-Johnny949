// Teste isolado (Node) da assistente de IA.
// Não precisa de navegador nem de test runner: compila só os módulos puros
// (src/lib/gemini.ts, src/lib/ai-context.ts + calc/invoice/format) para
// /tmp com tsc e roda asserções.
//
// Uso: node scripts/test-ai.mjs   (a partir da raiz do repo)
//
// O que confere:
//  1. Resumo compacto: valores batem com summarizeMonth/invoiceTotal/
//     accumulatedBalance; inclui o mês mais recente com lançamentos; é
//     curto (nunca o arquivo inteiro).
//  2. Proposta de lançamento: extrai valor, data relativa ("ontem"),
//     categoria por nome e cartão por nome de um texto de exemplo da IA;
//     rejeita categoria inexistente, valor ausente e data inválida.
//  3. Cliente Gemini com fetch mockado: sucesso, chave inválida (401),
//     cota esgotada (429), modelo inexistente (404 → fallback
//     gemini-2.0-flash), sem rede (TypeError → offline) e sem chave.
//  4. testGeminiConnection e friendlyGeminiMessage.

import { execSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const outDir = mkdtempSync(join(tmpdir(), 'ai-test-'));
execSync(
  `npx tsc --ignoreConfig src/lib/ai-context.ts src/lib/gemini.ts --outDir ${outDir} ` +
    `--module commonjs --target es2020 --moduleResolution bundler --skipLibCheck --declaration false --sourceMap false`,
  { stdio: 'inherit' },
);

const require = createRequire(import.meta.url);
const AI = require(join(outDir, 'lib', 'ai-context.js'));
const G = require(join(outDir, 'lib', 'gemini.js'));
const CALC = require(join(outDir, 'lib', 'calc.js'));
const INV = require(join(outDir, 'lib', 'invoice.js'));
const FMT = require(join(outDir, 'lib', 'format.js'));

let passed = 0;
let failed = 0;
function check(name, cond, extra = '') {
  if (cond) {
    passed++;
    console.log(`  ok  ${name}`);
  } else {
    failed++;
    console.log(`  FALHOU  ${name} ${extra}`);
  }
}

// ── Fixture: orçamento parecido com o real (faturas de jan/2027) ──────────

function tx(partial) {
  return {
    description: partial.id,
    type: 'despesa',
    categoryId: 'cat-outros-eventuais',
    owner: 'eu',
    status: 'pendente',
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...partial,
  };
}

const state = {
  version: 1,
  householdName: 'Nossa Família',
  memberNames: { eu: 'João', conjuge: 'Amor' },
  openingBalance: 0,
  createdAt: '2026-12-01T00:00:00.000Z',
  categories: [
    { id: 'cat-renda', name: 'Minha Renda', kind: 'receita', color: '#10b981', icon: 'Wallet' },
    { id: 'cat-aluguel', name: 'Aluguel', kind: 'fixa', color: '#6366f1', icon: 'Home' },
    { id: 'cat-telefone', name: 'Telefone', kind: 'fixa', color: '#8b5cf6', icon: 'Phone' },
    { id: 'cat-cartao', name: 'Cartão de Crédito', kind: 'cartao', color: '#ec4899', icon: 'CreditCard' },
    { id: 'cat-outros-eventuais', name: 'Outros Eventuais', kind: 'eventual', color: '#94a3b8', icon: 'Sparkles' },
  ],
  cards: [
    { id: 'card-nubank', name: 'Nubank (venc. 19)', holder: 'eu', limit: 0, closingDay: 12, dueDay: 19, color: '#8b5cf6' },
    { id: 'card-mp', name: 'Mercado Pago', holder: 'eu', limit: 0, closingDay: 5, dueDay: 11, color: '#009ee3' },
  ],
  goals: [
    { id: 'goal-casa', name: 'Construção Casa', target: 50000, current: 1126, color: '#10b981', createdAt: '2026-12-01T00:00:00.000Z' },
  ],
  planned: [],
  transactions: [
    tx({ id: 't-sal', description: 'Salário', type: 'receita', categoryId: 'cat-renda', amount: 6804, date: '2026-12-05', status: 'pago' }),
    tx({ id: 't-aluguel', description: 'Aluguel', categoryId: 'cat-aluguel', amount: 800, date: '2026-12-10', status: 'pago' }),
    tx({ id: 't-mp1', description: 'Mercado Livre', categoryId: 'cat-outros-eventuais', amount: 1000, date: '2027-01-05', cardId: 'card-mp' }),
    tx({ id: 't-mp2', description: 'Shopee', categoryId: 'cat-outros-eventuais', amount: 30.68, date: '2027-01-28', cardId: 'card-mp' }),
    tx({ id: 't-nu1', description: 'Amazon', categoryId: 'cat-outros-eventuais', amount: 950.49, date: '2027-01-03', cardId: 'card-nubank' }),
  ],
};

const REF = new Date(2026, 11, 10); // 10/12/2026

// ── 1. Resumo compacto ────────────────────────────────────────────────────

console.log('\n[resumo]');
const summary = AI.buildFinanceSummary(state, REF);
const dec = CALC.summarizeMonth(state, 2026, 12);
check('mês atual traz receitas do calc', summary.includes(FMT.formatBRL(dec.receitas)));
check('mês atual traz despesas do calc', summary.includes(FMT.formatBRL(dec.despesas)));
check('saldo acumulado bate com o calc', summary.includes(FMT.formatBRL(CALC.accumulatedBalance(state, 2026, 12))));
check('fatura Mercado Pago jan/2027 (R$ 1.030,68)', summary.includes(FMT.formatBRL(1030.68)));
check('fatura Nubank jan/2027 (R$ 950,49)', summary.includes(FMT.formatBRL(950.49)));
check('mês mais recente com lançamentos é citado', summary.includes('Janeiro/2027'));
check('meta com o que falta', summary.includes('Construção Casa') && summary.includes(FMT.formatBRL(50000 - 1126)));
check('resumo é compacto (poucas linhas)', summary.split('\n').length <= 25, `linhas: ${summary.split('\n').length}`);
check('resumo é curto em caracteres', summary.length < 4000, `chars: ${summary.length}`);
check('últimos lançamentos citados', summary.includes('Shopee') && summary.includes('Salário'));

const prompt = AI.buildSystemPrompt(summary, state.categories);
check('prompt lista as categorias exatas', prompt.includes('Outros Eventuais (eventual)'));
check('prompt ensina o bloco json de proposta', prompt.includes('```json') && prompt.includes('"proposta"'));
check('prompt proíbe inventar valores', /nunca invente/i.test(prompt));

// ── 2. Proposta de lançamento ────────────────────────────────────────────

console.log('\n[proposta]');
const aiText = `Claro! Vou lançar 50 reais de mercado de ontem.
\`\`\`json
{"proposta": {"descricao": "Mercado", "valor": 50, "data": "ontem", "tipo": "despesa", "categoria": "Outros Eventuais", "conta": "dinheiro", "status": "pendente"}}
\`\`\``;
const p1 = AI.parseProposal(aiText, state, REF);
check('extrai proposta válida', p1.ok === true, JSON.stringify(p1));
if (p1.ok) {
  check('valor 50', p1.proposal.amount === 50);
  check('"ontem" vira 09/12/2026', p1.proposal.date === '2026-12-09', p1.proposal.date);
  check('categoria resolvida por nome', p1.proposal.categoryId === 'cat-outros-eventuais');
  check('conta dinheiro', p1.proposal.account === 'dinheiro');
  check('tipo despesa', p1.proposal.type === 'despesa');
}

const aiText2 = `Lançando!
\`\`\`json
{"proposta": {"descricao": "Salário", "valor": "R$ 120,50", "data": "15/01", "tipo": "receita", "categoria": "Minha Renda", "conta": "conta-corrente", "status": "pago"}}
\`\`\``;
const p2 = AI.parseProposal(aiText2, state, REF);
check('valor em string "R$ 120,50" vira 120.5', p2.ok && p2.proposal.amount === 120.5, JSON.stringify(p2));
check('data "15/01" vira 15/01 do ano da referência', p2.ok && p2.proposal.date === '2026-01-15', p2.ok ? p2.proposal.date : '');
check('receita com conta-corrente', p2.ok && p2.proposal.type === 'receita' && p2.proposal.account === 'conta-corrente');

const aiText3 = `Compra no cartão:
\`\`\`json
{"proposta": {"descricao": "Amazon", "valor": 180.89, "data": "2027-01-03", "tipo": "despesa", "categoria": "Outros Eventuais", "cartao": "Nubank (venc. 19)", "status": "pendente"}}
\`\`\``;
const p3 = AI.parseProposal(aiText3, state, REF);
check('cartão resolvido por nome', p3.ok && p3.proposal.cardId === 'card-nubank' && p3.proposal.cardName === 'Nubank (venc. 19)', JSON.stringify(p3));

check('categoria inexistente rejeita', AI.parseProposal('x\n```json\n{"proposta": {"descricao": "A", "valor": 10, "data": "2026-12-10", "categoria": "Não Existe", "conta": "dinheiro"}}\n```', state, REF).ok === false);
check('valor ausente rejeita', AI.parseProposal('x\n```json\n{"proposta": {"descricao": "A", "data": "2026-12-10", "categoria": "Outros Eventuais"}}\n```', state, REF).ok === false);
check('data inválida rejeita', AI.parseProposal('x\n```json\n{"proposta": {"descricao": "A", "valor": 10, "data": "32/13/2026", "categoria": "Outros Eventuais"}}\n```', state, REF).ok === false);
check('cartão inexistente rejeita', AI.parseProposal('x\n```json\n{"proposta": {"descricao": "A", "valor": 10, "data": "2026-12-10", "categoria": "Outros Eventuais", "cartao": "Banco X"}}\n```', state, REF).ok === false);
check('sem bloco json não é proposta', AI.parseProposal('Só uma resposta normal, sem lançamento.', state, REF).ok === false);

check('resolveProposalDate hoje', AI.resolveProposalDate('hoje', REF) === '2026-12-10');
check('resolveProposalDate amanhã', AI.resolveProposalDate('amanhã', REF) === '2026-12-11');
check('resolveProposalDate ISO inválido', AI.resolveProposalDate('2026-13-40', REF) === null);
check('resolveProposalDate dia do mês', AI.resolveProposalDate('5', REF) === '2026-12-05');
check('parseBRLValue número', AI.parseBRLValue(42) === 42);
check('parseBRLValue "1.234,56"', AI.parseBRLValue('R$ 1.234,56') === 1234.56);
check('parseBRLValue lixo', AI.parseBRLValue('abc') === null);

// ── 3. Cliente Gemini com fetch mockado ───────────────────────────────────

console.log('\n[gemini]');
function jsonResponse(status, body) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}
function okResponse(text) {
  return jsonResponse(200, { candidates: [{ content: { parts: [{ text }] } }] });
}

const calls = [];
const mockSuccess = async (url, init) => {
  calls.push(url);
  return okResponse('Olá, João!');
};
const r1 = await G.generateContent({ apiKey: 'AIza-teste', systemPrompt: 's', prompt: 'oi', fetchFn: mockSuccess });
check('sucesso devolve o texto', r1.text === 'Olá, João!');
check('sucesso usa o modelo padrão', r1.modelUsed === 'gemini-2.5-flash');
check('chave vai no cabeçalho x-goog-api-key (não na URL)', !calls[0].includes('AIza-teste'));

const mock401 = async () => jsonResponse(401, { error: { code: 401, message: 'API key not valid. Please pass a valid API key.', status: 'UNAUTHENTICATED' } });
try {
  await G.generateContent({ apiKey: 'chave-ruim', systemPrompt: 's', prompt: 'oi', fetchFn: mock401 });
  check('401 vira invalid-key', false);
} catch (err) {
  check('401 vira invalid-key', err.code === 'invalid-key', err.code);
}

const mock429 = async () => jsonResponse(429, { error: { code: 429, message: 'Quota exceeded', status: 'RESOURCE_EXHAUSTED' } });
try {
  await G.generateContent({ apiKey: 'AIza-teste', systemPrompt: 's', prompt: 'oi', fetchFn: mock429 });
  check('429 vira quota', false);
} catch (err) {
  check('429 vira quota', err.code === 'quota', err.code);
}

const fallbackCalls = [];
const mock404thenOk = async (url) => {
  fallbackCalls.push(url);
  if (url.includes('gemini-2.5-flash')) {
    return jsonResponse(404, { error: { code: 404, message: 'models/gemini-2.5-flash is not found', status: 'NOT_FOUND' } });
  }
  return okResponse('veio do fallback');
};
const r4 = await G.generateContent({ apiKey: 'AIza-teste', systemPrompt: 's', prompt: 'oi', fetchFn: mock404thenOk });
check('404 tenta o fallback gemini-2.0-flash', r4.modelUsed === 'gemini-2.0-flash' && r4.text === 'veio do fallback');
check('404 chamou os dois modelos', fallbackCalls.length === 2 && fallbackCalls[1].includes('gemini-2.0-flash'));

const mockOffline = async () => {
  throw new TypeError('Failed to fetch');
};
try {
  await G.generateContent({ apiKey: 'AIza-teste', systemPrompt: 's', prompt: 'oi', fetchFn: mockOffline });
  check('TypeError vira offline', false);
} catch (err) {
  check('TypeError vira offline', err.code === 'offline', err.code);
}

try {
  await G.generateContent({ systemPrompt: 's', prompt: 'oi', fetchFn: mockSuccess });
  check('sem chave vira no-key', false);
} catch (err) {
  check('sem chave vira no-key', err.code === 'no-key', err.code);
}

const testOk = await G.testGeminiConnection('AIza-teste', 'gemini-2.5-flash', mockSuccess);
check('testGeminiConnection ok', testOk === true);

const hist = G.normalizeHistory([
  { role: 'model', text: 'oi (fora de ordem)' },
  { role: 'user', text: 'a' },
  { role: 'user', text: 'b' },
  { role: 'model', text: 'c' },
]);
check('histórico começa com user e junta seguidos', hist.length === 2 && hist[0].role === 'user' && hist[0].parts[0].text === 'a\nb');

check('friendlyGeminiMessage quota em PT-BR', G.friendlyGeminiMessage({ code: 'quota' }).includes('cota') || G.friendlyGeminiMessage(new G.GeminiError('x', 'quota')).includes('cota'));

// ── Resumo ────────────────────────────────────────────────────────────────

console.log(`\n${passed} passaram, ${failed} falharam.`);
process.exit(failed > 0 ? 1 : 0);
