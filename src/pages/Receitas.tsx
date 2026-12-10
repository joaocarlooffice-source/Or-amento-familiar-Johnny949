import { TxMonthList } from './TxMonthList';

export function Receitas() {
  return (
    <TxMonthList
      type="receita"
      title="Receitas"
      subtitle="Entradas do mês"
      addLabel="Adicionar receita"
      emptyTitle="Nenhuma receita neste mês"
      emptyDescription="Quando houver entradas, elas aparecem aqui — incluindo as pendentes, com selo."
    />
  );
}
