import { Injectable, inject } from '@angular/core';
import { t } from '../idioma/idioma';
import { Transacao } from '../models/transaction';
import { CsvParserService, LinhaIgnorada } from './csv-parser.service';
import { DatasLidas } from './csv-valores';
import { resumirIgnoradas } from './linhas-ignoradas';
import { OfxParserService, pareceOfx } from './ofx-parser.service';
import { contarSituacoes, DuplicatasService, LinhaImportavel, SituacaoLinha } from './duplicatas.service';

/** Acima deste número de arquivos escolhidos/soltos de uma vez, o lote recusa processar e pede
 * pra escolher menos (evita travar a aba com dezenas de arquivos num parse síncrono). */
export const LIMITE_ARQUIVOS_LOTE = 12;

export type OrigemLinhaLote = 'csv' | 'ofx';

/** O arquivo de onde a linha veio, o mesmo objeto em todas as linhas dele. */
export interface ArquivoLote {
  nome: string;
  /** Tudo que foi lido, inclusive o que não vai entrar: a lista pode mudar até a confirmação, e aí o
   * arquivo é comparado de novo por inteiro. */
  linhas: LinhaLoteNova[];
}

/** Uma linha lida, com o formato de origem -- só o OFX carrega `identificador` (FITID). */
export interface LinhaLoteNova extends LinhaImportavel {
  origem: OrigemLinhaLote;
  arquivo?: ArquivoLote;
  /** O que a comparação com a lista disse. 'parecida': quem confirma o lote decide se entra. */
  situacao?: SituacaoLinha;
}

export interface ItemLoteProcessado {
  nomeArquivo: string;
  status: 'concluido' | 'erro';
  novas: number;
  repetidas: number;
  /** Das novas, quantas se parecem com uma já existente sem certeza de serem repetidas. */
  parecidas: number;
  /** O arquivo parece ser um extrato já importado, baixado de novo. */
  mesmoExtrato: boolean;
  erro: string | null;
  linhasNovas: LinhaLoteNova[];
  /** null quando o arquivo não pôde ser lido. */
  arquivo: ArquivoLote | null;
  /** Linhas do arquivo que não viraram transação, com o motivo. */
  ignoradas: LinhaIgnorada[];
  /** Como as datas foram lidas; null quando não deixam dúvida. */
  datas: DatasLidas | null;
}

/**
 * Lê e classifica UM arquivo (CSV ou OFX) dentro de uma importação em lote (vários arquivos de
 * uma vez, ver `ImportarLoteComponent`): detecta o formato, extrai as linhas, descarta as que já
 * existem e devolve a contagem pra UI mostrar por arquivo. Nunca lança -- arquivo ilegível, sem
 * colunas reconhecidas ou sem transações vira um item com `erro`, sem travar o processamento dos
 * outros arquivos do lote.
 */
@Injectable({ providedIn: 'root' })
export class ImportarLoteService {
  private readonly csvParser = inject(CsvParserService);
  private readonly ofxParser = inject(OfxParserService);
  private readonly duplicatasService = inject(DuplicatasService);

  /**
   * `existentes` é o que já estava salvo antes do lote começar; `acumuladoNoLote` é o que os
   * arquivos ANTERIORES deste mesmo lote já aceitaram como novo -- assim uma mesma transação
   * repetida entre dois arquivos do lote só entra pela primeira vez que aparece (a ordem dos
   * arquivos decide qual cópia é aceita, as seguintes viram "repetida").
   */
  processarArquivo(
    nomeArquivo: string,
    conteudo: string,
    existentes: Transacao[],
    acumuladoNoLote: LinhaLoteNova[],
  ): ItemLoteProcessado {
    let origem: OrigemLinhaLote;
    let linhas: LinhaImportavel[];
    let ignoradas: LinhaIgnorada[] = [];
    let datas: DatasLidas | null = null;
    try {
      if (pareceOfx(conteudo)) {
        origem = 'ofx';
        ({ linhas, ignoradas } = this.ofxParser.ler(conteudo));
        if (linhas.length === 0) {
          return this.itemComErro(
            nomeArquivo,
            () => `${t().importacao.ofxSemTransacoes} ${resumirIgnoradas(ignoradas)}`.trim(),
          );
        }
      } else {
        origem = 'csv';
        const formato = this.csvParser.detectarFormato(conteudo);
        if (!formato) {
          return this.itemComErro(nomeArquivo, () =>
            t().importacao.colunasNaoReconhecidas(this.csvParser.diagnosticarColunasFaltando(conteudo)),
          );
        }
        ({ linhas, ignoradas, datas } = this.csvParser.ler(conteudo));
        if (linhas.length === 0) {
          return this.itemComErro(
            nomeArquivo,
            () => `${t().importacao.csvSemLinhas} ${resumirIgnoradas(ignoradas)}`.trim(),
          );
        }
      }
    } catch {
      return this.itemComErro(nomeArquivo, () => t().lote.arquivoCorrompido);
    }

    const base = [...existentes, ...acumuladoNoLote];
    const situacoes = this.duplicatasService.classificar(base, linhas);
    const { totalRepetidas, totalParecidas } = contarSituacoes(situacoes);
    const arquivo: ArquivoLote = { nome: nomeArquivo, linhas: [] };
    arquivo.linhas = linhas.map((linha, indice) => ({ ...linha, origem, arquivo, situacao: situacoes[indice] }));
    const linhasNovas = arquivo.linhas.filter(({ situacao }) => situacao !== 'repetida');

    return {
      nomeArquivo,
      status: 'concluido',
      novas: linhasNovas.length,
      repetidas: totalRepetidas,
      parecidas: totalParecidas,
      mesmoExtrato: this.duplicatasService.pareceMesmoExtrato(base, linhas, situacoes),
      erro: null,
      linhasNovas,
      arquivo,
      ignoradas,
      datas,
    };
  }

  /** Item de um arquivo que não entrou. O erro sai no idioma da tela na hora em que é lido. */
  itemComErro(nomeArquivo: string, erro: () => string): ItemLoteProcessado {
    return {
      nomeArquivo,
      status: 'erro',
      novas: 0,
      repetidas: 0,
      parecidas: 0,
      mesmoExtrato: false,
      get erro() {
        return erro();
      },
      linhasNovas: [],
      arquivo: null,
      ignoradas: [],
      datas: null,
    };
  }
}
