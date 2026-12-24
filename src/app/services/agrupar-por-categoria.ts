import { Categoria, Transacao } from '../models/transaction';

/** Agrupa transações por categoria: total, quantidade, percentual do total absoluto do grupo e largura da
 * barra (0-100, relativa à maior categoria do grupo) -- maior valor absoluto primeiro. */
export function agruparPorCategoria(
  transacoes: readonly Transacao[],
): Array<{ categoria: Categoria; valor: number; quantidade: number; percentual: number; largura: number }> {
  const totais = new Map<Categoria, { valor: number; quantidade: number }>();
  for (const transacao of transacoes) {
    const atual = totais.get(transacao.categoria) ?? { valor: 0, quantidade: 0 };
    totais.set(transacao.categoria, { valor: atual.valor + transacao.valor, quantidade: atual.quantidade + 1 });
  }
  const somaAbsoluta = [...totais.values()].reduce((soma, item) => soma + Math.abs(item.valor), 0);
  const maiorAbsoluto = [...totais.values()].reduce((maior, item) => Math.max(maior, Math.abs(item.valor)), 0);
  return [...totais.entries()]
    .sort((a, b) => Math.abs(b[1].valor) - Math.abs(a[1].valor))
    .map(([categoria, { valor, quantidade }]) => ({
      categoria,
      valor,
      quantidade,
      percentual: somaAbsoluta > 0 ? (Math.abs(valor) / somaAbsoluta) * 100 : 0,
      largura: maiorAbsoluto > 0 ? (Math.abs(valor) / maiorAbsoluto) * 100 : 0,
    }));
}
