export interface CategoriaItem {
  id: string;
  nome: string;
  /** Arquivada some das sugestões/seletores de novas categorizações, mas o histórico (transações/regras) mantém o nome. */
  arquivada: boolean;
}
