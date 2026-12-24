import type { Idioma } from './idioma';

/** Textos do resumo do mês para impressão. Ficam fora de `textos.pt.ts` e `textos.en.ts` para só serem baixados com ele:
 * aqueles pesam na abertura do app. */
const PT = {
  rotulo: 'Resumo mensal para impressão',
  voltar: 'Voltar',
  imprimir: 'Imprimir',
  titulo: 'Resumo do mês',
  semTransacoes: 'Sem transações importadas',
  totalDoMes: 'Total do mês',
  totalPorCategoria: 'Total por categoria',
  porCategoria: 'Por categoria',
  nenhumaNoMes: 'Nenhuma transação neste mês.',
  comparado: 'Comparado ao mês anterior',
  semAnterior: (anterior: string, atual: string) => `Sem transações em ${anterior} para comparar com ${atual}.`,
  maioresAltas: 'Maiores altas',
  maioresQuedas: 'Maiores quedas',
  novaNesteMes: 'nova neste mês',
  nova: 'nova',
  atual: 'Atual',
  anterior: 'Anterior',
  diferenca: 'Diferença',
  sinal: 'Sinal',
  sinais: { subiu: 'subiu', caiu: 'caiu', estavel: 'estável' },
  maioresGastosDoMes: 'Maiores gastos do mês',
  maioresGastos: 'Maiores gastos',
  nenhumGasto: 'Nenhum gasto neste mês.',
  graficoVazio: 'Gráfico de barras por categoria: nenhuma transação neste mês.',
  grafico: (partes: string) => `Gráfico de barras por categoria, do maior para o menor. ${partes}.`,
  graficoItem: (categoria: string, valor: string, percentual: string) =>
    `${categoria}: ${valor} (${percentual} por cento do mês)`,
};

const EN: typeof PT = {
  rotulo: 'Printable monthly summary',
  voltar: 'Back',
  imprimir: 'Print',
  titulo: 'Monthly summary',
  semTransacoes: 'No imported transactions',
  totalDoMes: 'Total for the month',
  totalPorCategoria: 'Total by category',
  porCategoria: 'By category',
  nenhumaNoMes: 'No transactions this month.',
  comparado: 'Compared with the previous month',
  semAnterior: (anterior, atual) => `No transactions in ${anterior} to compare with ${atual}.`,
  maioresAltas: 'Biggest increases',
  maioresQuedas: 'Biggest decreases',
  novaNesteMes: 'new this month',
  nova: 'new',
  atual: 'Current',
  anterior: 'Previous',
  diferenca: 'Difference',
  sinal: 'Trend',
  sinais: { subiu: 'up', caiu: 'down', estavel: 'unchanged' },
  maioresGastosDoMes: 'Biggest expenses of the month',
  maioresGastos: 'Biggest expenses',
  nenhumGasto: 'No spending this month.',
  graficoVazio: 'Bar chart by category: no transactions this month.',
  grafico: (partes) => `Bar chart by category, largest to smallest. ${partes}.`,
  graficoItem: (categoria, valor, percentual) => `${categoria}: ${valor} (${percentual} percent of the month)`,
};

export const TEXTOS_IMPRESSAO: Record<Idioma, typeof PT> = { pt: PT, en: EN };
