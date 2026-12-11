import { useMemo } from 'react';
import { useApp } from '../store/AppContext';
import { categoryDetail } from '../lib/category-detail';
import { formatBRL, formatDateBR } from '../lib/format';
import { MONTHS_PT, type Transaction } from '../types';
import { Modal } from './ui/Modal';
import { Money } from './ui/Money';
import { StatusBadge } from './ui/Badge';
import { categoryIcon } from '../lib/icons';

/**
 * Modal "Detalhes da categoria": linhas explicadas + lançamentos do mês.
 *
 * As linhas vêm de categoryDetail (lib/category-detail.ts) — cálculo puro,
 * sem inventar valores. Pendentes aparecem separados e não entram nas
 * médias nem na projeção.
 */
export function CategoryDetail({
  open,
  onClose,
  categoryId,
  year,
  month,
}: {
  open: boolean;
  onClose: () => void;
  /** Um id ou os ids de um grupo de mesmo nome (o detalhe soma todos). */
  categoryId: string | string[] | null;
  year: number;
  month: number;
}) {
  const { state, setEditingTx } = useApp();
  const detail = useMemo(
    () => (open && categoryId ? categoryDetail(state, categoryId, year, month) : null),
    [open, categoryId, state, year, month],
  );
  const firstId = Array.isArray(categoryId) ? categoryId[0] : categoryId;
  const cat = firstId ? state.categories.find((c) => c.id === firstId) : undefined;
  const Icon = categoryIcon(cat?.icon ?? 'Tag');
  const maiorLabel = detail?.isReceita ? 'Maior receita do mês' : 'Maior despesa do mês';

  /** Abre a edição do lançamento (o mesmo modal de Lançamentos) e fecha este modal. */
  const openTx = (tx: Transaction) => {
    onClose();
    setEditingTx(tx);
  };

  return (
    <Modal open={open} onClose={onClose} title="Detalhes da categoria">
      {!detail ? (
        <p className="py-3 text-sm text-slate-500 dark:text-slate-400">Nenhuma categoria selecionada.</p>
      ) : (
        <div className="space-y-5">
          <div className="flex items-center gap-3">
            <span
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full"
              style={{ backgroundColor: `${cat?.color ?? '#94a3b8'}22`, color: cat?.color ?? '#94a3b8' }}
            >
              <Icon className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <p className="line-clamp-2 break-words text-base font-bold text-slate-900 dark:text-white">{detail.categoryName}</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {MONTHS_PT[month - 1]} de {year}
              </p>
            </div>
          </div>

          <dl className="space-y-2 rounded-2xl bg-slate-50 p-4 text-sm dark:bg-zinc-800/70">
            <div className="flex items-baseline justify-between gap-2">
              <dt className="text-slate-600 dark:text-zinc-300">
                Total realizado no mês
                <span className="block text-[11px] text-slate-400">só lançamentos efetivados (pagos)</span>
              </dt>
              <dd className="shrink-0 font-semibold tabular-nums text-slate-900 dark:text-white">
                <Money value={detail.realizado} />
              </dd>
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <dt className="text-slate-600 dark:text-zinc-300">
                Valores pendentes no mês
                <span className="block text-[11px] text-slate-400">
                  {detail.pendentesCount} {detail.pendentesCount === 1 ? 'lançamento' : 'lançamentos'} — não entram nas médias nem na projeção
                </span>
              </dt>
              <dd className="shrink-0 font-semibold tabular-nums text-amber-600 dark:text-amber-400">
                <Money value={detail.pendentes} />
              </dd>
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <dt className="text-slate-600 dark:text-zinc-300">
                Total realizado no ano
                <span className="block text-[11px] text-slate-400">só efetivados, de janeiro a dezembro</span>
              </dt>
              <dd className="shrink-0 font-semibold tabular-nums text-slate-900 dark:text-white">
                <Money value={detail.totalAno} />
              </dd>
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <dt className="text-slate-600 dark:text-zinc-300">
                Média diária realizada
                <span className="block text-[11px] text-slate-400">
                  realizado ÷ {detail.diasDecorridos} {detail.diasDecorridos === 1 ? 'dia decorrido' : 'dias decorridos'}
                </span>
              </dt>
              <dd className="shrink-0 font-semibold tabular-nums text-slate-900 dark:text-white">
                <Money value={detail.mediaDiaria} />
              </dd>
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <dt className="text-slate-600 dark:text-zinc-300">
                Projeção até o fim do mês
                <span className="block text-[11px] text-slate-400">
                  média diária × {detail.diasRestantes} {detail.diasRestantes === 1 ? 'dia restante' : 'dias restantes'} — sem pendências
                </span>
              </dt>
              <dd className="shrink-0 font-semibold tabular-nums text-slate-900 dark:text-white">
                <Money value={detail.projecao} />
              </dd>
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <dt className="text-slate-600 dark:text-zinc-300">{maiorLabel}</dt>
              <dd className="shrink-0 text-right font-semibold tabular-nums text-slate-900 dark:text-white">
                {detail.maior ? (
                  <>
                    <Money value={detail.maior.amount} />
                    <span className="block max-w-[12rem] line-clamp-2 break-words text-[11px] font-normal text-slate-400">
                      {detail.maior.description} · {formatDateBR(detail.maior.date)}
                    </span>
                  </>
                ) : (
                  '—'
                )}
              </dd>
            </div>
          </dl>

          <section>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Lançamentos no mês ({detail.txs.length})
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Toque num lançamento para editar.
            </p>
            {detail.txs.length === 0 ? (
              <p className="py-3 text-sm text-slate-500 dark:text-slate-400">
                Nenhum lançamento desta categoria neste mês.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-zinc-800">
                {detail.txs.map((tx) => (
                  <li key={tx.id}>
                    <button
                      type="button"
                      onClick={() => openTx(tx)}
                      aria-label={`Editar "${tx.description}"`}
                      title="Toque para editar este lançamento"
                      className="flex w-full cursor-pointer items-center gap-3 rounded-xl px-2 py-2.5 text-left transition hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent active:scale-[0.99] dark:hover:bg-zinc-800/70"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="line-clamp-2 break-words text-sm font-medium text-slate-900 dark:text-white">
                          {tx.description}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {formatDateBR(tx.date)}
                          {tx.recurring?.installmentNumber && tx.recurring?.installmentsTotal
                            ? ` · Parcela ${tx.recurring.installmentNumber} de ${tx.recurring.installmentsTotal}`
                            : ''}
                        </p>
                      </div>
                      <StatusBadge status={tx.status} />
                      <span
                        className={`shrink-0 text-sm font-bold tabular-nums ${
                          detail.isReceita
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {formatBRL(tx.amount)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </Modal>
  );
}
