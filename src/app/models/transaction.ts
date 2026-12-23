/** Categorias padrão usadas para semear a lista editável (ver CategoriesService) e os atalhos de categorização automática. */
export const CATEGORIAS = [
  'Alimentação',
  'Transporte',
  'Moradia',
  'Lazer',
  'Saúde',
  'Salário',
  'Outros',
] as const;

/**
 * Nome de uma categoria. Era um union literal fixo; agora é texto livre
 * porque o usuário pode criar e renomear categorias (CategoriesService).
 * As categorias padrão acima continuam valendo como seed.
 */
export type Categoria = string;

export interface Transacao {
  id: string;
  data: string;
  descricao: string;
  valor: number;
  categoria: Categoria;
  categoriaCorrigida: boolean;
  /** Identificador da transação (FITID) quando importada de um extrato OFX; ausente para CSV.
   * Usado por DuplicatasService para pegar reimportação mesmo com a descrição levemente diferente. */
  identificador?: string;
}
