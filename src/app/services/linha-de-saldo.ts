const LINHA_DE_SALDO = new RegExp(
  '^(?:' +
    's a l d o' +
    '|saldo(?: (?:anterior|inicial|final|atual|total|parcial|diario|disponivel|bloqueado|contabilistico|do dia|em conta|do periodo))*' +
    '(?: (?:em |de )?\\d{1,2}[-/.]\\d{1,2}(?:[-/.]\\d{2,4})?)?' +
    '|(?:opening|closing) balance' +
    '|balance (?:brought|carried) forward' +
    ')$',
);

/** Linha que só informa o saldo da conta. Compara a descrição inteira: "Saldo de férias" é um lançamento
 * como outro qualquer. */
export function ehLinhaDeSaldo(descricao: string): boolean {
  const texto = descricao
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[\s:]+/g, ' ')
    .trim();
  return LINHA_DE_SALDO.test(texto);
}
