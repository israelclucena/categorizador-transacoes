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

/** Uma fatia de uma transação dividida: tem categoria própria e uma parte do valor original.
 * A soma das `valor` de todas as partes de uma transação tem que fechar exatamente com o
 * `valor` da transação (ver DivisaoService.validar). */
export interface ParteTransacao {
  id: string;
  categoria: Categoria;
  valor: number;
}

export interface Transacao {
  id: string;
  data: string;
  descricao: string;
  valor: number;
  categoria: Categoria;
  categoriaCorrigida: boolean;
  /** Identificador da transação (FITID) quando importada de um extrato OFX. Usado por DuplicatasService para pegar reimportação mesmo com a descrição levemente diferente. */
  identificador?: string;
  /** Só quando veio de um CSV exportado pelo app: identificador da transação de onde a linha saiu.
   * Fica separado do anterior porque as partes de uma dividida trazem todas o mesmo. */
  identificadorOriginal?: string;
  /** Id da importação que a trouxe (ver `Importacao`). Ausente no que entrou antes de o histórico existir. */
  importacao?: string;
  /** Ids das outras importações cujo arquivo também a trazia, e que a pularam por já estar na lista. Pode
   * citar uma importação desfeita, que não conta mais. Ausente no que foi salvo antes de o campo existir. */
  tambemEm?: string[];
  /** Presente quando a transação foi dividida (DivisaoService) em 2 a 5 partes que somam `valor`.
   * A linha original continua na tabela (marcada "dividida"); `categoria`/`categoriaCorrigida` da
   * transação ficam congeladas no valor de antes da divisão e não são usadas enquanto `partes`
   * existir -- quem conta pra resumo, gráfico, metas, evolução e exportação é cada parte (ver
   * DivisaoService.expandir). Desfazer a divisão remove este campo e volta a transação ao normal. */
  partes?: ParteTransacao[];
  /** Etiquetas livres (ex.: "viagem", "reembolsável") criadas pelo usuário na própria linha.
   * Ausente ou [] = sem etiqueta; opcional para dado salvo antes deste campo existir continuar válido. */
  etiquetas?: string[];
  /** Nota curta digitada na própria linha. Ausente ou '' = sem nota. */
  nota?: string;
}
