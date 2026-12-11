// ── Formulário de lançamento (fase 2) ────────────────────────────────────
// Layout em linhas limpas: Descrição → Valor grande → Conta única →
// Compra no cartão (só quando a Conta é um cartão) → Parcelamento (despesa
// sem cartão) → Repetição → Data → Efetivada → Categoria/Subcategoria →
// Tags → Encargos/Desconto → Observações → Salvar e continuar / Ignorar
// nos totais.
// - Campos numéricos de contagem (parcelas, repetição, parcela atual) são
//   STRING com inputMode numeric e só viram número ao salvar (clamp) — o
//   "bug do 1": apagar o campo não volta para 1 no meio da digitação.
// - Compra no cartão: Crédito/Débito, digitar total ou parcela (o outro
//   calcula sozinho), em quantas vezes, parcela atual e prévia ao vivo.
// - Parcelamento (despesa sem cartão): o MESMO bloco do cartão, com os
//   rótulos adaptados (Parcelado/À vista, "Valor total" e "Esta despesa é
//   a parcela número __ de N"). Na edição de uma parcelada, o bloco vem
//   preenchido e as alterações valem para aquela parcela.
// - Transferência: só Valor, De, Para, Data e Observações.
// - Calculadora embutida no Valor (e em encargos/desconto) quando ligada.

import { useMemo, useState, type FormEvent } from 'react';
import { motion } from 'framer-motion';
import {
  Banknote,
  Calculator,
  CreditCard,
  Landmark,
  PiggyBank,
  QrCode,
  Repeat,
  User,
  type LucideIcon,
} from 'lucide-react';
import { useApp, type NewTransactionInput } from '../../store/AppContext';
import { formatBRL, formatDateBR, toISODate } from '../../lib/format';
import { categoryIcon } from '../../lib/icons';
import { AppSelect, type AppSelectGroup } from '../ui/Select';
import { Modal } from '../ui/Modal';
import { followingGroupTransactions } from '../../lib/tx-group';
import {
  buildInstallmentPreview,
  clampCount,
  formatAmountInput,
  loadTxValueMode,
  parseAmount,
  roundCents,
  saveTxValueMode,
  type TxValueMode,
} from '../../lib/calculator';
import {
  AmountCalculator,
  loadCalculatorEnabled,
} from '../ui/AmountCalculator';
import {
  contaValueDe,
  initialContaValue,
  resolveAccountSelection,
} from '../../lib/account-resolve';
import { ownerLabel } from '../../lib/owner';
import type {
  Owner,
  Transaction,
  TransferEndpoint,
  TxAccount,
  TxStatus,
  TxType,
} from '../../types';

const ACCOUNT_OPTIONS: { value: TxAccount; label: string; icon: LucideIcon }[] = [
  { value: 'dinheiro', label: 'Dinheiro', icon: Banknote },
  { value: 'conta-corrente', label: 'Conta corrente', icon: Landmark },
  { value: 'pix', label: 'Pix', icon: QrCode },
];

const TYPE_OPTIONS: { value: TxType; label: string; activeCls: string }[] = [
  { value: 'receita', label: 'Receita', activeCls: 'text-emerald-700 dark:text-emerald-300' },
  { value: 'despesa', label: 'Despesa', activeCls: 'text-rose-700 dark:text-rose-300' },
  { value: 'transferencia', label: 'Transferência', activeCls: 'text-accent' },
];

const inputCls =
  'w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/30 dark:border-zinc-700 dark:bg-zinc-900 dark:text-white';

const inputClsBig =
  'w-full rounded-xl border border-slate-200 bg-white px-3 py-3.5 text-base text-slate-900 outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/30 dark:border-zinc-700 dark:bg-zinc-900 dark:text-white';

const labelClsBig = 'mb-1.5 block text-sm font-semibold uppercase tracking-wide text-slate-500 dark:text-zinc-400';

const labelCls = 'mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-zinc-400';

/** Chave liga/desliga com micro-animação do botão. */
function Toggle({
  checked,
  onChange,
  label,
  hint,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  hint?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex w-full items-center justify-between gap-3 py-1 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded-lg"
    >
      <span className="min-w-0">
        <span className="block text-sm font-semibold text-slate-800 dark:text-zinc-100">{label}</span>
        {hint && <span className="mt-0.5 block text-xs leading-relaxed text-slate-500 dark:text-zinc-400">{hint}</span>}
      </span>
      <span
        className={`relative h-7 w-12 shrink-0 rounded-full transition-colors duration-200 ${
          checked ? 'bg-accent' : 'bg-slate-200 dark:bg-zinc-700'
        }`}
        aria-hidden
      >
        <motion.span
          className="absolute top-0.5 h-6 w-6 rounded-full bg-white shadow"
          animate={{ x: checked ? 22 : 2 }}
          transition={{ type: 'spring', stiffness: 500, damping: 32 }}
        />
      </span>
    </button>
  );
}

/** Campo de valor grande (display) com botão da calculadora. */
function AmountField({
  id,
  label,
  value,
  onChange,
  calcEnabled,
  onOpenCalc,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  calcEnabled: boolean;
  onOpenCalc: () => void;
}) {
  return (
    <div>
      <label htmlFor={id} className={labelCls}>
        {label}
      </label>
      <div className="flex items-center gap-2 border-b-2 border-slate-200 pb-2 transition focus-within:border-accent dark:border-zinc-700">
        <span className="font-display shrink-0 text-2xl font-bold text-slate-400 dark:text-zinc-500" aria-hidden>
          R$
        </span>
        <input
          id={id}
          type="text"
          inputMode="decimal"
          value={value}
          readOnly={calcEnabled}
          onClick={calcEnabled ? onOpenCalc : undefined}
          onChange={(e) => onChange(e.target.value)}
          placeholder="0,00"
          aria-label={`${label} em reais`}
          className="font-display min-w-0 flex-1 bg-transparent text-4xl font-extrabold tabular-nums text-slate-900 outline-none placeholder:text-slate-300 dark:text-white dark:placeholder:text-zinc-600"
        />
        {calcEnabled && (
          <button
            type="button"
            onClick={onOpenCalc}
            title="Abrir calculadora"
            aria-label="Abrir calculadora"
            className="shrink-0 rounded-full p-2 text-slate-400 transition hover:bg-slate-100 hover:text-accent active:scale-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:hover:bg-zinc-800"
          >
            <Calculator className="h-5 w-5" />
          </button>
        )}
      </div>
      {calcEnabled && (
        <p className="mt-1.5 text-xs text-slate-400 dark:text-zinc-500">
          Toque no valor para abrir a calculadora.
        </p>
      )}
    </div>
  );
}

export function TransactionForm({
  initial,
  defaultDate,
  defaultCardId,
  defaultType,
  simple = false,
  onDone,
}: {
  initial?: Transaction | null;
  defaultDate?: string;
  defaultCardId?: string;
  /** Modo inicial (o menu do + abre o formulário já no modo certo). */
  defaultType?: TxType;
  /** Modo Simples: formulário curtinho (Descrição, Valor, Data,
      Categoria, Repetição e Efetivada) com os padrões Casal / Conta
      corrente / À vista. Na edição, os campos escondidos mantêm o valor salvo. */
  simple?: boolean;
  onDone: () => void;
}) {
  const { state, dispatch, toast } = useApp();
  const isEditing = !!initial;

  /** Titular: os nomes vêm dos membros configurados (João / Bia). */
  const ownerOptions: { value: Owner; label: string }[] = [
    { value: 'eu', label: ownerLabel('eu', state.memberNames) },
    { value: 'conjuge', label: ownerLabel('conjuge', state.memberNames) },
    { value: 'casal', label: 'Casal' },
  ];

  const [type, setType] = useState<TxType>(
    initial?.type ?? (defaultCardId ? 'despesa' : defaultType) ?? 'despesa',
  );
  const [description, setDescription] = useState(initial?.description ?? '');
  const [amountStr, setAmountStr] = useState(() => {
    if (!initial) return '';
    // Edição de parcelada: o valor guardado é o de CADA parcela. Se a
    // preferência de VOU DIGITAR for "total", o campo abre com o total
    // (parcela × N); se for "parcela", abre com o valor guardado.
    const n = initial.recurring?.installmentsTotal ?? 1;
    const parcelada = initial.type === 'despesa' && n > 1;
    return formatAmountInput(
      parcelada && loadTxValueMode() === 'total' ? roundCents(initial.amount * n) : initial.amount,
    );
  });
  const [categoryId, setCategoryId] = useState(initial?.categoryId ?? '');
  const [owner, setOwner] = useState<Owner>(initial?.owner ?? (simple ? 'casal' : 'eu'));
  const [date, setDate] = useState(initial?.date ?? defaultDate ?? toISODate(new Date()));
  const [efetivada, setEfetivada] = useState(initial ? initial.status === 'pago' : true);
  // "Efetivar" (só na criação parcelada com Efetivada ligada): false =
  // somente esta parcela entra como Paga; true = esta e as seguintes.
  const [efetivarSeguintes, setEfetivarSeguintes] = useState(false);
  // Pop-up de edição de parcela: mudar o Efetivada pergunta se as
  // seguintes recebem o mesmo status. planChanged: a edição também
  // mudou o parcelamento (quantidade/valor/data) — o pop-up confirma
  // o status e o plano é aplicado junto.
  const [pendingStatusEdit, setPendingStatusEdit] = useState<{
    tx: Transaction;
    status: TxStatus;
    followingCount: number;
    planChanged: boolean;
  } | null>(null);
  // Pop-up de redução do parcelamento: diminuir o N excluindo parcelas
  // futuras pede confirmação antes de salvar.
  const [pendingPlanReduce, setPendingPlanReduce] = useState<{
    tx: Transaction;
    removedNumbers: number[];
    total: number;
    planChanged: boolean;
    finalStatus: TxStatus;
  } | null>(null);
  const [subcategory, setSubcategory] = useState(initial?.subcategory ?? '');
  const [tagsStr, setTagsStr] = useState((initial?.tags ?? []).join(', '));
  // ── Conta única (logo depois do Valor): 'dinheiro' | 'conta-corrente' |
  // 'pix' | `cartao:<id>`. Novo lançamento: só o preset "Despesa no
  // cartão" (defaultCardId válido) abre num cartão; o resto abre em Conta
  // corrente. Edição: mantém a Conta correspondente ao lançamento salvo.
  const [contaValue, setContaValue] = useState<string>(
    initial
      ? contaValueDe(initial)
      : initialContaValue(defaultCardId, state.cards.map((c) => c.id)),
  );
  // Resolução derivada: cartão escolhido → cardId; conta → account.
  // Na edição, knownCardIds fica omitido para preservar o cardId salvo
  // mesmo que o cartão tenha sido excluído depois; na criação, um cartão
  // desconhecido cai para despesa sem cartão (ver account-resolve.ts).
  const resolvedConta = useMemo(
    () =>
      resolveAccountSelection(contaValue, {
        type,
        knownCardIds: isEditing ? undefined : state.cards.map((c) => c.id),
      }),
    [contaValue, type, state.cards, isEditing],
  );
  const account: TxAccount = resolvedConta.account ?? 'conta-corrente';
  const cardId: string = resolvedConta.cardId ?? '';
  // Opções do seletor único de Conta, com grupos (Contas / Cartões de
  // crédito). Na edição, o cartão excluído depois aparece como
  // "(removido)" para não perder o cardId salvo (ver account-resolve.ts).
  const contaOptions: AppSelectGroup[] = useMemo(() => {
    const groups: AppSelectGroup[] = [
      {
        label: 'Contas',
        options: ACCOUNT_OPTIONS.map((o) => {
          const Icon = o.icon;
          return { value: o.value, label: o.label, icon: <Icon /> };
        }),
      },
    ];
    if (type === 'despesa') {
      const cardOptions = state.cards.map((c) => ({
        value: `cartao:${c.id}`,
        label: `Cartão · ${c.name}`,
        icon: <CreditCard />,
      }));
      if (isEditing && cardId !== '' && !state.cards.some((c) => c.id === cardId)) {
        cardOptions.push({
          value: `cartao:${cardId}`,
          label: 'Cartão · (removido)',
          icon: <CreditCard />,
        });
      }
      groups.push({ label: 'Cartões de crédito', options: cardOptions });
    }
    return groups;
  }, [type, state.cards, isEditing, cardId]);
  // Compra no cartão (só na criação — edição não reparcela).
  const [cardKind, setCardKind] = useState<'credito' | 'debito'>('credito');
  // Despesa comum: Parcelado (mostra o bloco) ou À vista (1 lançamento).
  const [plainKind, setPlainKind] = useState<'parcelado' | 'avista'>('avista');
  // VOU DIGITAR (total ou parcela): preferência guardada no aparelho,
  // compartilhada entre o bloco do cartão e o da despesa comum.
  const [valueMode, setValueMode] = useState<TxValueMode>(() => loadTxValueMode());
  // Contagens em STRING (bug do 1): vazio permitido, clamp só ao salvar.
  const [installmentsStr, setInstallmentsStr] = useState(
    initial?.recurring?.installmentsTotal?.toString() ?? '1',
  );
  const [firstStr, setFirstStr] = useState(
    initial?.recurring?.installmentNumber?.toString() ?? '1',
  );
  const [repeatMode, setRepeatMode] = useState<'none' | 'monthly'>('none');
  const [repeatStr, setRepeatStr] = useState('1');
  const [chargesStr, setChargesStr] = useState(
    initial?.charges ? formatAmountInput(initial.charges) : '',
  );
  const [discountStr, setDiscountStr] = useState(
    initial?.discount ? formatAmountInput(initial.discount) : '',
  );
  const [notes, setNotes] = useState(initial?.notes ?? '');
  const [saveAndContinue, setSaveAndContinue] = useState(false);
  const [ignored, setIgnored] = useState(initial?.ignored ?? false);
  // Transferência
  const [transferFrom, setTransferFrom] = useState<TransferEndpoint>(
    initial?.transferFrom ?? 'conta-corrente',
  );
  const [transferTo, setTransferTo] = useState<TransferEndpoint>(initial?.transferTo ?? 'dinheiro');
  // Calculadora
  const [calcEnabled] = useState(loadCalculatorEnabled);
  const [calcField, setCalcField] = useState<'amount' | 'charges' | 'discount' | null>(null);

  /** Categorias filtradas pelo tipo: receita → só receitas; despesa → fixa/cartão/eventual.
      Arquivadas somem dos seletores (exceto a do lançamento em edição, para não trocar a
      categoria dele sem querer ao salvar). */
  const visibleCategories = useMemo(
    () =>
      type === 'receita'
        ? state.categories.filter((c) => c.kind === 'receita' && (!c.archived || c.id === categoryId))
        : state.categories.filter((c) => c.kind !== 'receita' && (!c.archived || c.id === categoryId)),
    [state.categories, type, categoryId],
  );

  const effectiveCategoryId = visibleCategories.some((c) => c.id === categoryId)
    ? categoryId
    : visibleCategories[0]?.id ?? '';

  const changeType = (next: TxType) => {
    setType(next);
    // Receita nunca vai para cartão de crédito: trocar para receita com
    // um cartão selecionado volta a Conta para Conta corrente.
    if (next === 'receita' && contaValue.startsWith('cartao:')) {
      setContaValue('conta-corrente');
    }
    if (next === 'transferencia') return;
    const nextList =
      next === 'receita'
        ? state.categories.filter((c) => c.kind === 'receita' && !c.archived)
        : state.categories.filter((c) => c.kind !== 'receita' && !c.archived);
    if (!nextList.some((c) => c.id === categoryId)) {
      setCategoryId(nextList[0]?.id ?? '');
    }
  };

  // ── Valores derivados ──────────────────────────────────────────────────
  const baseAmount = parseAmount(amountStr);
  const base = Number.isFinite(baseAmount) ? baseAmount : 0;
  const charges = parseAmount(chargesStr);
  const discount = parseAmount(discountStr);
  const chargesVal = Number.isFinite(charges) && charges > 0 ? charges : 0;
  const discountVal = Number.isFinite(discount) && discount > 0 ? discount : 0;

  const isCardPurchase = type === 'despesa' && cardId !== '' && !isEditing;
  const installmentsN = clampCount(installmentsStr, 48);
  const firstN = clampCount(firstStr, installmentsN);
  const repeatN = clampCount(repeatStr, 24);
  // Edição de uma despesa parcelada sem cartão: o bloco de parcelamento
  // aparece preenchido (N e parcela atual já vêm do lançamento).
  // Vale também para a compra no cartão: o mesmo bloco edita o plano
  // (quantidade, valor e data) nos dois casos.
  const isEditingParcelada =
    isEditing &&
    initial?.type === 'despesa' &&
    (initial?.recurring?.installmentsTotal ?? 1) > 1;
  const showPlainBlock = type === 'despesa' && !isCardPurchase && (!isEditing || isEditingParcelada);
  const plainActive = showPlainBlock && (!isEditing ? plainKind === 'parcelado' : true);
  // Cartão: total e parcela se calculam um a partir do outro.
  const cardTotal =
    isCardPurchase && cardKind === 'credito' && valueMode === 'parcela'
      ? roundCents(base * installmentsN)
      : base;
  const cardParcela =
    isCardPurchase && cardKind === 'credito'
      ? valueMode === 'total'
        ? roundCents(base / installmentsN)
        : base
      : base;
  // Sem cartão: encargos somam e desconto subtrai do valor final.
  const adjustedTotal = Math.max(0, roundCents(base + chargesVal - discountVal));
  // Despesa comum parcelada: igual ao cartão — no modo total o valor
  // digitado é o total (parcela = total ÷ N); no modo parcela o valor
  // digitado é o de cada parcela (total = parcela × N). Antes deste
  // bloco, a despesa sem cartão salvava N parcelas com o valor total
  // cheio em cada uma (o texto prometia total ÷ N); agora salva o valor
  // da parcela, como no cartão.
  const plainTotal = valueMode === 'parcela' ? roundCents(base * installmentsN) : adjustedTotal;
  const plainParcela =
    valueMode === 'total' ? roundCents(adjustedTotal / installmentsN) : base;
  const finalAmount = isCardPurchase
    ? cardParcela
    : plainActive && installmentsN > 1
      ? plainParcela
      : adjustedTotal;

  const preview =
    isCardPurchase && cardKind === 'credito' && installmentsN > 1 && base > 0
      ? buildInstallmentPreview({ total: cardTotal, count: installmentsN, first: firstN, startDate: date })
      : plainActive && installmentsN > 1 && base > 0
        ? buildInstallmentPreview({ total: plainTotal, count: installmentsN, first: firstN, startDate: date })
        : [];
  const showRepeat =
    !isEditing && !isCardPurchase && !plainActive && type !== 'transferencia' && installmentsN === 1;

  // Parcelamento ativo na criação (cartão crédito ou despesa comum) com
  // mais de 1 parcela: mostra a opção "Efetivar" (só com Efetivada ligada).
  const parcelamentoAtivo =
    !isEditing &&
    installmentsN > 1 &&
    ((isCardPurchase && cardKind === 'credito') || plainActive);
  const showEfetivar = parcelamentoAtivo && efetivada;

  /** Seletor "Efetivar" — um só JSX, usado no bloco do cartão e no da
      despesa comum (nunca os dois ao mesmo tempo). */
  const efetivarControl = (
    <div>
      <span className={labelCls}>Efetivar</span>
      <div
        role="group"
        aria-label="Efetivar parcelas"
        className="grid grid-cols-2 gap-1 rounded-xl border border-slate-200/80 bg-white p-1 dark:border-zinc-700 dark:bg-zinc-900"
      >
        {(
          [
            { id: 'somente', label: 'Somente esta parcela' },
            { id: 'seguintes', label: 'Esta e as seguintes também' },
          ] as const
        ).map((opt) => {
          const active = (opt.id === 'seguintes') === efetivarSeguintes;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => setEfetivarSeguintes(opt.id === 'seguintes')}
              aria-pressed={active}
              className={`relative rounded-lg px-2 py-2 text-sm font-semibold transition active:scale-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                active ? 'text-accent' : 'text-slate-500 hover:text-slate-700 dark:text-zinc-400 dark:hover:text-zinc-200'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="tx-efetivar-pill"
                  className="absolute inset-0 rounded-lg bg-accent-soft ring-1 ring-accent/30"
                  transition={{ type: 'spring', stiffness: 500, damping: 38 }}
                />
              )}
              <span className="relative">{opt.label}</span>
            </button>
          );
        })}
      </div>
      <p className="mt-1.5 text-xs leading-relaxed text-slate-500 dark:text-zinc-400">
        {efetivarSeguintes
          ? 'Todas as parcelas geradas entrarão como Pagas.'
          : 'Só esta parcela entra como Paga; as próximas entram como Pendentes.'}
      </p>
    </div>
  );

  /**
   * Troca VOU DIGITAR e guarda a preferência no aparelho. Na edição de
   * parcelada, o campo Valor mostra total ou parcela conforme o modo —
   * ao trocar, o valor digitado é convertido (×N ou ÷N) para o rótulo
   * continuar verdadeiro. Na criação o valor digitado não muda (igual
   * ao cartão: só o rótulo e o cálculo mudam).
   */
  const changeValueMode = (next: TxValueMode) => {
    if (next === valueMode) return;
    if (isEditingParcelada && installmentsN > 1) {
      const current = parseAmount(amountStr);
      if (Number.isFinite(current) && current > 0) {
        const converted =
          next === 'total' ? roundCents(current * installmentsN) : roundCents(current / installmentsN);
        setAmountStr(formatAmountInput(converted));
      }
    }
    setValueMode(next);
    saveTxValueMode(next);
  };

  // ── Transferência: opções De/Para ───────────────────────────────────────
  const endpointOptions = useMemo(() => {
    const opts: { value: TransferEndpoint; label: string; group: string }[] = [
      { value: 'dinheiro', label: 'Dinheiro', group: 'Contas' },
      { value: 'conta-corrente', label: 'Conta corrente', group: 'Contas' },
      { value: 'pix', label: 'Pix', group: 'Contas' },
      ...state.cards.map((c) => ({
        value: `cartao:${c.id}` as TransferEndpoint,
        label: `Cartão · ${c.name}`,
        group: 'Cartões',
      })),
      ...state.goals.map((g) => ({
        value: `meta:${g.id}` as TransferEndpoint,
        label: `Reserva · ${g.name}`,
        group: 'Metas',
      })),
    ];
    return opts;
  }, [state.cards, state.goals]);

  const endpointLabel = (ep: TransferEndpoint): string =>
    endpointOptions.find((o) => o.value === ep)?.label ?? ep;

  /** De/Para da transferência, com os mesmos grupos do <select> antigo. */
  const endpointGroups: AppSelectGroup[] = useMemo(() => {
    const iconFor = (value: TransferEndpoint) =>
      value === 'dinheiro' ? (
        <Banknote />
      ) : value === 'conta-corrente' ? (
        <Landmark />
      ) : value === 'pix' ? (
        <QrCode />
      ) : value.startsWith('cartao:') ? (
        <CreditCard />
      ) : (
        <PiggyBank />
      );
    return ['Contas', 'Cartões', 'Metas']
      .map((group) => ({
        label: group,
        options: endpointOptions
          .filter((o) => o.group === group)
          .map((o) => ({ value: o.value, label: o.label, icon: iconFor(o.value) })),
      }))
      .filter((g) => g.options.length > 0);
  }, [endpointOptions]);

  const endpointSelect = (
    id: string,
    label: string,
    value: TransferEndpoint,
    onChange: (v: TransferEndpoint) => void,
  ) => (
    <div>
      <label htmlFor={id} className={labelCls}>
        {label}
      </label>
      <AppSelect
        id={id}
        label={label}
        value={value}
        onChange={(v) => onChange(v as TransferEndpoint)}
        options={endpointGroups}
      />
    </div>
  );

  const resetForNext = () => {
    setDescription('');
    setAmountStr('');
    setChargesStr('');
    setDiscountStr('');
    setNotes('');
    setInstallmentsStr('1');
    setFirstStr('1');
    setRepeatStr('1');
    setRepeatMode('none');
    setSubcategory('');
    setTagsStr('');
    setIgnored(false);
    setPlainKind('avista');
    setCardKind('credito');
    // VOU DIGITAR não volta para 'total': é a preferência guardada no
    // aparelho e vale para o próximo lançamento também.
    // Mantém tipo, data, categoria, cartão, conta e titular para o próximo.
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleanNotes = notes.trim() || undefined;

    // ── Transferência ──────────────────────────────────────────────────
    if (type === 'transferencia') {
      if (!(base > 0)) {
        toast({ title: 'Informe um valor maior que zero.', kind: 'error' });
        return;
      }
      if (transferFrom === transferTo) {
        toast({ title: 'Origem e destino iguais', description: 'Escolha contas diferentes para a transferência.', kind: 'error' });
        return;
      }
      const generated = `Transferência ${endpointLabel(transferFrom)} → ${endpointLabel(transferTo)}`;
      const desc =
        isEditing && initial.transferFrom === transferFrom && initial.transferTo === transferTo
          ? initial.description
          : generated;
      if (initial) {
        dispatch({
          type: 'UPDATE_TX',
          tx: { ...initial, description: desc, amount: base, date, transferFrom, transferTo, notes: cleanNotes },
        });
        toast({ title: 'Transferência atualizada', description: desc, kind: 'success' });
      } else {
        const input: NewTransactionInput = {
          description: desc,
          amount: base,
          type: 'transferencia',
          categoryId: '',
          owner,
          date,
          status: 'pago',
          transferFrom,
          transferTo,
          notes: cleanNotes,
        };
        dispatch({ type: 'ADD_TX', tx: input });
        toast({ title: 'Transferência registrada', description: desc, kind: 'success' });
      }
      onDone();
      return;
    }

    // ── Receita / despesa ──────────────────────────────────────────────
    if (!description.trim() || !(finalAmount > 0)) {
      toast({
        title: 'Dados incompletos',
        description: 'Informe a descrição e um valor maior que zero.',
        kind: 'error',
      });
      return;
    }
    if (!effectiveCategoryId) {
      toast({
        title: 'Categoria obrigatória',
        description: 'Selecione uma categoria para o lançamento.',
        kind: 'error',
      });
      return;
    }

    const cleanCardId = type === 'despesa' && cardId ? cardId : undefined;
    const cleanTags = tagsStr.split(',').map((t) => t.trim()).filter(Boolean);
    const cleanSubcategory = subcategory.trim() || undefined;
    const finalStatus: TxStatus = efetivada
      ? 'pago'
      : isEditing && initial.status === 'atrasado'
        ? 'atrasado'
        : 'pendente';

    if (initial) {
      // Edição de parcelada: a parcela atual é a âncora (número
      // original) — o total novo não pode ser menor que ela, senão a
      // parcela atual ficaria fora do plano.
      const anchorNum = initial.recurring?.installmentNumber ?? 1;
      const oldTotal = initial.recurring?.installmentsTotal ?? 1;
      if (isEditingParcelada && installmentsN < anchorNum) {
        toast({
          title: 'Total menor que a parcela atual',
          description: `Você está na ${anchorNum}ª parcela — o total não pode ser menor que ${anchorNum}.`,
          kind: 'error',
        });
        return;
      }
      const editedTx: Transaction = {
        ...initial,
        description: description.trim(),
        amount: finalAmount,
        type,
        categoryId: effectiveCategoryId,
        owner,
        date,
        status: finalStatus,
        cardId: cleanCardId,
        notes: cleanNotes,
        subcategory: cleanSubcategory,
        tags: cleanTags.length > 0 ? cleanTags : undefined,
        charges: !isCardPurchase && chargesVal > 0 ? chargesVal : undefined,
        discount: !isCardPurchase && discountVal > 0 ? discountVal : undefined,
        ignored: ignored || undefined,
        account: cleanCardId ? undefined : account,
        transferFrom: undefined,
        transferTo: undefined,
        // Edição de parcelada: o plano (total e número da parcela atual)
        // vai junto — o reducer reaplica quantidade, valor e data às
        // seguintes. Sem plano (N=1), a parcela vira lançamento único.
        ...(isEditingParcelada
          ? {
              recurring:
                installmentsN > 1
                  ? {
                      frequency: 'mensal' as const,
                      installmentsTotal: installmentsN,
                      installmentNumber: firstN,
                      groupId: initial.recurring?.groupId,
                    }
                  : undefined,
            }
          : {}),
      };
      // Descrição com o sufixo do plano antigo (" (2/3)"): atualiza
      // para o total novo (ou remove, se virou à vista). Só quando o
      // sufixo é o do plano — uma descrição digitada diferente fica
      // como o usuário escreveu.
      if (isEditingParcelada) {
        const oldSuffix = ` (${anchorNum}/${oldTotal})`;
        if (editedTx.description.endsWith(oldSuffix)) {
          const baseDesc = editedTx.description.slice(0, -oldSuffix.length);
          editedTx.description =
            installmentsN > 1 ? `${baseDesc} (${firstN}/${installmentsN})` : baseDesc;
        }
      }
      // O plano mudou? Quantidade, valor, data ou número da parcela.
      const planChanged =
        isEditingParcelada &&
        (installmentsN !== oldTotal ||
          finalAmount !== initial.amount ||
          date !== initial.date ||
          firstN !== anchorNum);
      // Redução que exclui parcelas futuras: confirmar antes de salvar.
      // A lista usa o número ORIGINAL da parcela (a âncora do reducer):
      // as anteriores nunca entram, mesmo que a parcela tenha sido
      // renumerada no formulário.
      if (planChanged && installmentsN < oldTotal) {
        const followingByAnchor =
          initial.recurring?.groupId != null
            ? followingGroupTransactions(state.transactions, initial)
            : [];
        const removedNumbers = followingByAnchor
          .map((t) => t.recurring?.installmentNumber ?? 0)
          .filter((n) => n > installmentsN)
          .sort((a, b) => a - b);
        if (removedNumbers.length > 0) {
          setPendingPlanReduce({
            tx: editedTx,
            removedNumbers,
            total: installmentsN,
            planChanged,
            finalStatus,
          });
          return;
        }
      }
      commitEditedTx(editedTx, planChanged, finalStatus);
      return;
    }

    const input: NewTransactionInput = {
      description: description.trim(),
      amount: finalAmount,
      type,
      categoryId: effectiveCategoryId,
      owner,
      date,
      status: finalStatus,
      cardId: cleanCardId,
      notes: cleanNotes,
      subcategory: cleanSubcategory,
      tags: cleanTags.length > 0 ? cleanTags : undefined,
      charges: !isCardPurchase && chargesVal > 0 ? chargesVal : undefined,
      discount: !isCardPurchase && discountVal > 0 ? discountVal : undefined,
      ignored: ignored || undefined,
      account: cleanCardId ? undefined : account,
      installments:
        type === 'despesa' && installmentsN > 1 && (isCardPurchase || plainActive)
          ? installmentsN
          : undefined,
      firstInstallment:
        (isCardPurchase && cardKind === 'credito' && firstN > 1) ||
        (!isCardPurchase && plainActive && firstN > 1)
          ? firstN
          : undefined,
      // "Efetivar: esta e as seguintes também" — com Efetivada ligada,
      // todas as parcelas geradas entram como Pagas. Padrão (ausente):
      // só a inicial é Paga.
      payFollowing:
        type === 'despesa' &&
        installmentsN > 1 &&
        (isCardPurchase || plainActive) &&
        efetivada &&
        efetivarSeguintes
          ? true
          : undefined,
      repeatMonths: showRepeat && repeatMode === 'monthly' && repeatN > 1 ? repeatN : undefined,
    };
    dispatch({ type: 'ADD_TX', tx: input });
    const extra =
      isCardPurchase && cardKind === 'credito' && installmentsN > 1
        ? ` em ${installmentsN}x de ${formatBRL(cardParcela)}`
        : !isCardPurchase && plainActive && installmentsN > 1
          ? ` em ${installmentsN}x de ${formatBRL(plainParcela)}${firstN > 1 ? ` a partir da ${firstN}ª` : ''}`
          : repeatN > 1 && showRepeat && repeatMode === 'monthly'
            ? ` repetido por ${repeatN} meses`
            : '';
    toast({
      title: 'Lançamento registrado',
      description: `${description.trim()}${extra}`,
      kind: 'success',
    });
    if (saveAndContinue) {
      resetForNext();
      return;
    }
    onDone();
  };

  /** Confirma o pop-up de edição de parcela (mudança de Efetivada). */
  const confirmStatusEdit = (scope: 'only' | 'following') => {
    const pending = pendingStatusEdit;
    if (!pending) return;
    if (pending.planChanged) {
      // Com mudança de plano, o plano é aplicado ANTES do status, para
      // o status "seguintes" valer sobre o grupo já refeito (inclui as
      // parcelas novas; as excluídas já saíram). O groupId vem do
      // lançamento original — com N=1 o editado já não tem recurring.
      dispatch({
        type: 'UPDATE_INSTALLMENT_PLAN',
        tx: pending.tx,
        groupId: pending.tx.recurring?.groupId ?? initial?.recurring?.groupId ?? '',
      });
      if (scope === 'following') {
        dispatch({ type: 'UPDATE_TX_AND_FOLLOWING_STATUS', id: pending.tx.id, status: pending.status });
      }
    } else {
      // Sem mudança de plano, vale o comportamento antigo: o status das
      // seguintes é aplicado ANTES da edição completa, para valer a
      // numeração antiga do grupo (a edição pode mudar o número da
      // parcela atual).
      if (scope === 'following') {
        dispatch({ type: 'UPDATE_TX_AND_FOLLOWING_STATUS', id: pending.tx.id, status: pending.status });
      }
      dispatch({ type: 'UPDATE_TX', tx: pending.tx });
    }
    setPendingStatusEdit(null);
    toast({ title: 'Lançamento atualizado', description: pending.tx.description, kind: 'success' });
    onDone();
  };

  /**
   * Salva a edição de um lançamento (após a confirmação de redução, se
   * houve): se o Efetivada mudou e há seguintes, abre o pop-up de
   * status; senão, salva direto — com o plano refeito quando o
   * parcelamento mudou, ou só a parcela quando não mudou.
   */
  const commitEditedTx = (editedTx: Transaction, planChanged: boolean, finalStatus: TxStatus) => {
    const following = editedTx.recurring?.groupId
      ? followingGroupTransactions(state.transactions, editedTx)
      : [];
    if (finalStatus !== initial!.status && following.length > 0) {
      setPendingStatusEdit({ tx: editedTx, status: finalStatus, followingCount: following.length, planChanged });
      return;
    }
    if (planChanged) {
      dispatch({
        type: 'UPDATE_INSTALLMENT_PLAN',
        tx: editedTx,
        groupId: editedTx.recurring?.groupId ?? initial!.recurring?.groupId ?? '',
      });
    } else {
      dispatch({ type: 'UPDATE_TX', tx: editedTx });
    }
    toast({ title: 'Lançamento atualizado', description: editedTx.description, kind: 'success' });
    onDone();
  };

  /** Confirma o pop-up de redução: exclui as parcelas futuras e salva. */
  const confirmPlanReduce = () => {
    const pending = pendingPlanReduce;
    if (!pending) return;
    setPendingPlanReduce(null);
    commitEditedTx(pending.tx, pending.planChanged, pending.finalStatus);
  };

  /** "a parcela 4" / "as parcelas 4 e 5" / "as parcelas 4, 5 e 6". */
  const formatParcelList = (nums: number[]): string => {
    if (nums.length === 1) return `a parcela ${nums[0]}`;
    return `as parcelas ${nums.slice(0, -1).join(', ')} e ${nums[nums.length - 1]}`;
  };

  const dateLabel =
    type === 'despesa' && isCardPurchase
      ? 'Data da compra / primeira parcela'
      : type === 'despesa'
        ? 'Data de vencimento'
        : 'Data';

  const calcTitle =
    calcField === 'charges'
      ? 'Encargos'
      : calcField === 'discount'
        ? 'Desconto'
        : (isCardPurchase || plainActive) && valueMode === 'parcela'
          ? 'Valor da parcela'
          : 'Valor';
  const calcInitial =
    calcField === 'charges' ? chargesStr : calcField === 'discount' ? discountStr : amountStr;

  // ── Elementos compartilhados ───────────────────────────────────────
  // Calculadora e pop-up de status de parcela: usados pelo formulário
  // completo E pelo formulário simples (retorno antecipado abaixo) —
  // definidos uma só vez para não duplicar o JSX.
  const calculatorEl = (
    <AmountCalculator
      open={calcField !== null}
      initialValue={calcInitial}
      title={calcTitle}
      onConfirm={(value) => {
        const formatted = formatAmountInput(value);
        if (calcField === 'charges') setChargesStr(formatted);
        else if (calcField === 'discount') setDiscountStr(formatted);
        else setAmountStr(formatted);
        setCalcField(null);
      }}
      onClose={() => setCalcField(null)}
    />
  );
  const statusModalEl = (
    <Modal
      open={pendingStatusEdit !== null}
      onClose={() => setPendingStatusEdit(null)}
      title="Aplicar também às parcelas seguintes?"
    >
      {pendingStatusEdit && (
        <div className="space-y-4">
          <p className="text-sm leading-relaxed text-slate-600 dark:text-zinc-300">
            Você marcou{' '}
            <strong className="text-slate-800 dark:text-zinc-100">
              “{pendingStatusEdit.tx.description}”
            </strong>{' '}
            como {pendingStatusEdit.status === 'pago' ? 'Paga' : 'Pendente'}. Aplicar o mesmo
            status às próximas {pendingStatusEdit.followingCount} parcela
            {pendingStatusEdit.followingCount === 1 ? '' : 's'}?
          </p>
          <div className="space-y-2">
            <button
              type="button"
              onClick={() => confirmStatusEdit('only')}
              className="w-full rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-accent-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-accent active:scale-[0.98]"
            >
              Só esta parcela
            </button>
            <button
              type="button"
              onClick={() => confirmStatusEdit('following')}
              className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent active:scale-[0.98] dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              Esta e as seguintes
            </button>
            <button
              type="button"
              onClick={() => setPendingStatusEdit(null)}
              className="w-full rounded-xl px-4 py-2.5 text-sm font-semibold text-slate-500 transition hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:text-slate-400 dark:hover:bg-zinc-800"
            >
              Cancelar
            </button>
          </div>
          <p className="text-xs leading-relaxed text-slate-500 dark:text-zinc-400">
            As alterações do parcelamento (quantidade, valor e data) valem para esta parcela e as
            seguintes; as demais valem só para esta parcela. As anteriores nunca mudam.
          </p>
        </div>
      )}
    </Modal>
  );
  const planReduceModalEl = (
    <Modal
      open={pendingPlanReduce !== null}
      onClose={() => setPendingPlanReduce(null)}
      title="Reduzir o parcelamento?"
    >
      {pendingPlanReduce && (
        <div className="space-y-4">
          <p className="text-sm leading-relaxed text-slate-600 dark:text-zinc-300">
            Reduzir para {pendingPlanReduce.total}x vai excluir{' '}
            {formatParcelList(pendingPlanReduce.removedNumbers)}. As parcelas anteriores não mudam.
            Continuar?
          </p>
          <div className="space-y-2">
            <button
              type="button"
              onClick={confirmPlanReduce}
              className="w-full rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-rose-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 active:scale-[0.98]"
            >
              Sim, reduzir e salvar
            </button>
            <button
              type="button"
              onClick={() => setPendingPlanReduce(null)}
              className="w-full rounded-xl px-4 py-2.5 text-sm font-semibold text-slate-500 transition hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:text-slate-400 dark:hover:bg-zinc-800"
            >
              Cancelar
            </button>
          </div>
          <p className="text-xs leading-relaxed text-slate-500 dark:text-zinc-400">
            As parcelas excluídas somem do orçamento — essa ação não tem desfazer.
          </p>
        </div>
      )}
    </Modal>
  );

  // ── Modo Simples: formulário curtinho ─────────────────────────────
  // Só Descrição, Valor, Data, Categoria, Repetição e Efetivada, com
  // textos e botões maiores. O resto usa o padrão: Titular Casal, Conta
  // corrente, À vista (sem parcelas), sem subcategoria/encargos/
  // desconto. Na edição, os campos escondidos mantêm o valor salvo
  // (o estado foi iniciado a partir do lançamento). Transferência não
  // entra no simples: editar uma transferência abre o formulário
  // completo (o tipo pode ser receita ou despesa aqui).
  if (simple && type !== 'transferencia') {
    return (
      <>
        <form onSubmit={handleSubmit} className="space-y-5">
          {/* Tipo: só Receita / Despesa */}
          <div
            role="group"
            aria-label="Tipo de lançamento"
            className="grid grid-cols-2 gap-1 rounded-2xl border border-slate-200/80 bg-slate-50 p-1 dark:border-zinc-800 dark:bg-zinc-800/50"
          >
            {(
              [
                { value: 'receita', label: 'Receita' },
                { value: 'despesa', label: 'Despesa' },
              ] as const
            ).map((opt) => {
              const active = type === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => changeType(opt.value)}
                  aria-pressed={active}
                  className={`rounded-xl px-2 py-3 text-base font-semibold transition active:scale-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                    active
                      ? opt.value === 'receita'
                        ? 'bg-emerald-500 text-white shadow-sm'
                        : 'bg-rose-500 text-white shadow-sm'
                      : 'text-slate-500 hover:text-slate-700 dark:text-zinc-400 dark:hover:text-zinc-200'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          {/* Descrição */}
          <div>
            <label htmlFor="tx-desc" className={labelClsBig}>
              Descrição
            </label>
            <input
              id="tx-desc"
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ex.: Supermercado, Salário"
              autoFocus
              className={inputClsBig}
            />
          </div>

          {/* Valor grande */}
          <AmountField
            id="tx-amount"
            label="Valor"
            value={amountStr}
            onChange={setAmountStr}
            calcEnabled={calcEnabled}
            onOpenCalc={() => setCalcField('amount')}
          />

          {/* Data */}
          <div>
            <label htmlFor="tx-date" className={labelClsBig}>
              Data
            </label>
            <input
              id="tx-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className={inputClsBig}
            />
          </div>

          {/* Categoria */}
          <div>
            <label htmlFor="tx-category" className={labelClsBig}>
              Categoria
            </label>
            <AppSelect
              id="tx-category"
              label="Categoria"
              value={effectiveCategoryId}
              onChange={setCategoryId}
              placeholder="Nenhuma categoria"
              options={visibleCategories.map((c) => {
                const Icon = categoryIcon(c.icon);
                return { value: c.id, label: c.name, icon: <Icon /> };
              })}
            />
          </div>

          {/* Repetição (só na criação — mesmo controle do formulário
              completo: repete o lançamento nos meses seguintes, um por
              mês, no mesmo grupo). */}
          {showRepeat && (
            <div>
              <span className={labelClsBig}>Repetição</span>
              <div className="flex items-center gap-2">
                <AppSelect
                  label="Repetição"
                  value={repeatMode}
                  onChange={(v) => setRepeatMode(v as 'none' | 'monthly')}
                  options={[
                    { value: 'none', label: 'Não recorrente', icon: <Repeat /> },
                    { value: 'monthly', label: 'Repetir mensalmente por N meses', icon: <Repeat /> },
                  ]}
                  className="flex-1"
                />
                {repeatMode === 'monthly' && (
                  <input
                    type="text"
                    inputMode="numeric"
                    value={repeatStr}
                    onChange={(e) => setRepeatStr(e.target.value.replace(/[^\d]/g, ''))}
                    placeholder="1"
                    aria-label="Quantidade de meses"
                    className={`${inputClsBig} w-20 text-center`}
                  />
                )}
              </div>
              {repeatMode === 'monthly' && repeatN > 1 && (
                <p className="mt-1.5 text-xs text-slate-500 dark:text-zinc-400">
                  O lançamento se repetirá por {repeatN} meses, a partir desta data.
                </p>
              )}
            </div>
          )}

          {/* Efetivada */}
          <Toggle
            checked={efetivada}
            onChange={setEfetivada}
            label="Efetivada"
            hint={
              efetivada
                ? 'Ligada: o lançamento entra como Pago.'
                : isEditing && initial.status === 'atrasado'
                  ? 'Desligada: ao salvar, o lançamento continua como Atrasado.'
                  : 'Desligada: o lançamento entra como Pendente.'
            }
          />

          {/* Edição de parcelada no simples: o valor e a data novos
              valem também para as seguintes (mesma regra do completo). */}
          {isEditingParcelada && (
            <p className="text-xs leading-relaxed text-slate-500 dark:text-zinc-400">
              Parcela {initial.recurring?.installmentNumber} de{' '}
              {initial.recurring?.installmentsTotal} — o novo valor e a nova data valem também
              para as parcelas seguintes; as anteriores não mudam.
            </p>
          )}

          <p className="text-xs leading-relaxed text-slate-500 dark:text-zinc-400">
            Titular: Casal · Conta corrente · À vista (sem parcelas). Para mudar esses e outros
            detalhes, volte ao modo Completo em Configurações.
          </p>

          <div className="flex gap-3 pt-1">
            <button
              type="button"
              onClick={onDone}
              className="rounded-xl border border-slate-200 px-4 py-3.5 text-base font-semibold text-slate-600 transition hover:bg-slate-50 active:scale-[0.98] dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="flex-1 rounded-xl bg-accent px-5 py-3.5 text-base font-semibold text-white transition hover:bg-accent-hover active:scale-[0.98]"
            >
              {isEditing ? 'Salvar alterações' : 'Salvar lançamento'}
            </button>
          </div>
        </form>
        {calculatorEl}
        {statusModalEl}
        {planReduceModalEl}
      </>
    );
  }

  return (
    <>
      <form onSubmit={handleSubmit} className="space-y-6">
      {/* Tipo */}
      <div role="group" aria-label="Tipo de lançamento" className="grid grid-cols-3 gap-1 rounded-2xl border border-slate-200/80 bg-slate-50 p-1 dark:border-zinc-800 dark:bg-zinc-800/50">
        {TYPE_OPTIONS.map((opt) => {
          const active = type === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              onClick={() => changeType(opt.value)}
              aria-pressed={active}
              className={`relative rounded-xl px-2 py-2.5 text-sm font-semibold transition active:scale-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                active ? opt.activeCls : 'text-slate-500 hover:text-slate-700 dark:text-zinc-400 dark:hover:text-zinc-200'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="tx-type-pill"
                  className="absolute inset-0 rounded-xl bg-white shadow-sm ring-1 ring-slate-200/70 dark:bg-zinc-900 dark:ring-zinc-700"
                  transition={{ type: 'spring', stiffness: 500, damping: 38 }}
                />
              )}
              <span className="relative">{opt.label}</span>
            </button>
          );
        })}
      </div>

      {type === 'transferencia' ? (
        <>
          {/* ── Modo transferência: só Valor, De, Para, Data e Observações ── */}
          <AmountField
            id="tx-amount"
            label="Valor"
            value={amountStr}
            onChange={setAmountStr}
            calcEnabled={calcEnabled}
            onOpenCalc={() => setCalcField('amount')}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            {endpointSelect('tx-from', 'De', transferFrom, setTransferFrom)}
            {endpointSelect('tx-to', 'Para', transferTo, setTransferTo)}
          </div>
          <div>
            <label htmlFor="tx-date" className={labelCls}>
              Data
            </label>
            <input
              id="tx-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className={inputCls}
            />
          </div>
          <div>
            <label htmlFor="tx-notes" className={labelCls}>
              Observações <span className="normal-case text-slate-400">(opcional)</span>
            </label>
            <textarea
              id="tx-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={2}
              placeholder="Detalhes da transferência…"
              className={`${inputCls} resize-none`}
            />
          </div>
        </>
      ) : (
        <>
          {/* Descrição */}
          <div>
            <label htmlFor="tx-desc" className={labelCls}>
              Descrição
            </label>
            <input
              id="tx-desc"
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ex.: Supermercado, Salário, Aluguel"
              autoFocus
              className={inputCls}
            />
          </div>

          {/* Valor grande */}
          <AmountField
            id="tx-amount"
            label={
              isCardPurchase
                ? valueMode === 'total'
                  ? 'Valor total da compra'
                  : 'Valor da parcela'
                : plainActive
                  ? valueMode === 'total'
                    ? 'Valor total'
                    : 'Valor da parcela'
                  : 'Valor'
            }
            value={amountStr}
            onChange={setAmountStr}
            calcEnabled={calcEnabled}
            onOpenCalc={() => setCalcField('amount')}
          />

          {/* Conta única: para qual conta vai / de qual conta sai o dinheiro.
              Cartão aparece como opção aqui (só na despesa); escolher um
              cartão mostra a seção "Compra no cartão" abaixo. */}
          <div>
            <label htmlFor="tx-conta" className={labelCls}>
              {type === 'receita' ? 'Para qual conta vai o dinheiro' : 'De qual conta sai o dinheiro'}
            </label>
            <AppSelect
              id="tx-conta"
              label={type === 'receita' ? 'Para qual conta vai o dinheiro' : 'De qual conta sai o dinheiro'}
              value={contaValue}
              onChange={setContaValue}
              options={contaOptions}
            />
            {type === 'despesa' && state.cards.length === 0 && (
              <p className="mt-1.5 text-xs text-slate-400">
                Nenhum cartão cadastrado — cadastre um na página de Cartões para parcelar no crédito.
              </p>
            )}
          </div>

          {/* Compra no cartão */}
          {isCardPurchase && (
            <div className="space-y-4 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 dark:border-zinc-800 dark:bg-zinc-800/40">
              <h3 className="text-sm font-bold text-slate-800 dark:text-zinc-100">Compra no cartão</h3>

              {/* Crédito / Débito */}
              <div role="group" aria-label="Forma de pagamento no cartão" className="grid grid-cols-2 gap-1 rounded-xl border border-slate-200/80 bg-white p-1 dark:border-zinc-700 dark:bg-zinc-900">
                {(
                  [
                    { id: 'credito', label: 'Crédito (parcelado)' },
                    { id: 'debito', label: 'Débito (à vista)' },
                  ] as const
                ).map((opt) => {
                  const active = cardKind === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setCardKind(opt.id)}
                      aria-pressed={active}
                      className={`relative rounded-lg px-2 py-2 text-sm font-semibold transition active:scale-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                        active ? 'text-accent' : 'text-slate-500 hover:text-slate-700 dark:text-zinc-400 dark:hover:text-zinc-200'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="tx-card-kind-pill"
                          className="absolute inset-0 rounded-lg bg-accent-soft ring-1 ring-accent/30"
                          transition={{ type: 'spring', stiffness: 500, damping: 38 }}
                        />
                      )}
                      <span className="relative">{opt.label}</span>
                    </button>
                  );
                })}
              </div>

              {cardKind === 'credito' && (
                <>
                  {/* Vou digitar: total ou parcela */}
                  <div>
                    <span className={labelCls}>Vou digitar</span>
                    <div role="group" aria-label="O que vai digitar" className="grid grid-cols-2 gap-1 rounded-xl border border-slate-200/80 bg-white p-1 dark:border-zinc-700 dark:bg-zinc-900">
                      {(
                        [
                          { id: 'total', label: 'Valor total da compra' },
                          { id: 'parcela', label: 'Valor da parcela' },
                        ] as const
                      ).map((opt) => {
                        const active = valueMode === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => changeValueMode(opt.id)}
                            aria-pressed={active}
                            className={`relative rounded-lg px-2 py-2 text-sm font-semibold transition active:scale-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                              active ? 'text-accent' : 'text-slate-500 hover:text-slate-700 dark:text-zinc-400 dark:hover:text-zinc-200'
                            }`}
                          >
                            {active && (
                              <motion.span
                                layoutId="tx-value-mode-pill"
                                className="absolute inset-0 rounded-lg bg-accent-soft ring-1 ring-accent/30"
                                transition={{ type: 'spring', stiffness: 500, damping: 38 }}
                              />
                            )}
                            <span className="relative">{opt.label}</span>
                          </button>
                        );
                      })}
                    </div>
                    <p className="mt-2 rounded-xl bg-white px-3 py-2.5 text-sm tabular-nums text-slate-700 ring-1 ring-slate-200/70 dark:bg-zinc-900 dark:text-zinc-200 dark:ring-zinc-700">
                      {valueMode === 'total' ? 'Valor da parcela: ' : 'Valor total da compra: '}
                      <strong>{formatBRL(valueMode === 'total' ? cardParcela : cardTotal)}</strong>
                      <span className="text-xs text-slate-400 dark:text-zinc-500"> · calculado automaticamente</span>
                    </p>
                  </div>

                  {/* Em quantas vezes? */}
                  <div>
                    <label htmlFor="tx-installments" className={labelCls}>
                      Em quantas vezes?
                    </label>
                    <input
                      id="tx-installments"
                      type="text"
                      inputMode="numeric"
                      value={installmentsStr}
                      onChange={(e) => setInstallmentsStr(e.target.value.replace(/[^\d]/g, ''))}
                      placeholder="1"
                      className={inputCls}
                    />
                  </div>

                  {/* Parcela atual */}
                  <div>
                    <label htmlFor="tx-first" className={labelCls}>
                      Esta compra é a parcela número __ de {installmentsN}
                    </label>
                    <input
                      id="tx-first"
                      type="text"
                      inputMode="numeric"
                      value={firstStr}
                      onChange={(e) => setFirstStr(e.target.value.replace(/[^\d]/g, ''))}
                      placeholder="1"
                      className={inputCls}
                    />
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-500 dark:text-zinc-400">
                      Se você comprou em {installmentsN}x e já pagou {firstN - 1}{' '}
                      {firstN - 1 === 1 ? 'parcela' : 'parcelas'}, esta é a {firstN}ª — as próximas serão geradas a
                      partir dela.
                    </p>
                  </div>

                  {/* Prévia das parcelas */}
                  {preview.length > 0 && (
                    <div>
                      <span className={labelCls}>
                        {isEditing ? 'Prévia do novo parcelamento' : 'Prévia das parcelas que serão geradas'}
                      </span>
                      <ul className="max-h-44 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200/80 bg-white dark:divide-zinc-800 dark:border-zinc-700 dark:bg-zinc-900">
                        {preview.map((p) => (
                          <li key={p.number} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
                            <span className="font-medium text-slate-700 dark:text-zinc-200">
                              {p.number}ª de {p.total} · {formatDateBR(p.date)}
                            </span>
                            <span className="font-semibold tabular-nums text-slate-900 dark:text-white">
                              {formatBRL(p.amount)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {showEfetivar && efetivarControl}
                </>
              )}
              {cardKind === 'debito' && (
                <p className="text-xs leading-relaxed text-slate-500 dark:text-zinc-400">
                  À vista no débito: será gerado 1 lançamento de {formatBRL(base)} na data informada, sem parcelas.
                </p>
              )}
            </div>
          )}

          {/* Parcelamento (despesa sem cartão) — o mesmo bloco da compra
              no cartão, com os rótulos adaptados. Na criação, Parcelado
              mostra VOU DIGITAR / total / vezes / parcela inicial / prévia;
              À vista gera 1 lançamento. Na edição de uma parcelada, o bloco
              vem preenchido e quantidade, valor e data valem para aquela
              parcela e as seguintes; as anteriores não mudam. */}
          {showPlainBlock && (
            <div className="space-y-4 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 dark:border-zinc-800 dark:bg-zinc-800/40">
              <h3 className="text-sm font-bold text-slate-800 dark:text-zinc-100">Parcelamento</h3>

              {/* Parcelado / À vista (só na criação) */}
              {!isEditing && (
                <div role="group" aria-label="Parcelado ou à vista" className="grid grid-cols-2 gap-1 rounded-xl border border-slate-200/80 bg-white p-1 dark:border-zinc-700 dark:bg-zinc-900">
                  {(
                    [
                      { id: 'parcelado', label: 'Parcelado' },
                      { id: 'avista', label: 'À vista' },
                    ] as const
                  ).map((opt) => {
                    const active = plainKind === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setPlainKind(opt.id)}
                        aria-pressed={active}
                        className={`relative rounded-lg px-2 py-2 text-sm font-semibold transition active:scale-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                          active ? 'text-accent' : 'text-slate-500 hover:text-slate-700 dark:text-zinc-400 dark:hover:text-zinc-200'
                        }`}
                      >
                        {active && (
                          <motion.span
                            layoutId="tx-plain-kind-pill"
                            className="absolute inset-0 rounded-lg bg-accent-soft ring-1 ring-accent/30"
                            transition={{ type: 'spring', stiffness: 500, damping: 38 }}
                          />
                        )}
                        <span className="relative">{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              {plainActive && (
                <>
                  {/* Vou digitar: total ou parcela */}
                  <div>
                    <span className={labelCls}>Vou digitar</span>
                    <div role="group" aria-label="O que vai digitar" className="grid grid-cols-2 gap-1 rounded-xl border border-slate-200/80 bg-white p-1 dark:border-zinc-700 dark:bg-zinc-900">
                      {(
                        [
                          { id: 'total', label: 'Valor total' },
                          { id: 'parcela', label: 'Valor da parcela' },
                        ] as const
                      ).map((opt) => {
                        const active = valueMode === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => changeValueMode(opt.id)}
                            aria-pressed={active}
                            className={`relative rounded-lg px-2 py-2 text-sm font-semibold transition active:scale-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                              active ? 'text-accent' : 'text-slate-500 hover:text-slate-700 dark:text-zinc-400 dark:hover:text-zinc-200'
                            }`}
                          >
                            {active && (
                              <motion.span
                                layoutId="tx-value-mode-pill"
                                className="absolute inset-0 rounded-lg bg-accent-soft ring-1 ring-accent/30"
                                transition={{ type: 'spring', stiffness: 500, damping: 38 }}
                              />
                            )}
                            <span className="relative">{opt.label}</span>
                          </button>
                        );
                      })}
                    </div>
                    <p className="mt-2 rounded-xl bg-white px-3 py-2.5 text-sm tabular-nums text-slate-700 ring-1 ring-slate-200/70 dark:bg-zinc-900 dark:text-zinc-200 dark:ring-zinc-700">
                      {valueMode === 'total' ? 'Valor da parcela: ' : 'Valor total: '}
                      <strong>{formatBRL(valueMode === 'total' ? plainParcela : plainTotal)}</strong>
                      <span className="text-xs text-slate-400 dark:text-zinc-500"> · calculado automaticamente</span>
                    </p>
                  </div>

                  {/* Em quantas vezes? */}
                  <div>
                    <label htmlFor="tx-installments" className={labelCls}>
                      Em quantas vezes?
                    </label>
                    <input
                      id="tx-installments"
                      type="text"
                      inputMode="numeric"
                      value={installmentsStr}
                      onChange={(e) => setInstallmentsStr(e.target.value.replace(/[^\d]/g, ''))}
                      placeholder="1"
                      className={inputCls}
                    />
                  </div>

                  {/* Parcela atual */}
                  <div>
                    <label htmlFor="tx-first" className={labelCls}>
                      Esta despesa é a parcela número __ de {installmentsN}
                    </label>
                    <input
                      id="tx-first"
                      type="text"
                      inputMode="numeric"
                      value={firstStr}
                      onChange={(e) => setFirstStr(e.target.value.replace(/[^\d]/g, ''))}
                      placeholder="1"
                      className={inputCls}
                    />
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-500 dark:text-zinc-400">
                      Se você comprou em {installmentsN}x e já pagou {firstN - 1}{' '}
                      {firstN - 1 === 1 ? 'parcela' : 'parcelas'}, esta é a {firstN}ª — as próximas serão geradas a
                      partir dela.
                    </p>
                  </div>

                  {/* Prévia das parcelas */}
                  {preview.length > 0 && (
                    <div>
                      <span className={labelCls}>
                        {isEditing ? 'Prévia do novo parcelamento' : 'Prévia das parcelas que serão geradas'}
                      </span>
                      <ul className="max-h-44 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200/80 bg-white dark:divide-zinc-800 dark:border-zinc-700 dark:bg-zinc-900">
                        {preview.map((p) => (
                          <li key={p.number} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
                            <span className="font-medium text-slate-700 dark:text-zinc-200">
                              {p.number}ª de {p.total} · {formatDateBR(p.date)}
                            </span>
                            <span className="font-semibold tabular-nums text-slate-900 dark:text-white">
                              {formatBRL(p.amount)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {showEfetivar && efetivarControl}
                  {isEditing && (
                    <p className="text-xs leading-relaxed text-slate-500 dark:text-zinc-400">
                      Quantidade, valor e data valem para esta parcela e as seguintes; as
                      anteriores não mudam. As demais alterações valem só para esta parcela.
                    </p>
                  )}
                </>
              )}
              {!isEditing && !plainActive && (
                <p className="text-xs leading-relaxed text-slate-500 dark:text-zinc-400">
                  À vista: será gerado 1 lançamento de {formatBRL(base)} na data informada, sem parcelas.
                </p>
              )}
            </div>
          )}

          {/* Repetição */}
          {showRepeat && (
            <div>
              <span className={labelCls}>Repetição</span>
              <div className="flex items-center gap-2">
                <AppSelect
                  label="Repetição"
                  value={repeatMode}
                  onChange={(v) => setRepeatMode(v as 'none' | 'monthly')}
                  options={[
                    { value: 'none', label: 'Não recorrente', icon: <Repeat /> },
                    { value: 'monthly', label: 'Repetir mensalmente por N meses', icon: <Repeat /> },
                  ]}
                  className="flex-1"
                />
                {repeatMode === 'monthly' && (
                  <input
                    type="text"
                    inputMode="numeric"
                    value={repeatStr}
                    onChange={(e) => setRepeatStr(e.target.value.replace(/[^\d]/g, ''))}
                    placeholder="1"
                    aria-label="Quantidade de meses"
                    className={`${inputCls} w-20 text-center`}
                  />
                )}
              </div>
              {repeatMode === 'monthly' && repeatN > 1 && (
                <p className="mt-1.5 text-xs text-slate-500 dark:text-zinc-400">
                  O lançamento se repetirá por {repeatN} meses, a partir desta data.
                </p>
              )}
            </div>
          )}

          {/* Data + Efetivada */}
          <div className="space-y-4 border-t border-slate-100 pt-5 dark:border-zinc-800">
            <div>
              <label htmlFor="tx-date" className={labelCls}>
                {dateLabel}
              </label>
              <input
                id="tx-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className={inputCls}
              />
            </div>
            <Toggle
              checked={efetivada}
              onChange={setEfetivada}
              label="Efetivada"
              hint={
                efetivada
                  ? 'Ligada: o lançamento entra como Pago.'
                  : isEditing && initial.status === 'atrasado'
                    ? 'Desligada: ao salvar, o lançamento continua como Atrasado.'
                    : 'Desligada: o lançamento entra como Pendente.'
              }
            />
          </div>

          {/* Categoria + Subcategoria + Titular */}
          <div className="space-y-4 border-t border-slate-100 pt-5 dark:border-zinc-800">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="tx-category" className={labelCls}>
                  Categoria
                </label>
                <AppSelect
                  id="tx-category"
                  label="Categoria"
                  value={effectiveCategoryId}
                  onChange={setCategoryId}
                  placeholder="Nenhuma categoria"
                  options={visibleCategories.map((c) => {
                    const Icon = categoryIcon(c.icon);
                    return { value: c.id, label: c.name, icon: <Icon /> };
                  })}
                />
              </div>
              <div>
                <label htmlFor="tx-subcategory" className={labelCls}>
                  Subcategoria <span className="normal-case text-slate-400">(opcional)</span>
                </label>
                <input
                  id="tx-subcategory"
                  type="text"
                  value={subcategory}
                  onChange={(e) => setSubcategory(e.target.value)}
                  placeholder="Ex.: Hortifruti, Laticínios"
                  className={inputCls}
                />
              </div>
            </div>
            <div>
              <label htmlFor="tx-owner" className={labelCls}>
                Titular
              </label>
              <AppSelect
                id="tx-owner"
                label="Titular"
                value={owner}
                onChange={(v) => setOwner(v as Owner)}
                options={ownerOptions.map((o) => ({
                  value: o.value,
                  label: o.label,
                  icon: <User />,
                }))}
              />
            </div>
          </div>

          {/* Tags */}
          <div>
            <label htmlFor="tx-tags" className={labelCls}>
              Tags <span className="normal-case text-slate-400">(opcional)</span>
            </label>
            <input
              id="tx-tags"
              type="text"
              value={tagsStr}
              onChange={(e) => setTagsStr(e.target.value)}
              placeholder="mercado, filhos, festa…"
              className={inputCls}
            />
            <p className="mt-1.5 text-xs text-slate-400 dark:text-zinc-500">
              Separadas por vírgula — aparecem na lista de lançamentos.
            </p>
          </div>

          {/* Encargos e Desconto (sem cartão) */}
          {!isCardPurchase && (
            <div className="space-y-3 border-t border-slate-100 pt-5 dark:border-zinc-800">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label htmlFor="tx-charges" className={labelCls}>
                    Encargos <span className="normal-case text-slate-400">(+) </span>
                  </label>
                  <input
                    id="tx-charges"
                    type="text"
                    inputMode="decimal"
                    value={chargesStr}
                    readOnly={calcEnabled}
                    onClick={calcEnabled ? () => setCalcField('charges') : undefined}
                    onChange={(e) => setChargesStr(e.target.value)}
                    placeholder="0,00"
                    title={calcEnabled ? 'Toque para abrir a calculadora' : undefined}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label htmlFor="tx-discount" className={labelCls}>
                    Desconto <span className="normal-case text-slate-400">(−)</span>
                  </label>
                  <input
                    id="tx-discount"
                    type="text"
                    inputMode="decimal"
                    value={discountStr}
                    readOnly={calcEnabled}
                    onClick={calcEnabled ? () => setCalcField('discount') : undefined}
                    onChange={(e) => setDiscountStr(e.target.value)}
                    placeholder="0,00"
                    title={calcEnabled ? 'Toque para abrir a calculadora' : undefined}
                    className={inputCls}
                  />
                </div>
              </div>
              <p className="font-display text-base font-bold tabular-nums text-slate-900 dark:text-white">
                Total: {formatBRL(adjustedTotal)}
                {(chargesVal > 0 || discountVal > 0) && (
                  <span className="ml-2 text-xs font-medium text-slate-400 dark:text-zinc-500">
                    {formatBRL(base)}
                    {chargesVal > 0 ? ` + ${formatBRL(chargesVal)}` : ''}
                    {discountVal > 0 ? ` − ${formatBRL(discountVal)}` : ''}
                  </span>
                )}
              </p>
            </div>
          )}

          {/* Observações */}
          <div>
            <label htmlFor="tx-notes" className={labelCls}>
              Observações <span className="normal-case text-slate-400">(opcional)</span>
            </label>
            <textarea
              id="tx-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={2}
              placeholder="Detalhes do lançamento…"
              className={`${inputCls} resize-none`}
            />
          </div>

          {/* Salvar e continuar + Ignorar nos totais */}
          {!isEditing && (
            <div className="space-y-3 border-t border-slate-100 pt-5 dark:border-zinc-800">
              <Toggle
                checked={saveAndContinue}
                onChange={setSaveAndContinue}
                label="Salvar e continuar"
                hint="Ao salvar, o formulário limpa e fica aberto para o próximo lançamento (mantém tipo e data)."
              />
            </div>
          )}
          <div className={isEditing ? 'border-t border-slate-100 pt-5 dark:border-zinc-800' : ''}>
            <Toggle
              checked={ignored}
              onChange={setIgnored}
              label="Ignorar nos totais"
              hint="O lançamento fica só na lista — fora de receitas, despesas, gráficos e saldo."
            />
          </div>
        </>
      )}

      {/* Ações */}
      <div className="flex justify-end gap-2 pt-1">
        <button
          type="button"
          onClick={onDone}
          className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-600 transition hover:bg-slate-50 active:scale-[0.98] dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
        >
          Cancelar
        </button>
        <button
          type="submit"
          className="rounded-xl bg-accent px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-accent-hover active:scale-[0.98]"
        >
          {isEditing ? 'Salvar alterações' : 'Salvar lançamento'}
        </button>
      </div>

      {/* Calculadora embutida */}
      {calculatorEl}
      </form>

      {/* Pop-up: mudar o Efetivada de uma parcela com seguintes */}
      {statusModalEl}

      {/* Pop-up: reduzir o parcelamento excluindo parcelas futuras */}
      {planReduceModalEl}
    </>
  );
}
