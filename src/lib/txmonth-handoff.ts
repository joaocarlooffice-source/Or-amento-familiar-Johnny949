/**
 * Handoff do filtro inicial de Receitas/Despesas (TxMonthList).
 *
 * Por que existe: o Dashboard navega com `setPage('despesas')`, que só
 * troca a página — não há estado compartilhado de filtros (não mexemos
 * em AppContext/App.tsx). O botão "Verificar" do alerta de pendentes
 * grava aqui o filtro desejado (status + mês) e a página de destino o
 * consome UMA vez, na montagem, e apaga a chave.
 *
 * Limitação documentada: só vale na montagem da página. Se o usuário já
 * estiver em Despesas/Receitas quando o botão for tocado, a página não
 * remonta e o filtro fica guardado até a próxima montagem (a chave é
 * apagada só quando lida). O mês gravado também só é aplicado se a
 * página ainda não tiver sido montada naquele mês.
 */

export interface TxMonthInitial {
  status?: 'pago' | 'pendente' | 'atrasado' | 'nao-pagas';
  year?: number;
  month?: number;
}

export const TXMONTH_INITIAL_KEY = 'orcamento-familiar:txmonth-initial-v1';

export function setTxMonthInitial(initial: TxMonthInitial): void {
  try {
    localStorage.setItem(TXMONTH_INITIAL_KEY, JSON.stringify(initial));
  } catch {
    // armazenamento indisponível — a navegação segue sem o filtro
  }
}

/** Lê e apaga o filtro inicial (consumo único, na montagem). */
export function consumeTxMonthInitial(): TxMonthInitial | null {
  try {
    const raw = localStorage.getItem(TXMONTH_INITIAL_KEY);
    if (!raw) return null;
    localStorage.removeItem(TXMONTH_INITIAL_KEY);
    const parsed = JSON.parse(raw) as TxMonthInitial;
    if (typeof parsed !== 'object' || parsed === null) return null;
    return parsed;
  } catch {
    return null;
  }
}
