// ── Assistente de IA flutuante (tipo Gemini) ──────────────────────────────
// Botão com brilho acima do "+" que abre um chat sobre o orçamento. A IA
// conhece os dados do app por um RESUMO COMPACTO (nunca o arquivo inteiro)
// e pode propor lançamentos num cartão de confirmação — nada é salvo sem
// o usuário tocar em "Confirmar". O histórico fica só neste aparelho
// (localStorage), junto com a chave da API (Configurações → Inteligência
// Artificial).

import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, Loader2, Send, Sparkles, Trash2, X } from 'lucide-react';
import { useApp } from '../store/AppContext';
import { formatBRL, formatDateBR } from '../lib/format';
import {
  friendlyGeminiMessage,
  generateContent,
  loadGeminiApiKey,
  loadGeminiModel,
  type GeminiHistoryItem,
} from '../lib/gemini';
import { buildFinanceSummary, buildSystemPrompt, parseProposal } from '../lib/ai-context';

export interface AiChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  at: string; // ISO
  /** 'open-config': mostra o botão que leva às Configurações (falta a chave). */
  action?: 'open-config';
  /** Estado do cartão de proposta desta mensagem (só em assistant). */
  proposalStatus?: 'pending' | 'confirmed' | 'discarded';
}

const CHAT_KEY = 'orcamento-familiar:ai-chat';
const MAX_MESSAGES = 50;
const HISTORY_FOR_API = 10;

const SUGGESTIONS = [
  'Quanto gastei este mês?',
  'Qual a fatura do Nubank?',
  'Quanto falta para a meta?',
];

function uid(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
}

function loadMessages(): AiChatMessage[] {
  try {
    const raw = localStorage.getItem(CHAT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (m): m is AiChatMessage =>
          !!m && typeof m === 'object' && (m as AiChatMessage).role !== undefined && typeof (m as AiChatMessage).text === 'string',
      )
      .slice(-MAX_MESSAGES);
  } catch {
    return [];
  }
}

export function AiChat() {
  const { state, dispatch, toast, setPage } = useApp();
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<AiChatMessage[]>(loadMessages);
  const [input, setInput] = useState('');
  const [typing, setTyping] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Histórico persistido só neste aparelho.
  useEffect(() => {
    try {
      localStorage.setItem(CHAT_KEY, JSON.stringify(messages.slice(-MAX_MESSAGES)));
    } catch {
      // armazenamento indisponível — o chat segue só na memória
    }
  }, [messages]);

  // Rola para a última mensagem (e foca o campo ao abrir).
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, typing, open]);
  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open ]);

  // Fecha com Esc.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const pushMessage = (msg: Omit<AiChatMessage, 'id' | 'at'> & { id?: string; at?: string }) => {
    const full: AiChatMessage = {
      id: msg.id ?? uid(),
      at: msg.at ?? new Date().toISOString(),
      ...msg,
    };
    setMessages((prev) => [...prev, full].slice(-MAX_MESSAGES));
    return full;
  };

  const send = async (rawText: string) => {
    const text = rawText.trim();
    if (!text || typing) return;
    setInput('');
    pushMessage({ role: 'user', text });

    const apiKey = loadGeminiApiKey();
    if (!apiKey) {
      pushMessage({
        role: 'assistant',
        text: 'Ainda não configurei a chave da API do Gemini neste aparelho. Crie uma chave gratuita no Google AI Studio e cole em Configurações → Inteligência Artificial — aí eu respondo sobre o seu orçamento e proponho lançamentos.',
        action: 'open-config',
      });
      return;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      pushMessage({
        role: 'assistant',
        text: 'Você está sem internet agora. A assistente precisa de conexão para responder — tente de novo quando a internet voltar.',
      });
      return;
    }

    setTyping(true);
    try {
      const summary = buildFinanceSummary(state, new Date());
      const systemPrompt = buildSystemPrompt(summary, state.categories);
      const history: GeminiHistoryItem[] = messages
        .slice(-HISTORY_FOR_API)
        .map((m) => ({ role: m.role === 'user' ? ('user' as const) : ('model' as const), text: m.text }));
      const { text: answer } = await generateContent({
        apiKey,
        model: loadGeminiModel(),
        systemPrompt,
        history,
        prompt: text,
      });
      pushMessage({ role: 'assistant', text: answer, proposalStatus: 'pending' });
    } catch (err) {
      pushMessage({ role: 'assistant', text: friendlyGeminiMessage(err) });
    } finally {
      setTyping(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void send(input);
  };

  const confirmProposal = (msg: AiChatMessage) => {
    const parsed = parseProposal(msg.text, state, new Date(msg.at));
    if (!parsed.ok) {
      toast({ title: 'Não consegui ler essa proposta', description: 'Peça de novo para a assistente lançar.', kind: 'error' });
      return;
    }
    const p = parsed.proposal;
    dispatch({
      type: 'ADD_TX',
      tx: {
        description: p.description,
        amount: p.amount,
        type: p.type,
        categoryId: p.categoryId,
        owner: p.owner,
        date: p.date,
        status: p.status,
        cardId: p.cardId,
        account: p.account,
        notes: 'Criado pela assistente de IA',
      },
    });
    setMessages((prev) => prev.map((m) => (m.id === msg.id ? { ...m, proposalStatus: 'confirmed' } : m)));
    toast({
      title: 'Lançamento criado',
      description: `${p.description} — ${formatBRL(p.amount)} em ${formatDateBR(p.date)}`,
      kind: 'success',
    });
    pushMessage({
      role: 'assistant',
      text: `Pronto! Lancei ${p.description} — ${formatBRL(p.amount)} em ${formatDateBR(p.date)} (${p.categoryName}${p.cardName ? `, cartão ${p.cardName}` : p.account ? `, ${p.account}` : ''}, ${p.status}).`,
    });
  };

  const discardProposal = (msg: AiChatMessage) => {
    setMessages((prev) => prev.map((m) => (m.id === msg.id ? { ...m, proposalStatus: 'discarded' } : m)));
  };

  const clearHistory = () => {
    if (messages.length === 0) return;
    if (!window.confirm('Apagar o histórico da conversa com a assistente?')) return;
    setMessages([]);
  };

  // A proposta é derivada do texto da mensagem na hora de exibir (nunca
  // salva direto da IA): só vira cartão quando valida contra os dados.
  const proposals = useMemo(() => {
    const map = new Map<string, ReturnType<typeof parseProposal>>();
    for (const m of messages) {
      if (m.role === 'assistant') map.set(m.id, parseProposal(m.text, state, new Date(m.at)));
    }
    return map;
  }, [messages, state]);

  return (
    <>
      {/* Botão flutuante de IA — acima do "+" (mobile) e no canto (desktop). */}
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Abrir assistente de IA"
          title="Assistente de IA"
          className="fixed bottom-[calc(5.75rem+env(safe-area-inset-bottom))] right-5 z-40 flex h-12 w-12 items-center justify-center rounded-full bg-accent text-white shadow-lg shadow-accent transition hover:bg-accent-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 active:scale-95 md:bottom-6 md:right-6"
        >
          <Sparkles className="h-6 w-6" />
        </button>
      )}

      <AnimatePresence>
        {open && (
          <motion.div
            key="ai-chat"
            role="dialog"
            aria-label="Assistente de IA"
            initial={{ opacity: 0, y: 60 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 60 }}
            transition={{ type: 'spring', stiffness: 380, damping: 36 }}
            className="fixed inset-x-0 bottom-0 z-50 flex max-h-[88dvh] flex-col rounded-t-3xl border border-slate-200 bg-white shadow-2xl sm:inset-x-auto sm:bottom-[calc(1.5rem+env(safe-area-inset-bottom))] sm:right-6 sm:h-[min(70dvh,640px)] sm:w-[26rem] sm:max-w-[calc(100vw-3rem)] sm:rounded-3xl dark:border-zinc-800 dark:bg-zinc-900 dark:shadow-black/60"
          >
            {/* Cabeçalho */}
            <div className="flex items-center gap-3 border-b border-slate-100 px-4 py-3 dark:border-zinc-800">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent text-white">
                <Sparkles className="h-5 w-5" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold leading-tight text-slate-800 dark:text-zinc-100">Assistente de IA</p>
                <p className="truncate text-xs text-slate-400 dark:text-zinc-500">
                  Pergunte sobre o orçamento — ela conhece saldos, faturas e metas
                </p>
              </div>
              <button
                type="button"
                onClick={clearHistory}
                disabled={messages.length === 0}
                aria-label="Apagar histórico da conversa"
                title="Apagar histórico"
                className="rounded-full p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-40 dark:hover:bg-zinc-800 dark:hover:text-zinc-300"
              >
                <Trash2 className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Fechar assistente"
                className="rounded-full p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:hover:bg-zinc-800 dark:hover:text-zinc-300"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Mensagens */}
            <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
              {messages.length === 0 && (
                <div className="space-y-3">
                  <div className="rounded-2xl rounded-tl-sm bg-slate-100 px-3.5 py-3 text-sm leading-relaxed text-slate-700 dark:bg-zinc-800 dark:text-zinc-200">
                    Olá! Sou a assistente do seu orçamento. Posso responder quanto você gastou, qual a fatura de um
                    cartão ou quanto falta para uma meta — e lançar despesas e receitas para você, sempre com a sua
                    confirmação antes de salvar.
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {SUGGESTIONS.map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => void send(s)}
                        className="rounded-full border border-accent-tint bg-accent-soft px-3 py-1.5 text-xs font-medium text-accent-deep transition hover:bg-accent-soft focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {messages.map((m) => {
                const parsed = proposals.get(m.id);
                const showProposal =
                  m.role === 'assistant' && parsed?.ok === true && m.proposalStatus !== 'discarded';
                const confirmed = m.proposalStatus === 'confirmed';
                return (
                  <div key={m.id} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                    <div className={`max-w-[85%] space-y-2 ${m.role === 'user' ? 'items-end' : 'items-start'}`}>
                      <div
                        className={`whitespace-pre-wrap rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${
                          m.role === 'user'
                            ? 'rounded-br-sm bg-accent text-white'
                            : 'rounded-bl-sm bg-slate-100 text-slate-700 dark:bg-zinc-800 dark:text-zinc-200'
                        }`}
                      >
                        {m.text}
                      </div>
                      {m.action === 'open-config' && (
                        <button
                          type="button"
                          onClick={() => {
                            setOpen(false);
                            setPage('config');
                          }}
                          className="rounded-xl bg-accent px-3 py-2 text-xs font-semibold text-white transition hover:bg-accent-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                        >
                          Abrir Configurações → Inteligência Artificial
                        </button>
                      )}
                      {showProposal && parsed.ok && (
                        <div className="w-full rounded-2xl border border-accent-tint bg-accent-soft p-3">
                          <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-accent-deep">
                            <Sparkles className="h-3.5 w-3.5" /> Proposta de lançamento
                          </p>
                          <dl className="mt-2 space-y-1 text-sm">
                            <div className="flex justify-between gap-3">
                              <dt className="text-slate-500 dark:text-zinc-400">Descrição</dt>
                              <dd className="text-right font-medium text-slate-800 dark:text-zinc-100">{parsed.proposal.description}</dd>
                            </div>
                            <div className="flex justify-between gap-3">
                              <dt className="text-slate-500 dark:text-zinc-400">Valor</dt>
                              <dd className="text-right font-semibold tabular-nums text-slate-800 dark:text-zinc-100">
                                {formatBRL(parsed.proposal.amount)}
                              </dd>
                            </div>
                            <div className="flex justify-between gap-3">
                              <dt className="text-slate-500 dark:text-zinc-400">Data</dt>
                              <dd className="text-right font-medium text-slate-800 dark:text-zinc-100">
                                {formatDateBR(parsed.proposal.date)}
                              </dd>
                            </div>
                            <div className="flex justify-between gap-3">
                              <dt className="text-slate-500 dark:text-zinc-400">Categoria</dt>
                              <dd className="text-right font-medium text-slate-800 dark:text-zinc-100">{parsed.proposal.categoryName}</dd>
                            </div>
                            <div className="flex justify-between gap-3">
                              <dt className="text-slate-500 dark:text-zinc-400">{parsed.proposal.cardName ? 'Cartão' : 'Conta'}</dt>
                              <dd className="text-right font-medium text-slate-800 dark:text-zinc-100">
                                {parsed.proposal.cardName ?? parsed.proposal.account ?? 'dinheiro'}
                              </dd>
                            </div>
                            <div className="flex justify-between gap-3">
                              <dt className="text-slate-500 dark:text-zinc-400">Tipo</dt>
                              <dd className="text-right font-medium text-slate-800 dark:text-zinc-100">
                                {parsed.proposal.type === 'receita' ? 'Receita' : 'Despesa'} · {parsed.proposal.status}
                              </dd>
                            </div>
                          </dl>
                          {confirmed ? (
                            <p className="mt-3 flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                              <Check className="h-4 w-4" /> Lançamento criado
                            </p>
                          ) : (
                            <div className="mt-3 flex gap-2">
                              <button
                                type="button"
                                onClick={() => confirmProposal(m)}
                                className="flex-1 rounded-xl bg-accent px-3 py-2 text-xs font-semibold text-white transition hover:bg-accent-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                              >
                                Confirmar
                              </button>
                              <button
                                type="button"
                                onClick={() => discardProposal(m)}
                                className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 transition hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
                              >
                                Descartar
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
              {typing && (
                <div className="flex justify-start">
                  <div className="flex items-center gap-1.5 rounded-2xl rounded-bl-sm bg-slate-100 px-3.5 py-3 dark:bg-zinc-800">
                    <span className="h-2 w-2 animate-bounce rounded-full bg-slate-400 [animation-delay:0ms] dark:bg-zinc-500" />
                    <span className="h-2 w-2 animate-bounce rounded-full bg-slate-400 [animation-delay:150ms] dark:bg-zinc-500" />
                    <span className="h-2 w-2 animate-bounce rounded-full bg-slate-400 [animation-delay:300ms] dark:bg-zinc-500" />
                  </div>
                </div>
              )}
            </div>

            {/* Sugestões rápidas + campo de envio */}
            <div className="border-t border-slate-100 px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 dark:border-zinc-800">
              {messages.length > 0 && (
                <div className="mb-2 flex gap-2 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                  {SUGGESTIONS.map((s) => (
                    <button
                      key={s}
                      type="button"
                      disabled={typing}
                      onClick={() => void send(s)}
                      className="shrink-0 rounded-full border border-accent-tint bg-accent-soft px-3 py-1.5 text-xs font-medium text-accent-deep transition hover:bg-accent-soft focus:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50"
                    >
                      {s}
                    </button>
                  ))}
                </div>
              )}
              <form onSubmit={handleSubmit} className="flex items-center gap-2">
                <input
                  ref={inputRef}
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="Pergunte sobre o orçamento…"
                  aria-label="Pergunta para a assistente"
                  autoComplete="off"
                  className="min-w-0 flex-1 rounded-full border border-slate-200 bg-white px-4 py-2.5 text-sm text-slate-800 shadow-sm outline-none transition focus:border-accent focus-visible:ring-2 focus-visible:ring-accent dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                />
                <button
                  type="submit"
                  disabled={!input.trim() || typing}
                  aria-label="Enviar pergunta"
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent text-white shadow-sm transition hover:bg-accent-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-40"
                >
                  {typing ? <Loader2 className="h-5 w-5 animate-spin" /> : <Send className="h-5 w-5" />}
                </button>
              </form>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
