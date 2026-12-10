// ── Posicionamento do painel do Select (lógica pura, sem DOM/React) ───────
// Movido de src/components/ui/Select.tsx para ser testável de forma isolada
// (scripts/test-fullscreen.mjs). O componente importa daqui.

export interface ButtonRect {
  top: number;
  bottom: number;
  left: number;
  width: number;
}

export interface PanelPlacementInput {
  buttonRect: ButtonRect;
  viewportHeight: number;
  viewportWidth: number;
  /** Altura que o painel teria sem limite (ver estimatePanelHeight). */
  panelHeight: number;
  gap?: number;
  /**
   * Inset inferior de safe-area (px) — área de gestos do Android em tela
   * cheia. O espaço embaixo do botão é reduzido por ele, para o painel
   * nunca terminar por baixo da área de gestos. Padrão 0.
   */
  safeBottom?: number;
}

export interface PanelPlacement {
  direction: 'up' | 'down';
  /** Distância do topo da viewport (position: fixed). */
  top: number;
  left: number;
  width: number;
  /** Altura efetiva do painel (limitada ao espaço disponível). */
  maxHeight: number;
}

export const MAX_PANEL_HEIGHT = 320;
export const PANEL_PADDING = 12;
export const GROUP_HEADER_HEIGHT = 30;
export const OPTION_ROW_HEIGHT = 46;

/**
 * Decide onde o painel abre:
 * - Cabe embaixo → abre para baixo, colado no botão.
 * - Não cabe embaixo mas cabe em cima → abre para cima.
 * - Não cabe em nenhum dos lados → abre para o lado com mais espaço,
 *   com a altura limitada a esse espaço (a lista rola por dentro).
 * A largura segue a do botão, limitada à viewport com 8px de margem.
 */
export function resolvePanelPlacement(input: PanelPlacementInput): PanelPlacement {
  const gap = input.gap ?? 6;
  const safeBottom = input.safeBottom ?? 0;
  const { buttonRect, viewportHeight, viewportWidth } = input;
  const width = Math.max(0, Math.min(buttonRect.width, viewportWidth - 16));
  const left = Math.max(8, Math.min(buttonRect.left, viewportWidth - width - 8));
  const spaceBelow = viewportHeight - buttonRect.bottom - gap - safeBottom;
  const spaceAbove = buttonRect.top - gap;

  if (input.panelHeight <= spaceBelow) {
    return { direction: 'down', top: buttonRect.bottom + gap, left, width, maxHeight: input.panelHeight };
  }
  if (input.panelHeight <= spaceAbove) {
    return { direction: 'up', top: buttonRect.top - gap - input.panelHeight, left, width, maxHeight: input.panelHeight };
  }
  // Não cabe inteiro em nenhum lado: usa o lado com mais espaço, com rolagem.
  if (spaceBelow >= spaceAbove) {
    const maxHeight = Math.max(spaceBelow, 120);
    return { direction: 'down', top: buttonRect.bottom + gap, left, width, maxHeight };
  }
  const maxHeight = Math.max(spaceAbove, 120);
  return { direction: 'up', top: buttonRect.top - gap - maxHeight, left, width, maxHeight };
}

/** Altura estimada do painel para N opções em G grupos (limitada ao máximo). */
export function estimatePanelHeight(optionCount: number, groupCount: number): number {
  const height = PANEL_PADDING + groupCount * GROUP_HEADER_HEIGHT + optionCount * OPTION_ROW_HEIGHT;
  return Math.min(height, MAX_PANEL_HEIGHT);
}
