import { Injectable } from '@angular/core';
import { Categoria, Transacao } from '../models/transaction';

const BOM = '﻿';
const CABECALHO = 'data;descricao;valor;categoria';
const CABECALHO_RESUMO_MENSAL = 'mes;categoria;total;quantidade';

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
      [transacao.data, transacao.descricao, this.formatarValor(transacao.valor), transacao.categoria]
        .map((campo) => this.escaparCampo(String(campo ?? '')))
        .join(';'),
    );
    return BOM + [CABECALHO, ...linhas].join('\r\n');
  }

  /** Gera CSV do resumo mensal (mês;categoria;total;quantidade), mesmo padrão do export de
   * transações (';', BOM, CRLF) -- meses sem transação simplesmente não entram em `itens`. */
  gerarCsvResumoMensal(itens: ResumoMensalCategoria[]): string {
    const linhas = itens.map((item) =>
      [item.mes, item.categoria, this.formatarValor(item.total), String(item.quantidade)]
        .map((campo) => this.escaparCampo(String(campo ?? '')))
        .join(';'),
    );
    return BOM + [CABECALHO_RESUMO_MENSAL, ...linhas].join('\r\n');
  }

  private formatarValor(valor: number): string {
    return valor.toFixed(2);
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
    return `transacoes-categorizadas-${aaaa}-${mm}-${dd}.csv`;
  }

  /** Nome do arquivo do resumo mensal com a data de hoje (aaaa-mm-dd). */
  nomeArquivoResumoMensal(data = new Date()): string {
    const aaaa = data.getFullYear();
    const mm = String(data.getMonth() + 1).padStart(2, '0');
    const dd = String(data.getDate()).padStart(2, '0');
    return `resumo-mensal-categorias-${aaaa}-${mm}-${dd}.csv`;
  }
}
