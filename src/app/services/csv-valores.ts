import { t } from '../idioma/idioma';

export type SeparadorDecimal = ',' | '.';

/** Resultado de ler uma célula: o valor, ou o motivo de ela não ter sido entendida. O motivo é uma função
 * para sair no idioma da tela na hora de mostrar. */
export type Lido<T> = { valor: T } | { motivo: () => string };

const DATA_ISO = /^(\d{4})-(\d{2})-(\d{2})(?:[ T]\d{2}:\d{2}(?::\d{2})?)?$/;
const DATA_DIA_PRIMEIRO = /^(\d{1,2})([/.-])(\d{1,2})\2(\d{4}|\d{2})(?: \d{2}:\d{2}(?::\d{2})?)?$/;

const MOEDA = /^(?:R\$|US\$|€|\$|£|BRL|EUR|USD|GBP)\s*|\s*(?:R\$|€|\$|£|BRL|EUR|USD|GBP)$/i;
const ESPACOS = /[\s\u00a0\u2007\u2009\u202f]+/g;

function encurtar(texto: string): string {
  const curto = texto.replace(ESPACOS, ' ');
  return curto.length > 40 ? `${curto.slice(0, 40)}…` : curto;
}

/** Também usada pelo OFX, onde banco já mandou "20261399". */
export function dataExiste(ano: number, mes: number, dia: number): boolean {
  const data = new Date(Date.UTC(ano, mes - 1, dia));
  return data.getUTCMonth() === mes - 1 && data.getUTCDate() === dia;
}

export type OrdemDaData = 'dia-mes' | 'mes-dia' | 'ano-mes-dia';

/** Ordem das datas escritas com `/`, `-` ou `.`, decidida pela coluna inteira. O mês só vem antes do dia
 * (01/15/2026) quando alguma data só existe lida assim e nenhuma só existe com o dia primeiro. Com o ano em 2
 * dígitos, ele também pode vir na frente (26-03-15). */
export function ordemDasDatas(textos: string[], hoje = new Date()): OrdemDaData {
  const partes = textos.map((texto) => DATA_DIA_PRIMEIRO.exec(texto)).filter((data) => data !== null);
  if (partes.length > 0 && partes.every((data) => data[4].length === 2) && anoNaFrente(partes, hoje)) {
    return 'ano-mes-dia';
  }
  const mesPrimeiro = partes.some((data) => Number(data[3]) > 12 && Number(data[3]) <= 31);
  return mesPrimeiro && partes.every((data) => Number(data[1]) <= 12) ? 'mes-dia' : 'dia-mes';
}

/** O que a conferência mostra sobre as datas escritas com `/`, `-` ou `.`. */
export interface DatasLidas {
  ordem: OrdemDaData;
  /** 'provada': alguma data só existe nessa ordem. 'suposta': as datas aceitam mais de uma leitura. */
  certeza: 'provada' | 'suposta' | 'escolhida';
  opcoes: OrdemDaData[];
  /** A data, como está no arquivo, que melhor mostra a diferença entre as ordens. */
  exemplo: string;
  /** Primeira e última data lidas; null quando nenhuma existe nessa ordem. */
  de: string | null;
  ate: string | null;
}

/** null quando o arquivo só tem datas aaaa-mm-dd, que não deixam dúvida. */
export function analisarDatas(textos: string[], escolhida?: OrdemDaData): Omit<DatasLidas, 'de' | 'ate'> | null {
  const partes = textos.map((texto) => DATA_DIA_PRIMEIRO.exec(texto)).filter((data) => data !== null);
  if (partes.length === 0) {
    return null;
  }
  const ordem = escolhida ?? ordemDasDatas(textos);
  const acimaDe12 = (posicao: 1 | 3) => partes.find((data) => Number(data[posicao]) > 12);
  const prova = ordem === 'mes-dia' ? acimaDe12(3) : ordem === 'dia-mes' ? acimaDe12(1) : undefined;
  const diferentes = partes.filter((data) => Number(data[1]) !== Number(data[3]));
  const doisDigitos = partes.every((data) => data[4].length === 2);
  return {
    ordem,
    certeza: escolhida ? 'escolhida' : prova || (diferentes.length === 0 && !doisDigitos) ? 'provada' : 'suposta',
    opcoes: doisDigitos ? ['dia-mes', 'mes-dia', 'ano-mes-dia'] : ['dia-mes', 'mes-dia'],
    exemplo: (prova ?? diferentes[0] ?? partes[0])[0],
  };
}

/** 26-03-15 é 26 de março de 2015 ou 15 de março de 2026? Vale a leitura em que as datas do extrato ficam mais
 * juntas e mais perto de hoje. */
function anoNaFrente(datas: string[][], hoje: Date): boolean {
  const distancia = (posicaoAno: 1 | 4): number => {
    const dias = datas.map((data) => {
      const [ano, mes, dia] = [2000 + Number(data[posicaoAno]), Number(data[3]), Number(data[posicaoAno === 1 ? 4 : 1])];
      return dataExiste(ano, mes, dia) ? Date.UTC(ano, mes - 1, dia) : NaN;
    });
    const ultimo = dias.reduce((maior, dia) => Math.max(maior, dia), -Infinity);
    const primeiro = dias.reduce((menor, dia) => Math.min(menor, dia), Infinity);
    return ultimo - primeiro + Math.abs(ultimo - hoje.getTime());
  };
  const [comAnoNaFrente, comDiaNaFrente] = [distancia(1), distancia(4)];
  // Extrato não vem do futuro: 31/02/26 é uma data errada, não 26 de fevereiro de 2031.
  const noFuturo = datas.some((data) => 2000 + Number(data[1]) > hoje.getUTCFullYear() + 1);
  return !noFuturo && !Number.isNaN(comAnoNaFrente) && (Number.isNaN(comDiaNaFrente) || comAnoNaFrente < comDiaNaFrente);
}

/** aaaa-mm-dd ou uma data com `/`, `-` ou `.` na ordem da coluna, com hora opcional -> aaaa-mm-dd. Ano com 2
 * dígitos é deste século. */
export function lerData(texto: string, ordem: OrdemDaData): Lido<string> {
  if (texto === '') {
    return { motivo: () => t().motivos.dataVazia };
  }
  const iso = DATA_ISO.exec(texto);
  const comBarras = DATA_DIA_PRIMEIRO.exec(texto);
  if (!iso && !comBarras) {
    return { motivo: () => t().motivos.dataNaoReconhecida(encurtar(texto)) };
  }
  let [ano, mes, dia] = iso ? iso.slice(1, 4) : [comBarras![4], comBarras![3], comBarras![1]];
  if (comBarras && ordem === 'mes-dia') {
    [mes, dia] = [dia, mes];
  }
  if (comBarras && ordem === 'ano-mes-dia' && ano.length === 2) {
    [ano, dia] = [dia, ano];
  }
  ano = ano.length === 4 ? ano : `20${ano.padStart(2, '0')}`;
  [mes, dia] = [mes.padStart(2, '0'), dia.padStart(2, '0')];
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
  /** Negativo de contabilidade: (45,90) ou 45,90-. */
  const tirarSinalContabil = () => {
    const contabil = sinal === '' && /^(?:\(([^()+-]+)\)|([^()+-]+)-)$/.exec(resto);
    if (contabil) {
      sinal = '-';
      resto = (contabil[1] ?? contabil[2]).trim();
    }
  };
  tirarSinalContabil();
  tirarSinal();
  resto = resto.replace(MOEDA, '').trim();
  tirarSinalContabil();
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
