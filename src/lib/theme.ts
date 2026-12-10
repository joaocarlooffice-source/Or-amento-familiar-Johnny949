// ── Temas de cor (accent) do app ──────────────────────────────────────────
// A cor de destaque tinge a croma do app (logo, navegação, botões, focos).
// As cores semânticas NÃO mudam: verde = receita/pago, rosa = despesa,
// âmbar = alerta. A escolha fica só no localStorage de cada aparelho.
//
// Escala tonal (design tokens): a cor escolhida gera tons derivados, não
// um único tom chapado — é o que faz o tema parecer um projeto de design
// e não só botões pintados:
//   main    tom principal — botões primários, FAB, toggles ligados
//   hover   tom do hover dos botões
//   soft    fundo suave (12% do main no claro, 18% no escuro) — chips,
//           navegação ativa, destaques; derivado em index.css via color-mix
//   softer  fundo ainda mais leve (6% no claro, 10% no escuro) — cabeçalhos
//           de cartão, linhas de total; derivado em index.css via color-mix
//   deep    tom profundo p/ texto de ênfase e bordas (800/900 no claro,
//           300 no escuro)
//   text    texto sobre fundo soft (700/800 no claro, 400 no escuro)
//   border  borda tingida (35% do main no claro, 45% no escuro); derivado
//           em index.css via color-mix
// Regra de derivação dos tons fixos: main/hover seguem a escala Tailwind
// (500/600; 600/700 nos tons claros como âmbar e lima, para o branco do
// botão continuar legível); deep = 800 (900 no âmbar/lima/azul/rubi/uva);
// text = 700 (800 no âmbar/lima); deepDark = 300; textDark = 400.

export type AccentId =
  | 'esmeralda'
  | 'indigo'
  | 'violeta'
  | 'rosa'
  | 'ambar'
  | 'ceu'
  | 'coral'
  | 'turquesa'
  | 'lima'
  | 'azul'
  | 'rubi'
  | 'uva';

/** Tons fixos da escala de um destaque (soft/softer/border são derivados). */
export interface AccentScale {
  /** Texto de ênfase / bordas no modo claro (tom profundo, 800/900). */
  deep: string;
  /** Texto sobre fundo soft no modo claro (700/800). */
  text: string;
  /** Texto de ênfase / bordas no modo escuro (tom claro, 300). */
  deepDark: string;
  /** Texto sobre fundo soft no modo escuro (tom claro, 400). */
  textDark: string;
}

export interface AccentOption {
  id: AccentId;
  name: string;
  /** Tom principal (botões, logo). */
  main: string;
  /** Tom do hover. */
  hover: string;
  /** Tons derivados da escala (ver comentário no topo do arquivo). */
  scale: AccentScale;
}

export const ACCENTS: AccentOption[] = [
  {
    id: 'esmeralda', name: 'Esmeralda', main: '#10b981', hover: '#059669',
    scale: { deep: '#065f46', text: '#047857', deepDark: '#6ee7b7', textDark: '#34d399' },
  },
  {
    id: 'indigo', name: 'Índigo', main: '#6366f1', hover: '#4f46e5',
    scale: { deep: '#3730a3', text: '#4338ca', deepDark: '#a5b4fc', textDark: '#818cf8' },
  },
  {
    id: 'violeta', name: 'Violeta', main: '#8b5cf6', hover: '#7c3aed',
    scale: { deep: '#5b21b6', text: '#6d28d9', deepDark: '#c4b5fd', textDark: '#a78bfa' },
  },
  {
    id: 'rosa', name: 'Rosa', main: '#ec4899', hover: '#db2777',
    scale: { deep: '#9d174d', text: '#be185d', deepDark: '#f9a8d4', textDark: '#f472b6' },
  },
  {
    id: 'ambar', name: 'Âmbar', main: '#d97706', hover: '#b45309',
    scale: { deep: '#78350f', text: '#92400e', deepDark: '#fcd34d', textDark: '#fbbf24' },
  },
  {
    id: 'ceu', name: 'Céu', main: '#0ea5e9', hover: '#0284c7',
    scale: { deep: '#075985', text: '#0369a1', deepDark: '#7dd3fc', textDark: '#38bdf8' },
  },
  {
    id: 'coral', name: 'Coral', main: '#f97316', hover: '#ea580c',
    scale: { deep: '#9a3412', text: '#c2410c', deepDark: '#fdba74', textDark: '#fb923c' },
  },
  {
    id: 'turquesa', name: 'Turquesa', main: '#0d9488', hover: '#0f766e',
    scale: { deep: '#115e59', text: '#0f766e', deepDark: '#5eead4', textDark: '#2dd4bf' },
  },
  {
    id: 'lima', name: 'Lima', main: '#65a30d', hover: '#4d7c0f',
    scale: { deep: '#365314', text: '#3f6212', deepDark: '#bef264', textDark: '#a3e635' },
  },
  {
    id: 'azul', name: 'Azul', main: '#2563eb', hover: '#1d4ed8',
    scale: { deep: '#1e3a8a', text: '#1e40af', deepDark: '#93c5fd', textDark: '#60a5fa' },
  },
  {
    id: 'rubi', name: 'Rubi', main: '#e11d48', hover: '#be123c',
    scale: { deep: '#881337', text: '#9f1239', deepDark: '#fda4af', textDark: '#fb7185' },
  },
  {
    id: 'uva', name: 'Uva', main: '#9333ea', hover: '#7e22ce',
    scale: { deep: '#581c87', text: '#6b21a8', deepDark: '#d8b4fe', textDark: '#c084fc' },
  },
];

export const ACCENT_KEY = 'orcamento-familiar:accent';
export const DEFAULT_ACCENT: AccentId = 'esmeralda';

// ── Versão fluorescente de cada destaque (modo "Pretão fluorescente") ────
// No pretão o fundo é preto puro e a cor escolhida vira neon: mais clara e
// mais saturada que o tom normal, para "acender" sobre o preto como na
// referência de fintech que o usuário mandou. Os valores foram conferidos
// por contraste (scripts/test-pretao.mjs): cada neon tem ≥ 4,5:1 sobre
// #000000 (texto de destaque) e ≥ 4,5:1 com texto PRETO sobre ele (o botão
// primário usa texto preto no pretão, porque branco sobre neon não lê).
// hover = neon escurecido ~12% (mesma regra do darken() abaixo).
export interface NeonScale {
  /** Neon principal — botões, FAB, toggles, textos de destaque. */
  main: string;
  /** Hover do neon. */
  hover: string;
}

export const NEON_ACCENTS: Record<AccentId, NeonScale> = {
  esmeralda: { main: '#00ffa3', hover: '#00e08f' },
  indigo: { main: '#7c7cff', hover: '#6d6de0' },
  violeta: { main: '#b18cff', hover: '#9c7be0' },
  rosa: { main: '#ff5ca8', hover: '#ff5194' },
  ambar: { main: '#ffb020', hover: '#ff9b1c' },
  ceu: { main: '#00cfff', hover: '#00b6e0' },
  coral: { main: '#ff7a1a', hover: '#ff6b17' },
  turquesa: { main: '#00f0c8', hover: '#00d3b0' },
  lima: { main: '#bfff00', hover: '#a8ff00' },
  azul: { main: '#2e7dff', hover: '#4d8dff' }, // hover CLAREADO (não escurecido): o hover escuro ficava com 4,40:1 com texto preto; clarear devolve o contraste e dá mais brilho no pretão
  rubi: { main: '#ff2d55', hover: '#ff284b' },
  uva: { main: '#d946ef', hover: '#bf3ed2' },
};

/** Tom fluorescente da cor escolhida (main + hover). */
export function neonFor(id: AccentId): NeonScale {
  return NEON_ACCENTS[id] ?? NEON_ACCENTS[DEFAULT_ACCENT];
}

export function isAccentId(value: unknown): value is AccentId {
  return typeof value === 'string' && ACCENTS.some((a) => a.id === value);
}

export function loadAccent(): AccentId {
  try {
    const raw = localStorage.getItem(ACCENT_KEY);
    if (isAccentId(raw)) return raw;
  } catch {
    // armazenamento indisponível — segue com o padrão
  }
  return DEFAULT_ACCENT;
}

/** Aplica o accent no <html> (data-accent) e persiste a escolha. */
export function applyAccent(id: AccentId): void {
  try {
    document.documentElement.dataset.accent = id;
    localStorage.setItem(ACCENT_KEY, id);
  } catch {
    document.documentElement.dataset.accent = id;
  }
}

// ── Cor das barras do sistema (theme-color) ───────────────────────────────
// No PWA instalado, as duas barras NÃO seguem a mesma fonte (confirmado
// pelos prints do usuário em 2026-12-08: topo azul, rodapé verde):
// - A barra de STATUS (topo) segue o <meta name="theme-color"> da página,
//   que aqui é a COR DE DESTAQUE escolhida (ACCENTS[].main). Muda ao vivo.
// - A barra de NAVEGAÇÃO (rodapé, com os botões do Android) segue o
//   theme_color do manifest.webmanifest, que é ESTÁTICO e só é relido na
//   instalação. Por isso ela ficou verde: o manifest tinha #10b981.
// Decisão atual: manifest theme_color = cor de fundo da página no modo
// claro (#F8FAFC), para a barra de baixo parecer transparente, da cor do
// fundo. Limitação conhecida: no modo escuro ela continua clara, porque o
// manifest não muda por modo. Se o usuário passar a usar o escuro, vale
// revisitar (não há como ter dois theme_color no manifest).
//
// No modo escuro o <meta> é escurecido ~35% em direção ao preto, para os
// ícones do sistema continuarem legíveis. No modo PRETÃO o <meta> é preto
// puro (#000000): a barra de STATUS (topo) fica da cor do fundo da página,
// como se fosse transparente. As cores semânticas (verde receita, rosa
// despesa) NÃO mudam: isto aqui é só o cromo do sistema.
//
// Atenção: o manifest só é relido na INSTALAÇÃO do PWA. O <meta> muda em
// tempo real no navegador, mas o app já instalado só pega o theme_color
// novo do manifest depois de DESINSTALAR e INSTALAR de novo.

/** Escurece um hex (#rrggbb) em `pct` (0..1) em direção ao preto. */
export function darken(hex: string, pct: number): string {
  const p = Math.min(1, Math.max(0, pct));
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  const r = Math.round(((n >> 16) & 0xff) * (1 - p));
  const g = Math.round(((n >> 8) & 0xff) * (1 - p));
  const b = Math.round((n & 0xff) * (1 - p));
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
}

/** Cor da barra do sistema para um destaque e um modo. No pretão é preto puro. */
export function themeColorFor(accent: AccentId, dark: boolean, pretao = false): string {
  if (pretao) return '#000000';
  const main = ACCENTS.find((a) => a.id === accent)?.main ?? ACCENTS[0].main;
  return dark ? darken(main, 0.35) : main;
}

function setThemeColorMeta(color: string): void {
  try {
    let meta = document.querySelector('meta[name="theme-color"]');
    if (!meta) {
      meta = document.createElement('meta');
      meta.setAttribute('name', 'theme-color');
      document.head.appendChild(meta);
    }
    meta.setAttribute('content', color);
  } catch {
    // sem acesso ao DOM — nada a sincronizar
  }
}

// Último destaque conhecido: o AppContext chama applyThemeColor(dark) sem
// dizer o destaque (não podemos mexer nele), então guardamos aqui o
// destaque da última sincronização feita pelo AppShell.
let lastAccent: AccentId = DEFAULT_ACCENT;
let lastPretao = false;

/** Sincroniza o <meta name="theme-color"> com destaque + modo atuais. */
export function syncThemeColor(accent: AccentId, dark: boolean, pretao = false): void {
  lastAccent = accent;
  lastPretao = pretao;
  setThemeColorMeta(themeColorFor(accent, dark, pretao));
}

/**
 * Compat: AppContext chama applyThemeColor(dark) quando o modo muda.
 * Sem destaque informado, usa o último destaque sincronizado.
 */
export function applyThemeColor(dark: boolean, accent: AccentId = lastAccent, pretao = lastPretao): void {
  syncThemeColor(accent, dark, pretao);
}
