import type { Idioma } from './idioma';

/** Textos do resumo do ano. Ficam fora de `textos.pt.ts` e `textos.en.ts` para só serem baixados com ele:
 * aqueles pesam na abertura do app. */
const PT = {
  rotulo: 'Resumo do ano',
  voltar: 'Voltar',
  imprimir: 'Imprimir o ano',
  ano: 'Ano',
  titulo: (ano: string) => `Resumo de ${ano}`,
  gastoNoAno: 'Gasto no ano',
  media: (valor: string, meses: number) => `Média de ${valor} por mês, contando só os ${meses} meses com transações.`,
  maisCaro: (mes: string, valor: string) => `Mês mais caro: ${mes}, com ${valor}.`,
  umMes: (mes: string) => `Só ${mes} tem transações nesse ano. A média e o mês mais caro aparecem a partir de dois meses.`,
  porMes: 'Categorias mês a mês',
  explicacao:
    'Valores em reais. O gasto é a conta do orçamento: receita fica de fora e estorno abate. O saldo é o que entrou menos o que saiu.',
  gasto: 'Gasto',
  saldo: 'Saldo',
  mediaPorMes: 'Média',
  seloMaisCaro: 'mais caro',
  semDados: 'sem dados',
  mediaDaLinha: (valor: string) => `média ${valor}`,
  vazio: 'Nenhuma transação para resumir',
  vazioTexto: 'Importe o extrato de um ou mais meses para ver o ano lado a lado.',
  irImportar: 'Voltar e importar',
};

const EN: typeof PT = {
  rotulo: 'Year summary',
  voltar: 'Back',
  imprimir: 'Print the year',
  ano: 'Year',
  titulo: (ano) => `${ano} summary`,
  gastoNoAno: 'Total spending',
  media: (valor, meses) => `${valor} a month on average, counting only the ${meses} months with transactions.`,
  maisCaro: (mes, valor) => `Highest month: ${mes}, at ${valor}.`,
  umMes: (mes) => `Only ${mes} has transactions in that year. The average and the highest month show up from two months on.`,
  porMes: 'Categories month by month',
  explicacao:
    'Amounts in Brazilian reais. Spending works as in the budget: income is left out and refunds are taken off. The balance is money in minus money out.',
  gasto: 'Spending',
  saldo: 'Balance',
  mediaPorMes: 'Average',
  seloMaisCaro: 'highest',
  semDados: 'no data',
  mediaDaLinha: (valor) => `average ${valor}`,
  vazio: 'No transactions to summarize',
  vazioTexto: 'Import a statement covering one or more months to see the year side by side.',
  irImportar: 'Go back and import',
};

export const TEXTOS_ANO: Record<Idioma, typeof PT> = { pt: PT, en: EN };
