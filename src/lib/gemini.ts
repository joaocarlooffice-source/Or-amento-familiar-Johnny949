// ── Cliente da API do Gemini (REST, sem SDK) ──────────────────────────────
// A chave da API fica SÓ no localStorage deste aparelho — mesmo padrão do
// token do GitHub (lib/github-sync.ts). Nunca vai para código, commit,
// log ou teste. Sem a chave, o chat explica o que falta em vez de falhar.
//
// Modelo padrão: gemini-2.5-flash (nível gratuito). Se o Google mudar o
// nome, o modelo é configurável em Configurações e há fallback para
// gemini-2.0-flash quando o modelo pedido não existe (404).

export const GEMINI_API_KEY_KEY = 'orcamento-familiar:gemini-api-key';
export const GEMINI_MODEL_KEY = 'orcamento-familiar:gemini-model';

export const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash';
export const FALLBACK_GEMINI_MODEL = 'gemini-2.0-flash';

const GENERATE_URL = (model: string) =>
  `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

// ── Chave e modelo (só localStorage deste aparelho) ───────────────────────

export function loadGeminiApiKey(): string | null {
  try {
    const raw = localStorage.getItem(GEMINI_API_KEY_KEY);
    const key = raw?.trim() ?? '';
    return key.length > 0 ? key : null;
  } catch {
    return null;
  }
}

export function saveGeminiApiKey(key: string): void {
  try {
    const clean = key.trim();
    if (clean) localStorage.setItem(GEMINI_API_KEY_KEY, clean);
    else localStorage.removeItem(GEMINI_API_KEY_KEY);
  } catch {
    // armazenamento indisponível — o chat segue sem chave
  }
}

export function clearGeminiApiKey(): void {
  try {
    localStorage.removeItem(GEMINI_API_KEY_KEY);
  } catch {
    // noop
  }
}

export function loadGeminiModel(): string {
  try {
    const raw = localStorage.getItem(GEMINI_MODEL_KEY)?.trim() ?? '';
    return raw.length > 0 ? raw : DEFAULT_GEMINI_MODEL;
  } catch {
    return DEFAULT_GEMINI_MODEL;
  }
}

export function saveGeminiModel(model: string): void {
  try {
    const clean = model.trim();
    if (clean) localStorage.setItem(GEMINI_MODEL_KEY, clean);
    else localStorage.removeItem(GEMINI_MODEL_KEY);
  } catch {
    // noop
  }
}

// ── Erros ─────────────────────────────────────────────────────────────────

export type GeminiErrorCode =
  | 'no-key'
  | 'offline'
  | 'timeout'
  | 'invalid-key'
  | 'quota'
  | 'model-not-found'
  | 'empty'
  | 'http';

/** Erro da IA com mensagem em PT-BR e um `code` estável para o app decidir. */
export class GeminiError extends Error {
  code: GeminiErrorCode;
  status?: number;
  constructor(message: string, code: GeminiErrorCode, status?: number) {
    super(message);
    this.name = 'GeminiError';
    this.code = code;
    this.status = status;
  }
}

/** Texto legível para o usuário, com o que fazer em cada caso. */
export function friendlyGeminiMessage(err: unknown): string {
  if (err instanceof GeminiError) {
    switch (err.code) {
      case 'no-key':
        return 'Falta a chave da API do Gemini. Crie uma chave gratuita no Google AI Studio e cole em Configurações → Inteligência Artificial.';
      case 'offline':
        return 'Sem conexão com a internet. A assistente precisa de conexão para responder — tente de novo quando a internet voltar.';
      case 'timeout':
        return 'O Google demorou demais para responder. Verifique a conexão e tente de novo.';
      case 'invalid-key':
        return 'Chave inválida ou expirada. Confira a chave em Configurações → Inteligência Artificial (crie outra no Google AI Studio se precisar).';
      case 'quota':
        return 'A cota gratuita do Gemini acabou por agora (muitas perguntas em pouco tempo). Espere um pouco e tente de novo mais tarde.';
      case 'model-not-found':
        return 'O modelo configurado não existe mais no Google. Troque o modelo em Configurações → Inteligência Artificial.';
      case 'empty':
        return 'O Gemini não devolveu uma resposta desta vez. Tente reformular a pergunta.';
      default:
        return 'Falha ao falar com o Gemini. Tente de novo.';
    }
  }
  if (err instanceof Error) return err.message;
  return 'Falha ao falar com o Gemini. Tente de novo.';
}

// ── Chamada à API ─────────────────────────────────────────────────────────

export interface GeminiHistoryItem {
  role: 'user' | 'model';
  text: string;
}

interface GeminiErrorBody {
  error?: { code?: number; message?: string; status?: string };
}

/** Extrai o texto da resposta (ou null quando não veio nada útil). */
function extractText(data: unknown): string | null {
  if (!data || typeof data !== 'object') return null;
  const d = data as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
  const parts = d.candidates?.[0]?.content?.parts ?? [];
  const text = parts.map((p) => p.text ?? '').join('').trim();
  return text.length > 0 ? text : null;
}

function errorFromStatus(status: number, body: GeminiErrorBody): GeminiError {
  const msg = body.error?.message ?? '';
  const apiStatus = body.error?.status ?? '';
  if (status === 401 || (status === 400 && /api key/i.test(msg))) {
    return new GeminiError('Chave inválida ou expirada.', 'invalid-key', status);
  }
  if (status === 429) {
    return new GeminiError('Cota gratuita esgotada.', 'quota', status);
  }
  if (status === 404 || apiStatus === 'NOT_FOUND') {
    return new GeminiError('Modelo não encontrado.', 'model-not-found', status);
  }
  return new GeminiError(`Falha na API do Gemini (HTTP ${status}).`, 'http', status);
}

/**
 * Normaliza o histórico para o formato do Gemini: começa com 'user' e
 * alterna os papéis — mensagens seguidas do mesmo papel são juntadas.
 */
export function normalizeHistory(items: GeminiHistoryItem[]): { role: 'user' | 'model'; parts: { text: string }[] }[] {
  const out: { role: 'user' | 'model'; text: string }[] = [];
  for (const item of items) {
    const text = item.text.trim();
    if (!text) continue;
    const last = out[out.length - 1];
    if (last && last.role === item.role) last.text += `\n${text}`;
    else out.push({ role: item.role, text });
  }
  // O primeiro conteúdo precisa ser do usuário.
  while (out.length > 0 && out[0].role !== 'user') out.shift();
  return out.map(({ role, text }) => ({ role, parts: [{ text }] }));
}

async function callGenerate(
  model: string,
  apiKey: string,
  systemPrompt: string,
  history: GeminiHistoryItem[],
  prompt: string,
  fetchFn: typeof fetch,
): Promise<string> {
  const contents = [
    ...normalizeHistory(history),
    { role: 'user' as const, parts: [{ text: prompt }] },
  ];
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 60000);
  let res: Response;
  try {
    res = await fetchFn(GENERATE_URL(model), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents,
      }),
      signal: ctrl.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new GeminiError('Tempo esgotado.', 'timeout');
    }
    // fetch rejeita com TypeError quando não há rede / DNS / CORS bloqueado.
    if (err instanceof TypeError) {
      throw new GeminiError('Sem conexão com a internet.', 'offline');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) {
    let body: GeminiErrorBody = {};
    try {
      body = (await res.json()) as GeminiErrorBody;
    } catch {
      // corpo ilegível — segue com o status
    }
    throw errorFromStatus(res.status, body);
  }
  const data: unknown = await res.json();
  const text = extractText(data);
  if (!text) throw new GeminiError('Resposta vazia do Gemini.', 'empty');
  return text;
}

export interface GenerateResult {
  text: string;
  modelUsed: string;
}

/**
 * Gera uma resposta do Gemini. Sem chave, falha com 'no-key' antes de
 * qualquer rede. Se o modelo pedido não existe (404), tenta uma vez o
 * modelo de fallback antes de desistir.
 */
export async function generateContent(
  opts: {
    apiKey?: string | null;
    model?: string;
    systemPrompt: string;
    history?: GeminiHistoryItem[];
    prompt: string;
    fetchFn?: typeof fetch;
  },
): Promise<GenerateResult> {
  const apiKey = (opts.apiKey ?? loadGeminiApiKey() ?? '').trim();
  if (!apiKey) throw new GeminiError('Falta a chave da API.', 'no-key');
  const model = (opts.model ?? loadGeminiModel()).trim() || DEFAULT_GEMINI_MODEL;
  const fetchFn = opts.fetchFn ?? fetch;
  const history = opts.history ?? [];
  try {
    const text = await callGenerate(model, apiKey, opts.systemPrompt, history, opts.prompt, fetchFn);
    return { text, modelUsed: model };
  } catch (err) {
    // Modelo não existe: uma tentativa com o fallback, sem insistir.
    if (err instanceof GeminiError && err.code === 'model-not-found' && model !== FALLBACK_GEMINI_MODEL) {
      const text = await callGenerate(
        FALLBACK_GEMINI_MODEL,
        apiKey,
        opts.systemPrompt,
        history,
        opts.prompt,
        fetchFn,
      );
      return { text, modelUsed: FALLBACK_GEMINI_MODEL };
    }
    throw err;
  }
}

/**
 * Chamada mínima para confirmar que a chave funciona. Devolve true quando
 * o Google responde; senão lança GeminiError com o motivo legível.
 */
export async function testGeminiConnection(
  apiKey: string,
  model?: string,
  fetchFn: typeof fetch = fetch,
): Promise<boolean> {
  const clean = apiKey.trim();
  if (!clean) throw new GeminiError('Falta a chave da API.', 'no-key');
  await generateContent({
    apiKey: clean,
    model: model ?? loadGeminiModel(),
    systemPrompt: 'Responda sempre com uma única palavra, sem pontuação.',
    prompt: 'ok',
    fetchFn,
  });
  return true;
}
