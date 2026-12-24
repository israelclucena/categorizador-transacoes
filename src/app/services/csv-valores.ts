import { t } from '../idioma/idioma';

export type SeparadorDecimal = ',' | '.';

/** Resultado de ler uma célula: o valor, ou o motivo de ela não ter sido entendida. O motivo é uma função
 * para sair no idioma da tela na hora de mostrar. */
export type Lido<T> = { valor: T } | { motivo: () => string };

const DATA_ISO = /^(\d{4})-(\d{2})-(\d{2})(?:[ T]\d{2}:\d{2}(?::\d{2})?)?$/;
const DATA_DIA_PRIMEIRO = /^(\d{1,2})([/.-])(\d{1,2})\2(\d{4})(?: \d{2}:\d{2}(?::\d{2})?)?$/;

const MOEDA = /^(?:R\$|US\$|€|\$|£|BRL|EUR|USD|GBP)\s*|\s*(?:R\$|€|\$|£|BRL|EUR|USD|GBP)$/i;
const ESPACOS = /[\s\u00a0\u2007\u2009\u202f]+/g;

function encurtar(texto: string): string {
  const curto = texto.replace(ESPACOS, ' ');
  return curto.length > 40 ? `${curto.slice(0, 40)}…` : curto;
}

function dataExiste(ano: number, mes: number, dia: number): boolean {
  const data = new Date(Date.UTC(ano, mes - 1, dia));
  return data.getUTCMonth() === mes - 1 && data.getUTCDate() === dia;
}

/** Diz se a coluna traz o mês antes do dia (01/15/2026): alguma data só existe lida assim e
 * nenhuma só existe com o dia primeiro. */
export function colunaTrazMesPrimeiro(textos: string[]): boolean {
  let mesPrimeiro = false;
  for (const texto of textos) {
    const partes = DATA_DIA_PRIMEIRO.exec(texto);
    if (!partes) {
      continue;
    }
    if (Number(partes[1]) > 12) {
      return false;
    }
    mesPrimeiro ||= Number(partes[3]) > 12 && Number(partes[3]) <= 31;
  }
  return mesPrimeiro;
}

/** aaaa-mm-dd ou dia/mês/ano (com `/`, `-` ou `.`), com hora opcional -> aaaa-mm-dd. */
export function lerData(texto: string, mesPrimeiro: boolean): Lido<string> {
  if (texto === '') {
    return { motivo: () => t().motivos.dataVazia };
  }
  const iso = DATA_ISO.exec(texto);
  const diaPrimeiro = DATA_DIA_PRIMEIRO.exec(texto);
  if (!iso && !diaPrimeiro) {
    return { motivo: () => t().motivos.dataNaoReconhecida(encurtar(texto)) };
  }
  if (diaPrimeiro && mesPrimeiro) {
    return { motivo: () => t().motivos.dataAmbigua(encurtar(texto)) };
  }
  const [ano, mes, dia] = iso
    ? [iso[1], iso[2], iso[3]]
    : [diaPrimeiro![4], diaPrimeiro![3].padStart(2, '0'), diaPrimeiro![1].padStart(2, '0')];
  if (!dataExiste(Number(ano), Number(mes), Number(dia))) {
    return { motivo: () => t().motivos.dataNaoExiste(encurtar(texto)) };
  }
  return { valor: `${ano}-${mes}-${dia}` };
}

interface NumeroSeparado {
  negativo: boolean;
  /** Só dígitos e separadores, sem sinal, moeda nem espaço de milhar. */
  corpo: string;
  /** Separador decimal que o próprio número revela; null quando ele não tem nenhum (1234);
   * 'ambiguo' quando tanto pode ser decimal quanto milhar (1.234). */
  decimal: SeparadorDecimal | null | 'ambiguo';
}

/** Tira sinal, moeda e espaços e descobre o que o número diz, sozinho, sobre o separador decimal.
 * null se não for um número bem formado. */
function separarNumero(texto: string): NumeroSeparado | null {
  let resto = texto.replace(ESPACOS, ' ').replace(/[−–]/g, '-').trim();
  let sinal = '';
  const tirarSinal = () => {
    if (sinal === '' && /^[-+]/.test(resto)) {
      sinal = resto[0];
      resto = resto.slice(1).trim();
    }
  };
  tirarSinal();
  resto = resto.replace(MOEDA, '').trim();
  tirarSinal();
  const negativo = sinal === '-';

  if (resto.includes(' ')) {
    if (!/^\d{1,3}(?: \d{3})+(?:[.,]\d+)?$/.test(resto)) {
      return null;
    }
    const corpo = resto.replace(/ /g, '');
    const decimal = /[.,]/.exec(corpo);
    return { negativo, corpo, decimal: decimal ? (decimal[0] as SeparadorDecimal) : null };
  }
  if (/^\d+$/.test(resto)) {
    return { negativo, corpo: resto, decimal: null };
  }
  if (/^\d{1,3}(?:\.\d{3})+,\d*$/.test(resto) || /^\d{1,3}(?:\.\d{3}){2,}$/.test(resto)) {
    return { negativo, corpo: resto, decimal: ',' };
  }
  if (/^\d{1,3}(?:,\d{3})+\.\d*$/.test(resto) || /^\d{1,3}(?:,\d{3}){2,}$/.test(resto)) {
    return { negativo, corpo: resto, decimal: '.' };
  }
  if (/^[1-9]\d{0,2}[.,]\d{3}$/.test(resto)) {
    return { negativo, corpo: resto, decimal: 'ambiguo' };
  }
  const simples = /^(?:\d+([.,])\d*|([.,])\d+)$/.exec(resto);
  if (simples) {
    return { negativo, corpo: resto, decimal: (simples[1] ?? simples[2]) as SeparadorDecimal };
  }
  return null;
}

/** O que a coluna inteira revela sobre os números dela. */
export interface FormatoNumerico {
  /** null quando nenhum número da coluna revela o separador, ou quando eles se contradizem. */
  decimal: SeparadorDecimal | null;
  /** A coluna tem número com três ou mais casas decimais sem dúvida (0,125). */
  tresCasas: boolean;
}

export function detectarFormatoNumerico(textos: string[]): FormatoNumerico {
  const decimais = new Set<SeparadorDecimal>();
  let tresCasas = false;
  for (const texto of textos) {
    const numero = separarNumero(texto);
    if (numero && numero.decimal !== null && numero.decimal !== 'ambiguo') {
      decimais.add(numero.decimal);
      const [, casas = ''] = numero.corpo.split(numero.decimal);
      tresCasas ||= casas.length >= 3;
    }
  }
  return { decimal: decimais.size === 1 ? [...decimais][0] : null, tresCasas };
}

/** Lê um valor em dinheiro. Um número que tanto pode ser milhar quanto decimal (1.234) só é aceito
 * quando o resto da coluna tira a dúvida: dinheiro errado é pior que linha recusada. */
export function lerValor(texto: string, formato: FormatoNumerico): Lido<number> {
  const numero = separarNumero(texto);
  if (!numero) {
    return { motivo: () => t().motivos.valorNaoReconhecido(encurtar(texto)) };
  }
  let decimal = numero.decimal;
  if (decimal === 'ambiguo') {
    const separador = numero.corpo.includes(',') ? ',' : '.';
    const usaTresCasas = formato.decimal === separador && formato.tresCasas;
    const eMilhar = formato.decimal !== null && formato.decimal !== separador;
    if (!usaTresCasas && !eMilhar) {
      const milhar = numero.corpo.replace(separador, '');
      const [inteiro, decimais] = numero.corpo.split(separador);
      return { motivo: () => t().motivos.valorAmbiguo(encurtar(texto), milhar, inteiro, decimais) };
    }
    decimal = formato.decimal;
  }
  const semMilhar = numero.corpo.replace(decimal === ',' ? /\./g : /,/g, '');
  const valor = Number(semMilhar.replace(',', '.'));
  return { valor: numero.negativo ? 0 - valor : valor };
}

/** Diz se o texto parece um número solto, como os centavos separados do valor por uma vírgula. */
export function pareceNumero(texto: string): boolean {
  return separarNumero(texto) !== null;
}
