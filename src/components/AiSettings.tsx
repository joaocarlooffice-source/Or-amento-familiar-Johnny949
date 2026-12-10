// ── Configurações → Inteligência Artificial ───────────────────────────────
// Chave da API do Gemini: fica SÓ no localStorage deste aparelho (mesmo
// padrão do token do GitHub) — nunca vai para código, commit ou log.
// Sem chave, o chat abre mas explica o que falta.

import { useState } from 'react';
import { CheckCircle2, Eye, EyeOff, KeyRound, Loader2, Sparkles, Trash2 } from 'lucide-react';
import { useApp } from '../store/AppContext';
import {
  clearGeminiApiKey,
  DEFAULT_GEMINI_MODEL,
  friendlyGeminiMessage,
  loadGeminiApiKey,
  loadGeminiModel,
  saveGeminiApiKey,
  saveGeminiModel,
  testGeminiConnection,
} from '../lib/gemini';
import { Card } from './ui/Card';

const inputCls =
  'w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 shadow-sm outline-none transition focus:border-accent focus-visible:ring-2 focus-visible:ring-accent dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100';

const labelCls = 'mb-1 block text-xs font-medium text-slate-500 dark:text-zinc-400';

const btnPrimary =
  'inline-flex items-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-accent-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-accent';

const btnOutline =
  'inline-flex items-center gap-2 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-600 transition hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800';

export function AiSettings() {
  const { toast } = useApp();
  const [key, setKey] = useState(() => loadGeminiApiKey() ?? '');
  const [showKey, setShowKey] = useState(false);
  const [hasKey, setHasKey] = useState(() => loadGeminiApiKey() !== null);
  const [model, setModel] = useState(() => loadGeminiModel());
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; msg: string } | null>(null);

  const handleSaveKey = () => {
    const clean = key.trim();
    if (!clean) {
      toast({ title: 'Cole a chave antes de salvar', kind: 'error' });
      return;
    }
    saveGeminiApiKey(clean);
    setHasKey(true);
    setTestResult(null);
    toast({ title: 'Chave da IA salva neste aparelho', kind: 'success' });
  };

  const handleDeleteKey = () => {
    if (!window.confirm('Apagar a chave da API do Gemini deste aparelho? O chat da assistente vai parar de responder até você colar outra chave.')) return;
    clearGeminiApiKey();
    setKey('');
    setHasKey(false);
    setTestResult(null);
    toast({ title: 'Chave da IA apagada', kind: 'success' });
  };

  const handleTest = async () => {
    const clean = key.trim();
    if (!clean) {
      toast({ title: 'Cole a chave antes de testar', kind: 'error' });
      return;
    }
    setTesting(true);
    setTestResult(null);
    try {
      await testGeminiConnection(clean, model.trim() || DEFAULT_GEMINI_MODEL);
      setTestResult({ ok: true, msg: 'Conexão funcionando — a chave é válida e o modelo respondeu.' });
    } catch (err) {
      setTestResult({ ok: false, msg: friendlyGeminiMessage(err) });
    } finally {
      setTesting(false);
    }
  };

  const handleSaveModel = () => {
    const clean = model.trim() || DEFAULT_GEMINI_MODEL;
    saveGeminiModel(clean);
    setModel(clean);
    toast({ title: 'Modelo da IA salvo', description: clean, kind: 'success' });
  };

  return (
    <Card className="space-y-4 p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent">
          <Sparkles className="h-5 w-5" />
        </span>
        <div>
          <h2 className="text-base font-bold text-slate-800 dark:text-zinc-100">Inteligência Artificial</h2>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-zinc-400">
            Assistente que responde sobre o seu orçamento e propõe lançamentos. Funciona com uma chave gratuita do
            Google AI Studio, guardada só neste aparelho.
          </p>
        </div>
      </div>

      {/* Status da chave */}
      {hasKey ? (
        <p className="flex items-center gap-2 rounded-xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0" /> Chave configurada neste aparelho — a assistente já pode responder.
        </p>
      ) : (
        <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm leading-relaxed text-amber-700 dark:bg-amber-500/10 dark:text-amber-300">
          Nenhuma chave configurada — o chat abre, mas só vai responder depois que você colar a chave abaixo.
        </p>
      )}

      <div>
        <label className="block">
          <span className={labelCls}>Chave da API do Gemini</span>
          <span className="flex gap-2">
            <span className="relative min-w-0 flex-1">
              <input
                type={showKey ? 'text' : 'password'}
                value={key}
                onChange={(e) => setKey(e.target.value)}
                placeholder="Cole a chave aqui (começa com AIza…)"
                autoCapitalize="none"
                autoCorrect="off"
                autoComplete="off"
                spellCheck={false}
                className={`${inputCls} pr-11`}
              />
              <button
                type="button"
                onClick={() => setShowKey((s) => !s)}
                aria-label={showKey ? 'Ocultar chave' : 'Mostrar chave'}
                title={showKey ? 'Ocultar chave' : 'Mostrar chave'}
                className="absolute right-1 top-1/2 -translate-y-1/2 rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:hover:bg-zinc-800 dark:hover:text-zinc-300"
              >
                {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </span>
          </span>
        </label>
        <p className="mt-1.5 text-xs leading-relaxed text-slate-500 dark:text-zinc-400">
          Crie de graça em{' '}
          <a
            href="https://aistudio.google.com/apikey"
            target="_blank"
            rel="noreferrer"
            className="font-medium text-accent underline underline-offset-2"
          >
            Google AI Studio → Get API key
          </a>
          . A chave fica só neste aparelho (localStorage) e nunca vai para o repositório nem para os dados
          sincronizados.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={handleSaveKey} className={btnPrimary}>
          <KeyRound className="h-4 w-4" /> Salvar chave
        </button>
        <button type="button" onClick={() => void handleTest()} disabled={testing} className={btnOutline}>
          {testing ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
          {testing ? 'Testando…' : 'Testar conexão'}
        </button>
        {hasKey && (
          <button
            type="button"
            onClick={handleDeleteKey}
            className="inline-flex items-center gap-2 rounded-xl bg-rose-500 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-rose-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
          >
            <Trash2 className="h-4 w-4" /> Apagar chave
          </button>
        )}
      </div>

      {testResult && (
        <p
          className={`rounded-xl px-4 py-3 text-sm leading-relaxed ${
            testResult.ok
              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300'
              : 'bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300'
          }`}
        >
          {testResult.msg}
        </p>
      )}

      <div className="border-t border-slate-100 pt-4 dark:border-zinc-800">
        <label className="block max-w-sm">
          <span className={labelCls}>Modelo do Gemini</span>
          <span className="flex gap-2">
            <input
              type="text"
              value={model}
              onChange={(e) => setModel(e.target.value)}
              placeholder={DEFAULT_GEMINI_MODEL}
              autoCapitalize="none"
              autoCorrect="off"
              autoComplete="off"
              spellCheck={false}
              className={`${inputCls} min-w-0 flex-1`}
            />
            <button type="button" onClick={handleSaveModel} className={btnOutline}>
              Salvar
            </button>
          </span>
        </label>
        <p className="mt-1.5 text-xs leading-relaxed text-slate-500 dark:text-zinc-400">
          Padrão: <code className="rounded bg-slate-100 px-1 py-0.5 dark:bg-zinc-800">{DEFAULT_GEMINI_MODEL}</code>{' '}
          (nível gratuito). Troque só se o Google mudar o nome do modelo — se o modelo configurado não existir, o app
          tenta o <code className="rounded bg-slate-100 px-1 py-0.5 dark:bg-zinc-800">gemini-2.0-flash</code>.
        </p>
      </div>

      <p className="rounded-xl bg-slate-50 px-4 py-3 text-xs leading-relaxed text-slate-500 dark:bg-zinc-800/60 dark:text-zinc-400">
        Privacidade: ao perguntar, o app envia ao Google apenas um resumo das suas finanças (totais do mês, faturas
        dos cartões, metas e últimos lançamentos) — nunca o arquivo inteiro. A assistente responde só com base nesse
        resumo e diz quando não sabe, sem inventar valores.
      </p>
    </Card>
  );
}
