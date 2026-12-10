import { TxMonthList } from './TxMonthList';

export function Despesas() {
  return (
    <TxMonthList
      type="despesa"
      title="Despesas"
      subtitle="Saídas do mês"
      addLabel="Adicionar despesa"
      emptyTitle="Nenhuma despesa neste mês"
      emptyDescription="Quando houver saídas, elas aparecem aqui — incluindo as pendentes, com selo. Use a exibição por fatura para agrupar os gastos do cartão pelo mês de vencimento."
      allowGroupByInvoice
    />
  );
}
