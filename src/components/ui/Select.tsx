// ── Seletor próprio do app (substitui o <select> nativo) ───────────────
// Ao tocar, abre um painel DENTRO do app (não o pop-up nativo do celular)
// com a lista de opções (ícone + nome + marca na opção ativa), com suporte
// a grupos (cabeçalho de seção, ex.: Contas / Cartões de crédito).
//
// O painel é renderizado num portal para `document.body` com posição fixed
// calculada a partir do botão, por isso não é cortado pelo modal do
// formulário (que tem overflow-y-auto). Abre PARA CIMA quando não há
// espaço embaixo — a decisão vive na função pura `resolvePanelPlacement`
// (testável isolada, sem React).

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, ChevronDown } from 'lucide-react';

export interface AppSelectOption {
  value: string;
  label: string;
  /** Ícone exibido ao lado do nome (no botão e na lista). */
  icon?: React.ReactNode;
}

export interface AppSelectGroup {
  label: string;
  options: AppSelectOption[];
}

export type AppSelectOptions = AppSelectOption[] | AppSelectGroup[];

/** Altura máxima do painel (a lista rola internamente acima disso). */
export const MAX_PANEL_HEIGHT = 320;
/** Altura estimada de cada linha de opção / cabeçalho de grupo. */
const OPTION_ROW_HEIGHT = 46;
const GROUP_HEADER_HEIGHT = 30;
const PANEL_PADDING = 12;

/** Retângulo mínimo do botão necessário para posicionar o painel. */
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

/**
 * Decide onde o painel abre, de forma pura (sem DOM/React).
 * - Cabe embaixo → abre para baixo, colado no botão.
 * - Não cabe embaixo mas cabe em cima → abre para cima.
 * - Não cabe em nenhum dos lados → abre para o lado com mais espaço,
 *   com a altura limitada a esse espaço (a lista rola por dentro).
 * A largura segue a do botão, limitada à viewport com 8px de margem.
 */
export function resolvePanelPlacement(input: PanelPlacementInput): PanelPlacement {
  const gap = input.gap ?? 6;
  const { buttonRect, viewportHeight, viewportWidth } = input;
  const width = Math.max(0, Math.min(buttonRect.width, viewportWidth - 16));
  const left = Math.max(8, Math.min(buttonRect.left, viewportWidth - width - 8));
  const spaceBelow = viewportHeight - buttonRect.bottom - gap;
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

function isGroupList(options: AppSelectOptions): options is AppSelectGroup[] {
  return options.length > 0 && 'options' in options[0];
}

function flattenOptions(options: AppSelectOptions): AppSelectOption[] {
  return isGroupList(options) ? options.flatMap((g) => g.options) : options;
}

export function AppSelect({
  id,
  label,
  value,
  onChange,
  options,
  placeholder = 'Selecione',
  disabled = false,
  className = '',
}: {
  /** Id do botão (o <label htmlFor> do formulário aponta para ele). */
  id?: string;
  /** Nome acessível do campo (lido por leitores de tela). */
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: AppSelectOptions;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
}) {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [placement, setPlacement] = useState<PanelPlacement | null>(null);

  const flat = useMemo(() => flattenOptions(options), [options]);
  const optionCount = flat.length;
  const groupCount = isGroupList(options) ? options.length : 0;
  const current = flat.find((o) => o.value === value);

  const computePlacement = useCallback(() => {
    const el = buttonRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    setPlacement(
      resolvePanelPlacement({
        buttonRect: { top: rect.top, bottom: rect.bottom, left: rect.left, width: rect.width },
        viewportHeight: window.innerHeight,
        viewportWidth: window.innerWidth,
        panelHeight: estimatePanelHeight(optionCount, groupCount),
      }),
    );
  }, [optionCount, groupCount]);

  const close = useCallback(() => setOpen(false), []);

  const toggle = useCallback(() => {
    if (disabled) return;
    if (open) {
      setOpen(false);
      return;
    }
    computePlacement();
    setOpen(true);
  }, [disabled, open, computePlacement]);

  // Enquanto aberto: Esc fecha só o painel (captura antes do Esc do modal),
  // toque fora fecha, e rolagem/redimensionamento reposiciona o painel.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        close();
      }
    };
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (
        buttonRef.current?.contains(target) ||
        panelRef.current?.contains(target)
      ) {
        return;
      }
      close();
    };
    const onScrollOrResize = () => computePlacement();
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('scroll', onScrollOrResize, true);
    window.addEventListener('resize', onScrollOrResize);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('scroll', onScrollOrResize, true);
      window.removeEventListener('resize', onScrollOrResize);
    };
  }, [open, close, computePlacement]);

  const choose = (next: string) => {
    onChange(next);
    setOpen(false);
    buttonRef.current?.focus();
  };

  const renderOption = (opt: AppSelectOption) => {
    const selected = opt.value === value;
    return (
      <button
        key={opt.value}
        type="button"
        role="option"
        aria-selected={selected}
        onClick={() => choose(opt.value)}
        className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-sm transition active:scale-[0.99] focus:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
          selected
            ? 'bg-accent-soft font-semibold text-accent'
            : 'font-medium text-slate-700 hover:bg-slate-100 dark:text-zinc-200 dark:hover:bg-zinc-800'
        }`}
      >
        {opt.icon && <span className="shrink-0 [&_svg]:h-4 [&_svg]:w-4">{opt.icon}</span>}
        <span className="min-w-0 flex-1 truncate">{opt.label}</span>
        {selected && <Check className="h-4 w-4 shrink-0" aria-hidden />}
      </button>
    );
  };

  return (
    <>
      <button
        ref={buttonRef}
        id={id}
        type="button"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        disabled={disabled}
        onClick={toggle}
        className={`flex w-full items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-left text-sm outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/30 dark:border-zinc-700 dark:bg-zinc-900 dark:text-white ${className}`}
      >
        {current?.icon && <span className="shrink-0 text-slate-500 dark:text-zinc-400 [&_svg]:h-4 [&_svg]:w-4">{current.icon}</span>}
        <span className={`min-w-0 flex-1 truncate ${current ? 'text-slate-900 dark:text-white' : 'text-slate-400 dark:text-zinc-500'}`}>
          {current ? current.label : placeholder}
        </span>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-slate-400 transition-transform duration-200 dark:text-zinc-500 ${open ? 'rotate-180' : ''}`}
          aria-hidden
        />
      </button>

      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {open && placement && (
              <motion.div
                ref={panelRef}
                role="listbox"
                aria-label={label}
                initial={{ opacity: 0, y: placement.direction === 'down' ? -6 : 6, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: placement.direction === 'down' ? -6 : 6, scale: 0.98 }}
                transition={{ duration: 0.15, ease: 'easeOut' }}
                style={{
                  position: 'fixed',
                  top: placement.top,
                  left: placement.left,
                  width: placement.width,
                  maxHeight: placement.maxHeight,
                  zIndex: 70,
                }}
                className="overflow-y-auto rounded-2xl border border-slate-200 bg-white p-1.5 shadow-2xl dark:border-zinc-700 dark:bg-zinc-900 dark:shadow-black/60"
              >
                {isGroupList(options)
                  ? options.map((group) => (
                      <div key={group.label}>
                        <p className="px-3 pb-1 pt-2 text-[11px] font-bold uppercase tracking-wide text-slate-400 dark:text-zinc-500">
                          {group.label}
                        </p>
                        {group.options.map(renderOption)}
                      </div>
                    ))
                  : flat.map(renderOption)}
              </motion.div>
            )}
          </AnimatePresence>,
          document.body,
        )}
    </>
  );
}
