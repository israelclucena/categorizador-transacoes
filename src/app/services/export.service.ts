import { Injectable } from '@angular/core';
import { Transacao } from '../models/transaction';

const CABECALHO = 'data,descricao,valor,categoria';

@Injectable({ providedIn: 'root' })
export class ExportService {
  /** Gera CSV (RFC4180: CRLF, aspas quando o campo tem vírgula/aspas/quebra de linha). */
  gerarCsv(transacoes: Transacao[]): string {
    const linhas = transacoes.map((transacao) =>
      [transacao.data, transacao.descricao, this.formatarValor(transacao.valor), transacao.categoria]
        .map((campo) => this.escaparCampo(String(campo ?? '')))
        .join(','),
    );
    return [CABECALHO, ...linhas].join('\r\n');
  }

  private formatarValor(valor: number): string {
    return valor.toFixed(2);
  }

  private escaparCampo(campo: string): string {
    if (/[",\r\n]/.test(campo)) {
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
}
