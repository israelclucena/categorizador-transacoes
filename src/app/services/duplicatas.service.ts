import { Injectable } from '@angular/core';
import { Transacao } from '../models/transaction';

/** trim + minúsculas + espaços múltiplos colapsados — "Mercado  Bom Preco" e
 * "mercado bom preco" contam como a mesma descrição na hora de comparar. */
export function normalizarDescricao(descricao: string): string {
  return descricao.trim().toLowerCase().replace(/\s+/g, ' ');
}

function chave(data: string, valor: number, descricao: string): string {
  return `${data}\u0000${valor}\u0000${normalizarDescricao(descricao)}`;
}

/** Forma comum de uma linha recém-lida de um arquivo (CSV ou OFX), antes de virar `Transacao`.
 * `identificador` é opcional porque só o OFX traz um (o FITID do extrato) -- CSV não tem. */
export interface LinhaImportavel {
  data: string;
  descricao: string;
  valor: number;
  identificador?: string;
}

@Injectable({ providedIn: 'root' })
export class DuplicatasService {
  /**
   * Para cada linha de `novas`, diz se ela já existe em `existentes`: por identificador (FITID do
   * OFX, quando as duas linhas têm um) OU por mesma data, valor e descrição normalizada. O
   * identificador pega o caso de o banco reexportar a mesma transação com a descrição levemente
   * diferente; a heurística de data+valor+descrição continua cobrindo CSV (que não tem
   * identificador) e a sobreposição entre um OFX e um CSV do mesmo período. Compara só contra o
   * que JÁ ESTAVA na lista antes desta importação -- nunca uma linha nova contra outra linha nova
   * do mesmo arquivo -- então duas compras iguais legítimas dentro do MESMO arquivo nunca viram
   * "repetição" uma da outra.
   */
  detectarRepetidas(existentes: Transacao[], novas: LinhaImportavel[]): boolean[] {
    const chavesExistentes = new Set(
      existentes.map((transacao) => chave(transacao.data, transacao.valor, transacao.descricao)),
    );
    const idsExistentes = new Set(
      existentes.map((transacao) => transacao.identificador).filter((id): id is string => !!id),
    );
    return novas.map(
      (linha) =>
        (!!linha.identificador && idsExistentes.has(linha.identificador)) ||
        chavesExistentes.has(chave(linha.data, linha.valor, linha.descricao)),
    );
  }
}
