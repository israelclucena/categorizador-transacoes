import { Injectable } from '@angular/core';
import { t } from '../idioma/idioma';
import { Categoria, Transacao } from '../models/transaction';

const BOM = '﻿';
/** Também é a assinatura que o CsvParserService usa pra reconhecer um arquivo exportado pelo app. */
export const CABECALHO_EXPORTACAO = 'data;descricao;valor;categoria;etiquetas;nota;identificador';
/** Cabeçalhos que versões anteriores exportavam, com as aspas do extrato dentro da descrição. */
export const CABECALHOS_EXPORTACAO_ANTIGOS = ['data;descricao;valor;categoria', 'data;descricao;valor;categoria;etiquetas;nota'];
/** Prefixo do identificador: sem ele, a planilha transformaria um número longo em 2,02601E+19. */
export const PREFIXO_IDENTIFICADOR = 'id:';
const CABECALHO_RESUMO_MENSAL = 'mes;categoria;total;quantidade';

/** Texto que uma planilha executaria como fórmula ganha um apóstrofo na frente. O apóstrofo que já
 * vinha antes de um desses caracteres também ganha outro, pra `desprotegerTexto` devolver o original. */
function protegerTexto(texto: string): string {
  return /^'*[=+\-@\t\r]/.test(texto) ? `'${texto}` : texto;
}

/** Inverso de `protegerTexto`, usado ao reimportar um arquivo exportado pelo app. */
export function desprotegerTexto(texto: string): string {
  return /^'+[=+\-@\t\r]/.test(texto) ? texto.slice(1) : texto;
}

/** Total e quantidade de uma categoria num mês (aaaa-mm), usado pelo resumo mensal pra baixar. */
export interface ResumoMensalCategoria {
  mes: string;
  categoria: Categoria;
  total: number;
  quantidade: number;
}

@Injectable({ providedIn: 'root' })
export class ExportService {
  /** Gera CSV (RFC4180: CRLF, aspas quando o campo tem ';'/aspas/quebra de linha) com
   * separador ';' e BOM UTF-8 -- Excel em pt-BR abre direto, sem assistente de importação. */
  gerarCsv(transacoes: Transacao[]): string {
    const linhas = transacoes.map((transacao) =>
      [
        protegerTexto(transacao.data),
        protegerTexto(transacao.descricao),
        this.formatarValor(transacao.valor),
        protegerTexto(transacao.categoria),
        protegerTexto((transacao.etiquetas ?? []).join(',')),
        protegerTexto(transacao.nota ?? ''),
        PREFIXO_IDENTIFICADOR + (transacao.identificador ?? transacao.identificadorOriginal ?? transacao.id),
      ]
        .map((campo) => this.escaparCampo(String(campo ?? '')))
        .join(';'),
    );
    return BOM + [CABECALHO_EXPORTACAO, ...linhas].join('\r\n');
  }

  /** Gera CSV do resumo mensal (mês;categoria;total;quantidade), mesmo padrão do export de
   * transações (';', BOM, CRLF) -- meses sem transação simplesmente não entram em `itens`. */
  gerarCsvResumoMensal(itens: ResumoMensalCategoria[]): string {
    const linhas = itens.map((item) =>
      [item.mes, protegerTexto(item.categoria), this.formatarValor(item.total), String(item.quantidade)]
        .map((campo) => this.escaparCampo(String(campo ?? '')))
        .join(';'),
    );
    return BOM + [CABECALHO_RESUMO_MENSAL, ...linhas].join('\r\n');
  }

  /** Vírgula decimal, sem separador de milhar: é o que a planilha em pt-BR lê como número. */
  private formatarValor(valor: number): string {
    return valor.toFixed(2).replace('.', ',');
  }

  private escaparCampo(campo: string): string {
    if (/[";\r\n]/.test(campo)) {
      return `"${campo.replace(/"/g, '""')}"`;
    }
    return campo;
  }

  /** Dispara o download do CSV no navegador via Blob + link temporário. */
  baixarCsv(conteudo: string, nomeArquivo: string): void {
    const blob = new Blob([conteudo], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = nomeArquivo;
    link.click();
    URL.revokeObjectURL(url);
  }

  /** Nome do arquivo com a data de hoje (aaaa-mm-dd), pra identificar quando cada export foi feito. */
  nomeArquivoExportacao(data = new Date()): string {
    const aaaa = data.getFullYear();
    const mm = String(data.getMonth() + 1).padStart(2, '0');
    const dd = String(data.getDate()).padStart(2, '0');
    return `${t().lista.arquivoTransacoes}-${aaaa}-${mm}-${dd}.csv`;
  }

  /** Nome do arquivo do resumo mensal com a data de hoje (aaaa-mm-dd). */
  nomeArquivoResumoMensal(data = new Date()): string {
    const aaaa = data.getFullYear();
    const mm = String(data.getMonth() + 1).padStart(2, '0');
    const dd = String(data.getDate()).padStart(2, '0');
    return `${t().lista.arquivoResumo}-${aaaa}-${mm}-${dd}.csv`;
  }
}
