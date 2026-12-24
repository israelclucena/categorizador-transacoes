import { Categoria, Transacao } from '../models/transaction';
import { agruparPorCategoria } from '../services/agrupar-por-categoria';
import { arredondarCentavos, emCentavos } from '../services/centavos';
import { calcularGasto } from '../services/orcamento.service';

/** Uma linha do ano. `valores` acompanha `ResumoAno.meses`: null é mês sem nenhuma transação, e zero é mês
 * com transações, mas nenhuma nesta linha. A média divide só pelos meses com transações. */
export interface LinhaDoAno {
  valores: (number | null)[];
  total: number;
  media: number;
}

export interface CategoriaDoAno extends LinhaDoAno {
  categoria: Categoria;
}

export interface ResumoAno {
  /** Do primeiro ao último mês do ano com transações (aaaa-mm), com os vazios do meio. */
  meses: string[];
  mesesComDado: string[];
  /** Entradas menos saídas de cada categoria, como no resumo por categoria: de onde mais saiu dinheiro
   * para onde mais entrou. */
  categorias: CategoriaDoAno[];
  /** A conta de gasto do orçamento: receita fica de fora e estorno abate. */
  gasto: LinhaDoAno;
  /** Entradas menos saídas, como o total do mês na impressão. */
  saldo: LinhaDoAno;
  /** Mês de maior gasto. null quando não há com o que comparar: um mês só, ou nenhum gasto. */
  maisCaro: { mes: string; valor: number } | null;
}

const somar = (valores: readonly (number | null)[]): number =>
  valores.reduce<number>((soma, valor) => soma + emCentavos(valor ?? 0), 0) / 100;

/** Anos (aaaa) com transações, do mais recente para o mais antigo. */
export function anosComTransacoes(transacoes: readonly Transacao[]): string[] {
  return [...new Set(transacoes.map((transacao) => transacao.data.slice(0, 4)))].sort().reverse();
}

/** Monta o ano mês a mês com as mesmas funções das outras telas. `transacoes` já vem com as divididas
 * abertas em partes (ver `DivisaoService.expandir`). */
export function resumirAno(transacoes: readonly Transacao[], ano: string): ResumoAno {
  const porMes = new Map<string, Transacao[]>();
  for (const transacao of transacoes) {
    if (transacao.data.startsWith(`${ano}-`)) {
      const mes = transacao.data.slice(0, 7);
      porMes.set(mes, [...(porMes.get(mes) ?? []), transacao]);
    }
  }
  const mesesComDado = [...porMes.keys()].sort();
  const meses = Array.from({ length: 12 }, (_, indice) => `${ano}-${String(indice + 1).padStart(2, '0')}`).filter(
    (mes) => mes >= mesesComDado[0] && mes <= mesesComDado[mesesComDado.length - 1],
  );
  const linha = (valorDoMes: (mes: string, doMes: Transacao[]) => number): LinhaDoAno => {
    const valores = meses.map((mes) => {
      const doMes = porMes.get(mes);
      return doMes ? arredondarCentavos(valorDoMes(mes, doMes)) : null;
    });
    const total = somar(valores);
    return { valores, total, media: mesesComDado.length > 0 ? total / mesesComDado.length : 0 };
  };

  const grupos = new Map(
    [...porMes].map(([mes, doMes]) => [mes, new Map(agruparPorCategoria(doMes).map((item) => [item.categoria, item.valor]))]),
  );
  const nomes = new Set([...grupos.values()].flatMap((grupo) => [...grupo.keys()]));
  const categorias = [...nomes]
    .map((categoria) => ({ categoria, ...linha((mes) => grupos.get(mes)!.get(categoria) ?? 0) }))
    .sort((a, b) => a.total - b.total);
  const gasto = linha((_, doMes) => calcularGasto(doMes));
  const maior = Math.max(0, ...gasto.valores.map((valor) => valor ?? 0));
  return {
    meses,
    mesesComDado,
    categorias,
    gasto,
    saldo: linha((_, doMes) => doMes.reduce((soma, transacao) => soma + transacao.valor, 0)),
    maisCaro: mesesComDado.length > 1 && maior > 0 ? { mes: meses[gasto.valores.indexOf(maior)], valor: maior } : null,
  };
}
