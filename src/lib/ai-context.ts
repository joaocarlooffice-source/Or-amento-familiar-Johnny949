// ── Contexto da IA: resumo compacto + proposta de lançamento ──────────────
// A IA nunca recebe o arquivo inteiro: só um resumo com os totais do mês,
// as faturas, as metas e os últimos lançamentos — econômico e suficiente
// para responder. A proposta de lançamento vem num bloco ```json na
// resposta da IA e é validada aqui antes de virar cartão de confirmação;
// nada é salvo direto da resposta da IA.

import type { AppState, Category, Owner, Transaction, TxAccount, TxStatus, TxType } from '../types';
import { MONTHS_PT } from '../types';
import { accumulatedBalance, spentByCategory, summarizeMonth } from './calc';
import { formatBRL, formatDateBR, toISODate, txMonth } from './format';
import { invoiceTotal } from './invoice';

const MAX_CATEGORIES_IN_SUMMARY = 10;
const MAX_TRANSACTIONS_IN_SUMMARY = 8;

// ── Resumo compacto das finanças ──────────────────────────────────────────

function monthLabel(year: number, month: number): string {
  return `${MONTHS_PT[month - 1]}/${year}`;
}

function monthLine(state: AppState, year: number, month: number, label: string): string {
  const s = summarizeMonth(state, year, month);
  return (
    `${label} (${monthLabel(year, month)}) — Receitas ${formatBRL(s.receitas)} · ` +
    `Despesas ${formatBRL(s.despesas)} (fixas ${formatBRL(s.despesasFixas)}, ` +
    `cartões ${formatBRL(s.cartoes)}, eventuais ${formatBRL(s.eventuais)}) · ` +
    `Saldo do mês ${formatBRL(s.saldoMes)}.`
  );
}

/** Mês mais recente que tem lançamentos (ou null quando não há nenhum). */
function latestMonthWithData(state: AppState): { year: number; month: number } | null {
  let latest: { year: number; month: number } | null = null;
  for (const t of state.transactions) {
    if (t.ignored) continue;
    const tm = txMonth(t);
    if (!latest || tm.year > latest.year || (tm.year === latest.year && tm.month > latest.month)) {
      latest = tm;
    }
  }
  return latest;
}

function cardInvoiceLine(state: AppState, year: number, month: number): string | null {
  const lines: string[] = [];
  for (const card of state.cards) {
    const total = invoiceTotal(state, year, month, card.id);
    if (total <= 0) continue;
    const pending = state.transactions.filter(
      (t) => t.type === 'despesa' && !t.ignored && t.cardId === card.id && txMonth(t).year === year && txMonth(t).month === month && t.status === 'pendente',
    ).length;
    lines.push(
      `${card.name}: fatura ${formatBRL(total)}, vence dia ${card.dueDay}` +
        (pending > 0 ? `, ${pending} ${pending === 1 ? 'compra pendente' : 'compras pendentes'}` : ', nenhuma pendente') +
        (card.limit > 0 ? `, limite ${formatBRL(card.limit)}` : ', limite não definido'),
    );
  }
  return lines.length > 0 ? lines.join(' · ') : null;
}

function txLabel(t: Transaction, state: AppState): string {
  const cat = state.categories.find((c) => c.id === t.categoryId)?.name ?? 'Sem categoria';
  const card = t.cardId ? state.cards.find((c) => c.id === t.cardId)?.name : null;
  const where = card ? `cartão ${card}` : t.account ? t.account : '';
  const kind =
    t.type === 'receita' ? 'receita' : t.type === 'transferencia' ? 'transferência' : 'despesa';
  const parcela =
    t.recurring?.installmentsTotal && t.recurring.installmentNumber
      ? ` (${t.recurring.installmentNumber}/${t.recurring.installmentsTotal})`
      : '';
  return (
    `${formatDateBR(t.date)} — ${t.description}${parcela} — ${formatBRL(t.amount)} ` +
    `(${kind}, ${cat}${where ? `, ${where}` : ''}, ${t.status})`
  );
}

/**
 * Resumo compacto do orçamento para enviar como contexto da IA.
 * Mês atual + mês anterior + mês mais recente com lançamentos (quando é
 * outro), gastos por categoria, faturas dos cartões, metas e os últimos
 * lançamentos. Nunca inclui o arquivo inteiro.
 */
export function buildFinanceSummary(state: AppState, ref: Date = new Date()): string {
  const year = ref.getFullYear();
  const month = ref.getMonth() + 1;
  const prev = month === 1 ? { year: year - 1, month: 12 } : { year, month: month - 1 };
  const latest = latestMonthWithData(state);
  const lines: string[] = [];
  lines.push(`Hoje é ${formatDateBR(toISODate(ref))}. Saldo inicial do orçamento: ${formatBRL(state.openingBalance)}.`);
  lines.push(monthLine(state, year, month, 'Mês atual'));
  lines.push(monthLine(state, prev.year, prev.month, 'Mês anterior'));
  lines.push(`Saldo acumulado até o fim do mês atual: ${formatBRL(accumulatedBalance(state, year, month))}.`);
  if (latest && (latest.year !== year || latest.month !== month) && (latest.year !== prev.year || latest.month !== prev.month)) {
    lines.push(monthLine(state, latest.year, latest.month, 'Mês mais recente com lançamentos'));
  }

  const byCat = spentByCategory(state, year, month);
  if (byCat.length > 0) {
    lines.push(
      `Gastos por categoria no mês atual: ${byCat
        .slice(0, MAX_CATEGORIES_IN_SUMMARY)
        .map((c) => `${c.name} ${formatBRL(c.total)}`)
        .join(' · ')}.`,
    );
  }

  const invoiceMonths = new Set<string>([`${year}-${month}`]);
  if (latest) invoiceMonths.add(`${latest.year}-${latest.month}`);
  const invoiceLines: string[] = [];
  for (const key of invoiceMonths) {
    const [y, m] = key.split('-').map(Number);
    const line = cardInvoiceLine(state, y, m);
    if (line) invoiceLines.push(`Faturas de ${monthLabel(y, m)}: ${line}.`);
  }
  if (invoiceLines.length > 0) lines.push(...invoiceLines);
  else lines.push('Nenhuma fatura de cartão com valor neste mês.');

  if (state.goals.length > 0) {
    lines.push(
      `Metas: ${state.goals
        .map((g) => {
          const remaining = Math.max(0, g.target - g.current);
          return `"${g.name}": ${formatBRL(g.current)} de ${formatBRL(g.target)} (faltam ${formatBRL(remaining)})`;
        })
        .join(' · ')}.`,
    );
  } else {
    lines.push('Nenhuma meta cadastrada.');
  }

  const recent = [...state.transactions]
    .filter((t) => !t.ignored)
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))
    .slice(0, MAX_TRANSACTIONS_IN_SUMMARY);
  if (recent.length > 0) {
    lines.push(`Últimos lançamentos: ${recent.map((t) => txLabel(t, state)).join(' | ')}.`);
  } else {
    lines.push('Nenhum lançamento registrado.');
  }
  return lines.join('\n');
}

// ── Prompt do sistema ─────────────────────────────────────────────────────

export function buildSystemPrompt(summary: string, categories: Category[]): string {
  const catList = categories
    .filter((c) => !c.archived)
    .map((c) => `${c.name} (${c.kind})`)
    .join(', ');
  return [
    'Você é a assistente financeira do app Orçamento Familiar (gestão mensal para casal, em português, valores em R$).',
    'Responda em PT-BR, de forma breve e direta, com valores no formato brasileiro (R$ 1.234,56).',
    'Use SOMENTE os dados do resumo abaixo. Se a informação não estiver no resumo, diga que não sabe — nunca invente valores, datas, cartões ou lançamentos.',
    '',
    'Quando o usuário pedir para lançar, registrar ou adicionar uma despesa, receita ou compra no cartão, responda com uma frase curta confirmando os dados E um bloco ```json com a proposta, neste formato exato:',
    '```json',
    '{"proposta": {"descricao": "texto", "valor": 50, "data": "AAAA-MM-DD", "tipo": "despesa", "categoria": "nome exato da categoria", "conta": "dinheiro", "status": "pendente"}}',
    '```',
    'Regras da proposta: "tipo" é "despesa" ou "receita". "categoria" tem que ser um nome exato desta lista: ' + catList + '.',
    'Para compra no cartão, use "cartao" com o nome exato do cartão no lugar de "conta". Sem cartão, "conta" é "dinheiro", "conta-corrente" ou "pix".',
    '"data" é a data do lançamento em AAAA-MM-DD (use a data de hoje quando o usuário não disser quando foi). "status" é "pendente" ou "pago".',
    'Se faltar algum dado essencial (valor, descrição ou data), NÃO invente: pergunte o que falta, sem o bloco json.',
    'Para perguntas que não pedem lançamento, nunca inclua o bloco json.',
    '',
    'Resumo das finanças:',
    summary,
  ].join('\n');
}

// ── Proposta de lançamento ────────────────────────────────────────────────

export interface TxProposal {
  description: string;
  amount: number;
  date: string; // YYYY-MM-DD
  type: TxType;
  categoryId: string;
  categoryName: string;
  owner: Owner;
  status: TxStatus;
  account?: TxAccount;
  cardId?: string;
  cardName?: string;
}

export type ProposalParseResult =
  | { ok: true; proposal: TxProposal }
  | { ok: false; reason: string };

function normalizeName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();
}

/** Converte "R$ 1.234,56", "120,50" ou 120.5 para número (ou null). */
export function parseBRLValue(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const cleaned = value.replace(/R\$\s*/i, '').replace(/\./g, '').replace(',', '.').trim();
    const n = Number(cleaned);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

function addDaysISO(ref: Date, days: number): string {
  const d = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate() + days);
  return toISODate(d);
}

/**
 * Resolve a data da proposta: ISO, DD/MM/AAAA, DD/MM (ano da referência),
 * dia do mês ("15"), ou relativa ("hoje", "ontem", "anteontem", "amanhã").
 * Devolve null quando não dá para entender.
 */
export function resolveProposalDate(value: unknown, ref: Date): string | null {
  if (typeof value !== 'string') return null;
  const v = value.trim().toLowerCase();
  if (v === 'hoje') return toISODate(ref);
  if (v === 'ontem') return addDaysISO(ref, -1);
  if (v === 'anteontem') return addDaysISO(ref, -2);
  if (v === 'amanhã' || v === 'amanha') return addDaysISO(ref, 1);
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  if (iso) {
    const d = new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
    if (d.getFullYear() === Number(iso[1]) && d.getMonth() === Number(iso[2]) - 1 && d.getDate() === Number(iso[3])) {
      return v;
    }
    return null;
  }
  const br = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?$/.exec(v);
  if (br) {
    const day = Number(br[1]);
    const month = Number(br[2]);
    const year = br[3] ? Number(br[3]) : ref.getFullYear();
    const d = new Date(year, month - 1, day);
    if (d.getFullYear() === year && d.getMonth() === month - 1 && d.getDate() === day) {
      return toISODate(d);
    }
    return null;
  }
  const dayOnly = /^(\d{1,2})$/.exec(v);
  if (dayOnly) {
    const d = new Date(ref.getFullYear(), ref.getMonth(), Number(dayOnly[1]));
    if (d.getMonth() === ref.getMonth() && d.getDate() === Number(dayOnly[1])) return toISODate(d);
    return null;
  }
  return null;
}

function findCategory(state: AppState, nameOrId: string): Category | null {
  const norm = normalizeName(nameOrId);
  if (!norm) return null;
  const byId = state.categories.find((c) => c.id === nameOrId);
  if (byId) return byId;
  const exact = state.categories.filter((c) => normalizeName(c.name) === norm);
  if (exact.length === 1) return exact[0];
  if (exact.length > 1) return exact.find((c) => !c.archived) ?? exact[0];
  const partial = state.categories.filter((c) => normalizeName(c.name).includes(norm));
  if (partial.length === 1) return partial[0];
  return null;
}

/** Extrai o bloco ```json da resposta (ou null quando não há bloco). */
export function extractJsonBlock(text: string): unknown | null {
  const match = /```json\s*([\s\S]*?)\s*```/.exec(text);
  if (!match) return null;
  try {
    return JSON.parse(match[1]);
  } catch {
    return null;
  }
}

/**
 * Valida a proposta da resposta da IA contra os dados do app.
 * Só devolve ok:true quando dá para criar o lançamento com segurança;
 * qualquer campo essencial inválido ou ambíguo vira ok:false (a IA deve
 * ter perguntado o que falta no texto, em vez de inventar).
 */
export function parseProposal(text: string, state: AppState, ref: Date = new Date()): ProposalParseResult {
  const parsed = extractJsonBlock(text);
  if (!parsed || typeof parsed !== 'object') return { ok: false, reason: 'sem-proposta' };
  const raw = (parsed as { proposta?: unknown }).proposta ?? parsed;
  if (!raw || typeof raw !== 'object') return { ok: false, reason: 'sem-proposta' };
  const p = raw as Record<string, unknown>;

  const description = typeof p.descricao === 'string' ? p.descricao.trim() : '';
  if (!description) return { ok: false, reason: 'sem-descricao' };

  const amount = parseBRLValue(p.valor);
  if (amount === null || amount <= 0) return { ok: false, reason: 'sem-valor' };

  const date = resolveProposalDate(p.data, ref);
  if (!date) return { ok: false, reason: 'sem-data' };

  const type: TxType = p.tipo === 'receita' ? 'receita' : 'despesa';
  const status: TxStatus = p.status === 'pago' ? 'pago' : p.status === 'atrasado' ? 'atrasado' : 'pendente';
  const owner: Owner = p.titular === 'conjuge' || p.titular === 'casal' ? p.titular : 'eu';

  const categoryName = typeof p.categoria === 'string' ? p.categoria : '';
  const category = findCategory(state, categoryName);
  if (!category) return { ok: false, reason: 'categoria-nao-encontrada' };

  let account: TxAccount | undefined;
  let cardId: string | undefined;
  let cardName: string | undefined;
  if (typeof p.cartao === 'string' && p.cartao.trim()) {
    const norm = normalizeName(p.cartao);
    const card =
      state.cards.find((c) => c.id === p.cartao) ??
      state.cards.find((c) => normalizeName(c.name) === norm) ??
      state.cards.find((c) => normalizeName(c.name).includes(norm));
    if (!card) return { ok: false, reason: 'cartao-nao-encontrado' };
    cardId = card.id;
    cardName = card.name;
  } else if (typeof p.conta === 'string' && p.conta.trim()) {
    const conta = normalizeName(p.conta);
    if (conta === 'dinheiro' || conta === 'conta-corrente' || conta === 'pix') account = conta;
    else return { ok: false, reason: 'conta-invalida' };
  } else {
    account = 'dinheiro';
  }

  return {
    ok: true,
    proposal: {
      description,
      amount,
      date,
      type,
      categoryId: category.id,
      categoryName: category.name,
      owner,
      status,
      account,
      cardId,
      cardName,
    },
  };
}
