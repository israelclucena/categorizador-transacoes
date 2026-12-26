export type SeparadorCsv = ',' | ';' | '\t';

/** Um registro do CSV. Pode ocupar mais de uma linha do arquivo quando um campo entre aspas tem
 * quebra de linha. */
export interface RegistroCsv {
  /** Linha do arquivo onde o registro começa, contando a partir de 1. */
  linha: number;
  campos: string[];
}

/** Divide o CSV em registros conforme a RFC 4180: campo entre aspas pode ter separador, aspas
 * dobradas e quebra de linha. Registros sem conteúdo nenhum (linha em branco ou só separadores)
 * não entram, mas contam na numeração. Aspas fora do lugar são texto comum, como em
 * `Loja "Boa" Centro`. */
export function lerRegistros(conteudo: string, separador: SeparadorCsv): RegistroCsv[] {
  const texto = conteudo.replace(/^\uFEFF/, '');
  const registros: RegistroCsv[] = [];
  let campos: string[] = [];
  let linha = 1;
  let linhaInicial = 1;
  let posicao = 0;
  for (;;) {
    const entreAspas = lerCampoEntreAspas(texto, posicao, separador);
    const fim = entreAspas?.fim ?? fimDoCampoSimples(texto, posicao, separador);
    const bruto = texto.slice(posicao, fim);
    campos.push((entreAspas?.valor ?? bruto).trim());
    linha += bruto.split('\n').length - 1;
    posicao = fim + 1;
    if (texto[fim] === separador) {
      continue;
    }
    if (campos.some((campo) => campo !== '')) {
      registros.push({ linha: linhaInicial, campos });
    }
    if (fim >= texto.length) {
      return registros;
    }
    campos = [];
    linha++;
    linhaInicial = linha;
  }
}

function fimDoCampoSimples(texto: string, inicio: number, separador: SeparadorCsv): number {
  let fim = inicio;
  while (fim < texto.length && texto[fim] !== separador && texto[fim] !== '\n') {
    fim++;
  }
  return fim;
}

/** null quando o campo não está entre aspas ou as aspas não fecham direito. */
function lerCampoEntreAspas(
  texto: string,
  inicio: number,
  separador: SeparadorCsv,
): { valor: string; fim: number } | null {
  const emBranco = (letra: string) => letra === ' ' || (letra === '\t' && separador !== '\t');
  let abre = inicio;
  while (emBranco(texto[abre])) {
    abre++;
  }
  if (texto[abre] !== '"') {
    return null;
  }
  let fecha = texto.indexOf('"', abre + 1);
  while (fecha !== -1 && texto[fecha + 1] === '"') {
    fecha = texto.indexOf('"', fecha + 2);
  }
  if (fecha === -1) {
    return null;
  }
  let fim = fecha + 1;
  while (emBranco(texto[fim]) || texto[fim] === '\r') {
    fim++;
  }
  if (fim < texto.length && texto[fim] !== separador && texto[fim] !== '\n') {
    return null;
  }
  const valor = texto.slice(abre + 1, fecha);
  // Aspas esquecidas abertas só fecham nas aspas de uma linha seguinte. Juntar as duas linhas
  // misturaria a data de uma transação com o valor de outra.
  const comecoDeTransacao = `\\n\\s*"?\\d{1,4}[-/.]\\d{1,2}[-/.]\\d{1,4}"?\\s*${separador}`;
  if (valor.includes('\n') && new RegExp(comecoDeTransacao).test(valor)) {
    return null;
  }
  return { valor: valor.replace(/""/g, '"'), fim };
}
