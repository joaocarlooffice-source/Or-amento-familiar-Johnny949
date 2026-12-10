import type { AppState, Category, Transaction } from '../types/index.js';
import { monthTransactions } from './calc.js';

/**
 * Detalhe de uma categoria num mês (modal "Detalhes da categoria").
 *
 * Regras (todas documentadas aqui; nada é inventado):
 * - Só entram lançamentos NÃO ignorados da categoria, no mês (ou no ano,
 *   para o total anual). Transferências nunca têm categoria de
 *   receita/despesa e ficam de fora por construção.
 * - "Realizado" = só status pago (efetivado). "Pendentes" = pendente ou
 *   atrasado: aparecem como linha própria e NÃO entram nas médias nem
 *   na projeção — a projeção estima o que ainda vai ser gasto/recebido
 *   com base no que já foi efetivado.
 * - Média diária = total realizado ÷ dias decorridos do mês.
 * - Projeção até o fim do mês = média diária × dias restantes.
 * - Dias decorridos/restantes dependem do mês exibido em relação a hoje:
 *   mês atual → decorridos = dia de hoje, restantes = dias do mês − hoje;
 *   mês passado → decorridos = todos os dias do mês, restantes = 0;
 *   mês futuro → decorridos = 0, restantes = todos os dias do mês
 *   (média e projeção ficam em 0: ainda não há realizado).
 * - "Maior" = o maior lançamento da categoria no mês (despesa ou receita,
 *   conforme o tipo da categoria).
 * - Categorias duplicadas com o mesmo nome (ex.: "Educação" em vários ids)
 *   somam num só grupo na lista "Por categoria" (ver groupTxByCategoryName)
 *   e o detalhe aceita vários ids — as contas somam todas as categorias do
 *   grupo, para o número do modal bater com o da linha clicada.
 *
 * Funções puras, testáveis sem React
 * (ver src/lib/__tests__/category-detail.test.ts).
 */

export interface CategoryDetail {
  /** Id representativo (o primeiro); os demais vão em `categoryIds`. */
  categoryId: string;
  /** Todos os ids do grupo (um só quando não há duplicata). */
  categoryIds: string[];
  categoryName: string;
  /** true quando a categoria é de receita (o "maior" é a maior receita). */
  isReceita: boolean;
  year: number;
  month: number;
  /** Total efetivado no mês (só status pago). */
  realizado: number;
  realizadoCount: number;
  /** Total pendente no mês (pendente + atrasado). Não entra nas médias. */
  pendentes: number;
  pendentesCount: number;
  /** Total efetivado no ano inteiro (jan..dez), só status pago. */
  totalAno: number;
  diasNoMes: number;
  diasDecorridos: number;
  diasRestantes: number;
  /** realizado ÷ dias decorridos (0 se o mês ainda não começou). */
  mediaDiaria: number;
  /** mediaDiaria × dias restantes (0 se não há dias restantes). */
  projecao: number;
  /** Maior lançamento da categoria no mês, ou null sem lançamentos. */
  maior: Transaction | null;
  /** Lançamentos da categoria no mês (não ignorados), mais recentes primeiro. */
  txs: Transaction[];
}

function daysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

/** Grupo de categorias com o mesmo nome (categorias duplicadas somam num só grupo). */
export interface CategoryGroup {
  name: string;
  total: number;
  /** Ids de todas as categorias do grupo (o detalhe soma todas). */
  categoryIds: string[];
  /** Cor/ícone da categoria de maior total do grupo. */
  color: string;
  icon: string;
}

/**
 * Agrupa lançamentos por NOME da categoria (não por id): o app tem
 * categorias duplicadas com o mesmo nome (ex.: "Educação" em 3 ids) e
 * agrupar por id mostrava o mesmo nome várias vezes na lista "Por
 * categoria", com os percentuais divididos. Recebe os lançamentos já
 * filtrados (mês e tipo) e devolve os grupos por total decrescente.
 */
export function groupTxByCategoryName(
  txs: Transaction[],
  categories: Category[],
): CategoryGroup[] {
  const catById = new Map(categories.map((c) => [c.id, c]));
  const perId = new Map<string, number>();
  const groups = new Map<string, CategoryGroup>();
  for (const t of txs) {
    const cat = catById.get(t.categoryId);
    const name = cat?.name ?? 'Sem categoria';
    const g = groups.get(name) ?? {
      name,
      total: 0,
      categoryIds: [],
      color: '#94a3b8',
      icon: 'Tag',
    };
    g.total += t.amount;
    if (!g.categoryIds.includes(t.categoryId)) g.categoryIds.push(t.categoryId);
    groups.set(name, g);
    perId.set(t.categoryId, (perId.get(t.categoryId) ?? 0) + t.amount);
  }
  // Cor/ícone do grupo: os da categoria de maior total dentro dele.
  for (const g of groups.values()) {
    let bestId = g.categoryIds[0];
    for (const id of g.categoryIds) {
      if ((perId.get(id) ?? 0) > (perId.get(bestId ?? '') ?? 0)) bestId = id;
    }
    const best = bestId ? catById.get(bestId) : undefined;
    g.color = best?.color ?? '#94a3b8';
    g.icon = best?.icon ?? 'Tag';
  }
  return [...groups.values()].sort((a, b) => b.total - a.total);
}

export function categoryDetail(
  state: AppState,
  categoryId: string | string[],
  year: number,
  month: number,
  today: Date = new Date(),
): CategoryDetail {
  const ids = Array.isArray(categoryId) ? categoryId : [categoryId];
  const cat = state.categories.find((c) => c.id === ids[0]);
  const isReceita = cat?.kind === 'receita';
  const txs = monthTransactions(state, year, month)
    .filter((t) => ids.includes(t.categoryId) && !t.ignored)
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));

  const pagos = txs.filter((t) => t.status === 'pago');
  const pendentes = txs.filter((t) => t.status !== 'pago');
  const realizado = pagos.reduce((s, t) => s + t.amount, 0);
  const pendentesTotal = pendentes.reduce((s, t) => s + t.amount, 0);

  const totalAno = state.transactions
    .filter((t) => {
      if (!ids.includes(t.categoryId) || t.ignored || t.status !== 'pago') return false;
      const [y] = t.date.split('-').map(Number);
      return y === year;
    })
    .reduce((s, t) => s + t.amount, 0);

  const diasNoMes = daysInMonth(year, month);
  const todayYear = today.getFullYear();
  const todayMonth = today.getMonth() + 1;
  let diasDecorridos: number;
  let diasRestantes: number;
  if (year < todayYear || (year === todayYear && month < todayMonth)) {
    diasDecorridos = diasNoMes;
    diasRestantes = 0;
  } else if (year === todayYear && month === todayMonth) {
    diasDecorridos = today.getDate();
    diasRestantes = diasNoMes - today.getDate();
  } else {
    diasDecorridos = 0;
    diasRestantes = diasNoMes;
  }

  const mediaDiaria = diasDecorridos > 0 ? realizado / diasDecorridos : 0;
  const projecao = mediaDiaria * diasRestantes;
  const maior = txs.length > 0 ? txs.reduce((m, t) => (t.amount > m.amount ? t : m), txs[0]) : null;

  return {
    categoryId: ids[0] ?? '',
    categoryIds: ids,
    categoryName: cat?.name ?? 'Sem categoria',
    isReceita,
    year,
    month,
    realizado,
    realizadoCount: pagos.length,
    pendentes: pendentesTotal,
    pendentesCount: pendentes.length,
    totalAno,
    diasNoMes,
    diasDecorridos,
    diasRestantes,
    mediaDiaria,
    projecao,
    maior,
    txs,
  };
}
