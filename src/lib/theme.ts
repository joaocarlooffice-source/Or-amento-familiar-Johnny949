// ── Temas de cor (accent) do app ──────────────────────────────────────────
// A cor de destaque tinge a croma do app (logo, navegação, botões, focos).
// As cores semânticas NÃO mudam: verde = receita/pago, rosa = despesa,
// âmbar = alerta. A escolha fica só no localStorage de cada aparelho.

export type AccentId =
  | 'esmeralda'
  | 'indigo'
  | 'violeta'
  | 'rosa'
  | 'ambar'
  | 'ceu'
  | 'coral';

export interface AccentOption {
  id: AccentId;
  name: string;
  /** Tom principal (botões, logo). */
  main: string;
  /** Tom do hover. */
  hover: string;
}

export const ACCENTS: AccentOption[] = [
  { id: 'esmeralda', name: 'Esmeralda', main: '#10b981', hover: '#059669' },
  { id: 'indigo', name: 'Índigo', main: '#6366f1', hover: '#4f46e5' },
  { id: 'violeta', name: 'Violeta', main: '#8b5cf6', hover: '#7c3aed' },
  { id: 'rosa', name: 'Rosa', main: '#ec4899', hover: '#db2777' },
  { id: 'ambar', name: 'Âmbar', main: '#d97706', hover: '#b45309' },
  { id: 'ceu', name: 'Céu', main: '#0ea5e9', hover: '#0284c7' },
  { id: 'coral', name: 'Coral', main: '#f97316', hover: '#ea580c' },
];

export const ACCENT_KEY = 'orcamento-familiar:accent';
export const DEFAULT_ACCENT: AccentId = 'esmeralda';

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
// No PWA instalado, o Android pinta a barra de status e a de navegação com
// o <meta name="theme-color">. Antes ele era fixo em #059669 (verde do
// esmeralda) e NÃO seguia nem o destaque escolhido nem o modo claro/escuro.
// Escolha: a cor é a da SUPERFÍCIE do app, não a do destaque — claro:
// #F8FAFC (fundo claro), escuro: #09090B (fundo escuro). Assim as barras
// somem no fundo do app e os ícones do sistema (que o Android adapta pela
// luminância) ficam sempre legíveis, qualquer que seja o destaque. A cor
// de destaque continua aparecendo no header, nos botões e na navegação.

export const THEME_COLOR_LIGHT = '#F8FAFC';
export const THEME_COLOR_DARK = '#09090B';

/** Sincroniza o <meta name="theme-color"> com o modo claro/escuro atual. */
export function applyThemeColor(dark: boolean): void {
  const color = dark ? THEME_COLOR_DARK : THEME_COLOR_LIGHT;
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
