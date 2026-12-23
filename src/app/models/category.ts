import { CATEGORIAS } from './transaction';

export interface CategoriaItem {
  id: string;
  nome: string;
  /** Arquivada some das sugestões/seletores de novas categorizações, mas o histórico (transações/regras) mantém o nome. */
  arquivada: boolean;
}

/** Lista de fábrica, usada enquanto não há nenhuma categoria salva. */
export function categoriasPadrao(): CategoriaItem[] {
  return CATEGORIAS.map((nome) => ({ id: nome, nome, arquivada: false }));
}
