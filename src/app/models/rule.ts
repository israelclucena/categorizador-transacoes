import { Categoria } from './transaction';

export interface RegraCategorizacao {
  id: string;
  /** Texto a procurar na descrição da transação (contains, case-insensitive). */
  padrao: string;
  categoria: Categoria;
}
