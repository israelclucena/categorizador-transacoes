import { Injectable, inject } from '@angular/core';
import { t } from '../idioma/idioma';
import { Transacao } from '../models/transaction';
import { CsvParserService, LinhaIgnorada } from './csv-parser.service';
import { resumirIgnoradas } from './linhas-ignoradas';
import { OfxParserService, pareceOfx } from './ofx-parser.service';
import { contarSituacoes, DuplicatasService, LinhaImportavel } from './duplicatas.service';

/** Acima deste número de arquivos escolhidos/soltos de uma vez, o lote recusa processar e pede
 * pra escolher menos (evita travar a aba com dezenas de arquivos num parse síncrono). */
export const LIMITE_ARQUIVOS_LOTE = 12;

export type OrigemLinhaLote = 'csv' | 'ofx';

/** Uma linha nova (já sabida não-repetida) pronta pra virar `Transacao`, com o formato de
 * origem -- só o OFX carrega `identificador` (FITID). */
export interface LinhaLoteNova extends LinhaImportavel {
  origem: OrigemLinhaLote;
  /** Ids das transações com que a linha já foi comparada. O que entrar na lista até a confirmação do
   * lote fica de fora daqui e precisa ser comparado de novo. */
  conferidaCom?: ReadonlySet<string>;
  /** Pode já estar na lista, sem certeza: quem confirma o lote decide se entra. */
  parecida?: boolean;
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
  /** Linhas do arquivo que não viraram transação, com o motivo. */
  ignoradas: LinhaIgnorada[];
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
        ({ linhas, ignoradas } = this.csvParser.ler(conteudo));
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
    const conferidaCom = new Set(existentes.map((transacao) => transacao.id));
    const linhasNovas: LinhaLoteNova[] = linhas
      .map((linha, indice) => ({ ...linha, origem, conferidaCom, parecida: situacoes[indice] === 'parecida' }))
      .filter((_, indice) => situacoes[indice] !== 'repetida');

    return {
      nomeArquivo,
      status: 'concluido',
      novas: linhasNovas.length,
      repetidas: totalRepetidas,
      parecidas: totalParecidas,
      mesmoExtrato: this.duplicatasService.pareceMesmoExtrato(base, linhas, situacoes),
      erro: null,
      linhasNovas,
      ignoradas,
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
      ignoradas: [],
    };
  }
}
