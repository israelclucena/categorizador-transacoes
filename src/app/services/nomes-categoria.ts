import { CategoriaItem } from '../models/category';
import { RegraCategorizacao } from '../models/rule';
import { Categoria, Transacao } from '../models/transaction';

/** Nome que uma categoria já teve -> id dela. */
export type NomesAntigos = Record<string, string>;

/** Dados que apontam para uma categoria pelo nome. */
export interface DadosComCategoria {
  transacoes: Transacao[];
  regras: RegraCategorizacao[];
  metas: Record<string, number>;
}

/** A categoria a que um nome se refere hoje: a que tem esse nome, ou a que já teve. O id das
 * categorias padrão é o nome de fábrica, então elas são achadas mesmo sem registro da renomeação. */
export function encontrarCategoria(nome: Categoria, categorias: CategoriaItem[], antigos: NomesAntigos): CategoriaItem | undefined {
  const minusculo = nome.toLowerCase();
  return (
    categorias.find((item) => item.nome === nome) ??
    categorias.find((item) => item.nome.toLowerCase() === minusculo) ??
    categorias.find((item) => item.id === antigos[nome]) ??
    categorias.find((item) => item.id === nome)
  );
}

/** Troca o nome da categoria na transação e nas suas partes. Sem mudança, devolve a mesma referência. */
export function trocarCategoria(transacao: Transacao, trocar: (nome: Categoria) => Categoria): Transacao {
  const categoria = trocar(transacao.categoria);
  const partes = transacao.partes?.map((parte) => {
    const nova = trocar(parte.categoria);
    return nova === parte.categoria ? parte : { ...parte, categoria: nova };
  });
  const partesMudaram = !!partes?.some((parte, indice) => parte !== transacao.partes![indice]);
  if (categoria === transacao.categoria && !partesMudaram) {
    return transacao;
  }
  return { ...transacao, categoria, ...(partesMudaram && { partes }) };
}

const TROCAS: { [D in keyof DadosComCategoria]: (dados: DadosComCategoria[D], trocar: (nome: Categoria) => Categoria) => DadosComCategoria[D] } = {
  transacoes: (lista, trocar) => lista.map((item) => trocarCategoria(item, trocar)),
  regras: (lista, trocar) =>
    lista.map((regra) => {
      const categoria = trocar(regra.categoria);
      return categoria === regra.categoria ? regra : { ...regra, categoria };
    }),
  // Se o nome novo já tem meta, é ela que fica.
  metas: (metas, trocar) => {
    const entradas = Object.entries(metas).map(([nome, valor]) => [trocar(nome), valor, nome] as const);
    const porUltimoAsQueJaTinhamONome = [...entradas].sort((a, b) => Number(a[0] === a[2]) - Number(b[0] === b[2]));
    return entradas.every(([novo, , nome]) => novo === nome)
      ? metas
      : Object.fromEntries(porUltimoAsQueJaTinhamONome.map(([novo, valor]) => [novo, valor]));
  },
};

/** Troca os nomes de categoria de um dado inteiro. Sem mudança, devolve a mesma referência. */
export function trocarCategorias<D extends keyof DadosComCategoria>(
  dominio: D,
  dados: DadosComCategoria[D],
  trocar: (nome: Categoria) => Categoria,
): DadosComCategoria[D] {
  let mudou = false;
  const novos = TROCAS[dominio](dados, (nome) => {
    const novo = trocar(nome);
    mudou ||= novo !== nome;
    return novo;
  });
  return mudou ? novos : dados;
}
