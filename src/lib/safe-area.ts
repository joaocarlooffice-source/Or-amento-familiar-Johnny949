// ── Safe-area (tela cheia) ────────────────────────────────────────────────
// Lê o inset inferior de safe-area exposto como variável CSS em :root
// (src/index.css: --sab, que vale env(safe-area-inset-bottom)). É usado
// pelo JS quando posiciona painéis flutuantes (Select, menu de ações),
// para que eles não terminem por baixo da área de gestos do Android.
// Sem navegador, ou sem suporte, volta 0 (comportamento antigo).
export function safeAreaBottom(): number {
  if (typeof window === 'undefined' || typeof document === 'undefined') return 0;
  const raw = getComputedStyle(document.documentElement)
    .getPropertyValue('--sab')
    .trim();
  const n = parseFloat(raw);
  return Number.isFinite(n) ? n : 0;
}
