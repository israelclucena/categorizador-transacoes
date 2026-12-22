import { Injectable } from '@angular/core';
import { Categoria, Transacao } from '../models/transaction';

const PADRAO_DATA = /^\d{1,4}[/-]\d{1,2}([/-]\d{1,4})?$/;
const PADRAO_NUMERICO = /^\d+$/;

/**
 * Sugere, a partir de uma correção manual de categoria, um trecho mais geral da
 * descrição para virar regra — removendo tokens que são só números de documento
 * ou datas (ex.: "iFood Pedido 4521" -> "iFood Pedido"), que variam de transação
 * para transação e por isso impedem uma regra exata de casar com as próximas.
 */
@Injectable({ providedIn: 'root' })
export class SugestaoRegraService {
  sugerirTrecho(descricao: string): string {
    const original = descricao.trim();
    const tokens = original.split(/\s+/).filter(Boolean);
    const filtrados = tokens.filter((token) => !PADRAO_DATA.test(token) && !PADRAO_NUMERICO.test(token));
    const resultado = filtrados.join(' ').trim();
    return resultado.length > 0 ? resultado : original;
  }

  /** Quantas transações casam o trecho e ainda não estão na categoria alvo -- é exatamente
   * quantas seriam reclassificadas se a regra fosse criada agora (o N mostrado na oferta). */
  contarTransacoesParaReclassificar(transacoes: Transacao[], trecho: string, categoriaAlvo: Categoria): number {
    const alvo = trecho.trim().toLowerCase();
    if (!alvo) {
      return 0;
    }
    return transacoes.filter(
      (transacao) => transacao.categoria !== categoriaAlvo && transacao.descricao.toLowerCase().includes(alvo),
    ).length;
  }
}
