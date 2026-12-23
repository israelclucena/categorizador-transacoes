import { Injectable } from '@angular/core';
import { normalizarNumero } from './csv-parser.service';

export interface LinhaOfx {
  data: string;
  descricao: string;
  valor: number;
  identificador: string;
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

/** YYYYMMDD[HHMMSS[.xxx][[+-]H[H][:TZ]]] -> aaaa-mm-dd. Ignora hora/fuso: o resto do app só
 * trabalha com granularidade de dia (mesma convenção do parser de CSV). null se não reconhecer. */
function normalizarDataOfx(texto: string): string | null {
  const m = /^(\d{4})(\d{2})(\d{2})/.exec(texto.trim());
  if (!m) {
    return null;
  }
  const [, ano, mes, dia] = m;
  return `${ano}-${mes}-${dia}`;
}

@Injectable({ providedIn: 'root' })
export class OfxParserService {
  detectarVersao(conteudo: string): VersaoOfx | null {
    return detectarVersaoOfx(conteudo);
  }

  /**
   * Extrai as transações de dentro de cada bloco `<STMTTRN>...</STMTTRN>`. Lê os campos-folha
   * (DTPOSTED, TRNAMT, FITID, NAME, MEMO) com uma regex tolerante a tag sem fechamento -- típica
   * do SGML do OFX 1.x -- que funciona igual no XML bem-formado do OFX 2.x, já que os dois
   * guardam o valor como texto plano logo depois da tag de abertura. Um arquivo truncado (sem o
   * `</STMTTRN>` de fechamento do bloco) não entra -- vira "nenhuma transação encontrada" em vez
   * de quebrar. Linha sem data ou valor reconhecíveis também é descartada.
   */
  parse(conteudo: string): LinhaOfx[] {
    const blocos = conteudo.match(/<STMTTRN>[\s\S]*?<\/STMTTRN>/gi) ?? [];
    return blocos
      .map((bloco) => this.parseBloco(bloco))
      .filter((linha): linha is LinhaOfx => linha !== null);
  }

  private campo(bloco: string, tag: string): string | null {
    const m = new RegExp(`<${tag}>\\s*([^<\\r\\n]*)`, 'i').exec(bloco);
    return m ? m[1].trim() : null;
  }

  private parseBloco(bloco: string): LinhaOfx | null {
    const dataTexto = this.campo(bloco, 'DTPOSTED');
    const valorTexto = this.campo(bloco, 'TRNAMT');
    if (!dataTexto || !valorTexto) {
      return null;
    }
    const data = normalizarDataOfx(dataTexto);
    const valor = normalizarNumero(valorTexto);
    if (!data || Number.isNaN(valor)) {
      return null;
    }
    const nome = this.campo(bloco, 'NAME');
    const memo = this.campo(bloco, 'MEMO');
    const descricao = (nome && nome.length > 0 ? nome : memo) ?? '';
    const identificador = this.campo(bloco, 'FITID') ?? '';
    return { data, descricao, valor, identificador };
  }
}
