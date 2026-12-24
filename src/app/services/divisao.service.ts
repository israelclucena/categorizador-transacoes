import { Injectable } from '@angular/core';
import { t } from '../idioma/idioma';
import { ParteTransacao, Transacao } from '../models/transaction';
import { emCentavos } from './centavos';

export const MIN_PARTES = 2;
export const MAX_PARTES = 5;

export interface ResultadoValidacaoDivisao {
  ok: boolean;
  erro: string | null;
}

function recusar(erro: () => string): ResultadoValidacaoDivisao {
  return {
    ok: false,
    get erro() {
      return erro();
    },
  };
}

/**
 * Regras de uma transação dividida (card: "dividir uma transação entre duas ou mais categorias"):
 * 2 a 5 partes, cada uma com categoria e valor não-zero do mesmo sinal da transação original, soma
 * batendo exatamente (em centavos) com o valor total. Puro e sem estado -- não depende do Angular,
 * só é `Injectable` pra entrar por DI como as outras regras de negócio do app.
 */
@Injectable({ providedIn: 'root' })
export class DivisaoService {
  validar(valorTotal: number, partes: ReadonlyArray<{ categoria: string; valor: number }>): ResultadoValidacaoDivisao {
    if (partes.length < MIN_PARTES || partes.length > MAX_PARTES) {
      return recusar(() => t().divisao.erroQuantidade(MIN_PARTES, MAX_PARTES));
    }
    if (partes.some((parte) => !parte.categoria.trim())) {
      return recusar(() => t().divisao.erroCategoria);
    }
    const sinalTotal = Math.sign(valorTotal);
    if (partes.some((parte) => !Number.isFinite(parte.valor) || emCentavos(parte.valor) === 0 || Math.sign(parte.valor) !== sinalTotal)) {
      return recusar(() => t().divisao.erroSinal);
    }
    const somaCentavos = partes.reduce((soma, parte) => soma + emCentavos(parte.valor), 0);
    if (somaCentavos !== emCentavos(valorTotal)) {
      return recusar(() => t().divisao.erroSoma);
    }
    return { ok: true, erro: null };
  }

  /** Expande transações divididas nas suas partes -- uma linha por parte, com a categoria e o valor
   * dela -- para uso em cálculos agregados (totais, resumo, gráfico, metas, evolução, exportação).
   * Cada parte leva o identificador da transação original, pra reimportação do CSV exportado
   * reconhecer de onde ela veio. Transações sem `partes` passam direto, sem cópia. */
  expandir(transacoes: readonly Transacao[]): Transacao[] {
    const linhas: Transacao[] = [];
    for (const transacao of transacoes) {
      const partes = transacao.partes;
      if (!partes || partes.length === 0) {
        linhas.push(transacao);
        continue;
      }
      for (const parte of partes) {
        linhas.push({
          ...transacao,
          id: parte.id,
          identificador: transacao.identificador ?? transacao.identificadorOriginal ?? transacao.id,
          categoria: parte.categoria,
          valor: parte.valor,
          categoriaCorrigida: false,
          partes: undefined,
        });
      }
    }
    return linhas;
  }

  /** Monta as `ParteTransacao` finais (com id novo por parte) a partir do que o painel de divisão
   * coletou, pra guardar na transação. Não valida -- chame `validar` antes. */
  criarPartes(valores: ReadonlyArray<{ categoria: string; valor: number }>): ParteTransacao[] {
    return valores.map((valor, indice) => ({
      id: `${Date.now()}-parte${indice}-${Math.random().toString(36).slice(2, 8)}`,
      categoria: valor.categoria,
      valor: valor.valor,
    }));
  }
}
