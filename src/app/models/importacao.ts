/** Um arquivo importado. Cada transação que veio dele guarda o `id` em `Transacao.importacao`, e a que ele
 * trazia repetida, em `Transacao.tambemEm`: quantas entraram e quantas foram alteradas sai da própria lista, nunca de uma contagem guardada à parte. */
export interface Importacao {
  id: string;
  /** Data e hora em ISO (UTC). */
  momento: string;
  /** Nome do arquivo; vazio quando não se sabe. */
  arquivo: string;
  /** Linhas que não entraram porque já estavam na lista. */
  puladas: number;
}
