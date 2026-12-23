const LINHA_DE_SALDO = new RegExp(
  '^(?:' +
    's a l d o' +
    '|saldo(?: (?:anterior|inicial|final|atual|total|parcial|diario|disponivel|bloqueado|contabilistico|do dia|em conta|do periodo))*' +
    '(?: (?:em |de )?\\d{1,2}[-/.]\\d{1,2}(?:[-/.]\\d{2,4})?)?' +
    '|(?:opening|closing) balance' +
    '|balance (?:brought|carried) forward' +
    ')$',
);

/** Motivo para deixar de fora a linha que só informa o saldo da conta. Compara a descrição inteira:
 * "Saldo de férias" é um lançamento como outro qualquer. */
export const MOTIVO_LINHA_DE_SALDO = 'linha de saldo do extrato, não é uma transação';

export function ehLinhaDeSaldo(descricao: string): boolean {
  const texto = descricao
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[\s:]+/g, ' ')
    .trim();
  return LINHA_DE_SALDO.test(texto);
}
