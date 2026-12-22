import { Injectable } from '@angular/core';
import { LinhaCsv } from './csv-parser.service';
import { Transacao } from '../models/transaction';

/** trim + minúsculas + espaços múltiplos colapsados — "Mercado  Bom Preco" e
 * "mercado bom preco" contam como a mesma descrição na hora de comparar. */
export function normalizarDescricao(descricao: string): string {
  return descricao.trim().toLowerCase().replace(/\s+/g, ' ');
}

function chave(data: string, valor: number, descricao: string): string {
  return `${data}\u0000${valor}\u0000${normalizarDescricao(descricao)}`;
}

@Injectable({ providedIn: 'root' })
export class DuplicatasService {
  /**
   * Para cada linha de `novas`, diz se ela já existe em `existentes` (mesma data, valor e
   * descrição normalizada). Compara só contra o que JÁ ESTAVA na lista antes desta importação --
   * nunca uma linha nova contra outra linha nova do mesmo arquivo -- então duas compras iguais
   * legítimas dentro do MESMO arquivo nunca viram "repetição" uma da outra.
   */
  detectarRepetidas(existentes: Transacao[], novas: LinhaCsv[]): boolean[] {
    const chavesExistentes = new Set(
      existentes.map((transacao) => chave(transacao.data, transacao.valor, transacao.descricao)),
    );
    return novas.map((linha) => chavesExistentes.has(chave(linha.data, linha.valor, linha.descricao)));
  }
}
