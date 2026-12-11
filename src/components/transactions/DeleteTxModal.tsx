import { useApp } from '../../store/AppContext';
import { Modal } from '../ui/Modal';

/**
 * Pop-up de exclusão de parcela/receita recorrente, aberto pelo contexto
 * (requestDeleteTx) quando o lançamento faz parte de um grupo com
 * ocorrências seguintes. Os textos seguem o tipo: despesa fala em
 * "parcela", receita em "receita". As anteriores nunca são excluídas.
 */
export function DeleteTxModal() {
  const { pendingDelete, confirmDeleteTx, cancelDeleteTx } = useApp();
  const tx = pendingDelete?.tx;
  const n = pendingDelete?.followingCount ?? 0;
  const isReceita = tx?.type === 'receita';
  return (
    <Modal
      open={pendingDelete !== null}
      onClose={cancelDeleteTx}
      title={isReceita ? 'Excluir receita' : 'Excluir parcela'}
    >
      {tx && (
        <div className="space-y-4">
          <p className="text-sm leading-relaxed text-slate-600 dark:text-zinc-300">
            <strong className="text-slate-800 dark:text-zinc-100">“{tx.description}”</strong>{' '}
            {isReceita
              ? 'faz parte de uma receita recorrente. O que você quer excluir?'
              : 'faz parte de uma compra parcelada. O que você quer excluir?'}
          </p>
          <div className="space-y-2">
            <button
              type="button"
              onClick={() => confirmDeleteTx('only')}
              className="w-full rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-accent-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-accent active:scale-[0.98]"
            >
              {isReceita ? 'Excluir só esta receita' : 'Excluir só esta parcela'}
            </button>
            <button
              type="button"
              onClick={() => confirmDeleteTx('following')}
              className="w-full rounded-xl border border-rose-200 px-4 py-2.5 text-sm font-semibold text-rose-600 transition hover:bg-rose-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 active:scale-[0.98] dark:border-rose-500/40 dark:text-rose-400 dark:hover:bg-rose-500/10"
            >
              Excluir esta e as {n} seguinte{n === 1 ? '' : 's'}
            </button>
            <button
              type="button"
              onClick={cancelDeleteTx}
              className="w-full rounded-xl px-4 py-2.5 text-sm font-semibold text-slate-500 transition hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:text-slate-400 dark:hover:bg-zinc-800"
            >
              Cancelar
            </button>
          </div>
          <p className="text-xs leading-relaxed text-slate-500 dark:text-zinc-400">
            {isReceita
              ? 'As receitas anteriores nunca são excluídas — só esta em diante.'
              : 'As parcelas anteriores nunca são excluídas — só esta em diante.'}
          </p>
        </div>
      )}
    </Modal>
  );
}
