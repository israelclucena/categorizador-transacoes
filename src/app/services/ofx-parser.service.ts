import { Injectable } from '@angular/core';
import { t } from '../idioma/idioma';
import { LinhaIgnorada } from './csv-parser.service';
import { dataExiste, detectarFormatoNumerico, FormatoNumerico, Lido, lerValor } from './csv-valores';
import { ehLinhaDeSaldo } from './linha-de-saldo';
import { linhaIgnorada } from './linhas-ignoradas';

export interface LinhaOfx {
  data: string;
  descricao: string;
  valor: number;
  identificador: string;
}

export interface LeituraOfx {
  linhas: LinhaOfx[];
  /** Lançamentos do arquivo que não viraram transação, com a linha onde começam e o motivo. */
  ignoradas: LinhaIgnorada[];
}

export type VersaoOfx = '1.x' | '2.x';

/** OFX 1.x (SGML) não tem prólogo `<?xml`; OFX 2.x sempre começa com um. Usado só pra mostrar
 * qual versão foi detectada na prévia -- o parser em si lê os dois formatos do mesmo jeito. */
export function detectarVersaoOfx(conteudo: string): VersaoOfx | null {
  if (!/<OFX[\s>]/i.test(conteudo)) {
    return null;
  }
  return /^\s*<\?xml/i.test(conteudo) ? '2.x' : '1.x';
}

/** Verifica se o conteúdo parece um extrato OFX (SGML 1.x ou XML 2.x), pra decidir se o arquivo
 * importado deve passar pelo parser de OFX em vez do de CSV. */
export function pareceOfx(conteudo: string): boolean {
  return /<OFX[\s>]/i.test(conteudo.slice(0, 4096));
}

/** YYYYMMDD[HHMMSS[.xxx][[+-]H[H][:TZ]]] -> aaaa-mm-dd. Ignora hora e fuso: o app só trabalha com o dia. */
function lerDataOfx(texto: string): Lido<string> {
  const partes = /^(\d{4})(\d{2})(\d{2})/.exec(texto);
  if (!partes) {
    return { motivo: () => t().motivos.lancamentoSemData };
  }
  const [tudo, ano, mes, dia] = partes;
  return dataExiste(Number(ano), Number(mes), Number(dia))
    ? { valor: `${ano}-${mes}-${dia}` }
    : { motivo: () => t().motivos.dataNaoExiste(tudo) };
}

const ENTIDADES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

/** "Livros &amp; Cia" -> "Livros & Cia". Há banco que escapa duas vezes (`&amp;amp;`), por isso repete enquanto
 * mudar, até 3 vezes. O que não é uma entidade conhecida fica como está. */
function decodificarEntidades(texto: string): string {
  let atual = texto;
  for (let vez = 0; vez < 3; vez += 1) {
    const novo = atual.replace(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|(amp|lt|gt|quot|apos|nbsp));/gi, (tudo, decimal, hexa, nome) => {
      if (nome) {
        return ENTIDADES[nome.toLowerCase()];
      }
      const codigo = decimal ? Number(decimal) : parseInt(hexa, 16);
      return codigo > 31 && codigo <= 0x10ffff ? String.fromCodePoint(codigo) : tudo;
    });
    if (novo === atual) {
      break;
    }
    atual = novo;
  }
  return atual.trim();
}

interface Lancamento {
  texto: string;
  inicio: number;
  /** O arquivo acaba no meio dele: um valor pela metade (-20 de -200) passaria por certo. */
  cortado: boolean;
}

/** Um lançamento vai da abertura até o seu fechamento, o fim da lista ou a abertura do seguinte, o que
 * vier antes. Assim, faltar um `</STMTTRN>` não faz um lançamento engolir o próximo. */
function separarLancamentos(conteudo: string): Lancamento[] {
  const inicios = [...conteudo.matchAll(/<STMTTRN>/gi)].map(({ index }) => index);
  return inicios.map((inicio, indice) => {
    const seguinte = inicios[indice + 1];
    const texto = conteudo.slice(inicio, seguinte);
    const fim = texto.search(/<\/(?:STMTTRN|BANKTRANLIST)>/i);
    return { texto: fim >= 0 ? texto.slice(0, fim) : texto, inicio, cortado: fim < 0 && seguinte === undefined };
  });
}

/** Número da linha de cada posição; as posições precisam ser pedidas em ordem crescente. */
function contadorDeLinhas(conteudo: string): (posicao: number) => number {
  let linha = 1;
  let ate = 0;
  return (posicao) => {
    linha += conteudo.slice(ate, posicao).split('\n').length - 1;
    ate = posicao;
    return linha;
  };
}

@Injectable({ providedIn: 'root' })
export class OfxParserService {
  detectarVersao(conteudo: string): VersaoOfx | null {
    return detectarVersaoOfx(conteudo);
  }

  /**
   * Extrai as transações de cada lançamento (`<STMTTRN>`). Lê os campos-folha (DTPOSTED, TRNAMT,
   * FITID, NAME, MEMO) com uma regex tolerante a tag sem fechamento -- típica do SGML do OFX 1.x --
   * que funciona igual no XML bem-formado do OFX 2.x, já que os dois guardam o valor como texto plano
   * logo depois da tag de abertura. O que não virou transação vai para `ignoradas`: lançamento sem
   * data, valor ou descrição reconhecíveis, linha de saldo e o último lançamento de um arquivo cortado. O
   * separador decimal segue a mesma regra do CSV: decidido pelo conjunto dos valores do arquivo.
   */
  ler(conteudo: string): LeituraOfx {
    const blocos = separarLancamentos(conteudo);
    const formato = detectarFormatoNumerico(
      blocos.filter(({ cortado }) => !cortado).map(({ texto }) => this.campo(texto, 'TRNAMT') ?? ''),
    );
    const leitura: LeituraOfx = { linhas: [], ignoradas: [] };
    const numeroDaLinha = contadorDeLinhas(conteudo);
    for (const { texto, inicio, cortado } of blocos) {
      const lido: Lido<LinhaOfx> = cortado
        ? { motivo: () => t().motivos.lancamentoIncompleto }
        : this.lerBloco(texto, formato);
      if ('valor' in lido) {
        leitura.linhas.push(lido.valor);
      } else {
        leitura.ignoradas.push(linhaIgnorada(numeroDaLinha(inicio), lido.motivo));
      }
    }
    if (blocos.length > 0 && !blocos.at(-1)!.cortado && !/<\/OFX>/i.test(conteudo)) {
      leitura.ignoradas.push(linhaIgnorada(numeroDaLinha(conteudo.trimEnd().length), () => t().motivos.arquivoTerminaAntes));
    }
    return leitura;
  }

  parse(conteudo: string): LinhaOfx[] {
    return this.ler(conteudo).linhas;
  }

  private campo(bloco: string, tag: string): string | null {
    const m = new RegExp(`<${tag}>\\s*([^<\\r\\n]*)`, 'i').exec(bloco);
    return m ? m[1].trim() : null;
  }

  private lerBloco(bloco: string, formato: FormatoNumerico): Lido<LinhaOfx> {
    const data = lerDataOfx(this.campo(bloco, 'DTPOSTED') ?? '');
    if ('motivo' in data) {
      return data;
    }
    const valorTexto = this.campo(bloco, 'TRNAMT');
    if (!valorTexto) {
      return { motivo: () => t().motivos.lancamentoSemValor };
    }
    const lido = lerValor(valorTexto, formato);
    if ('motivo' in lido) {
      return lido;
    }
    const descricao = decodificarEntidades(this.campo(bloco, 'NAME') || this.campo(bloco, 'MEMO') || '');
    if (!descricao) {
      return { motivo: () => t().motivos.descricaoVazia };
    }
    if (ehLinhaDeSaldo(descricao)) {
      return { motivo: () => t().motivos.linhaDeSaldo };
    }
    const identificador = this.campo(bloco, 'FITID') ?? '';
    return { valor: { data: data.valor, descricao, valor: lido.valor, identificador } };
  }
}
