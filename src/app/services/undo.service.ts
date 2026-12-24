import { Injectable, computed, signal } from '@angular/core';
import { Categoria, Transacao } from '../models/transaction';
import { iguais } from './juntar';
import { trocarCategoria } from './nomes-categoria';

/** Tipo da ação desfazível, usado só para a mensagem de aviso exibida ao desfazer. */
export type TipoAcaoDesfazer = 'correcao' | 'regra' | 'categoria' | 'divisao' | 'etiqueta' | 'nota' | 'importacao';

export interface AcaoDesfazer {
  readonly tipo: TipoAcaoDesfazer;
  /** Texto curto descrevendo a ação, usado no aviso "<descrição> desfeito." (só quando algo de fato mudou) */
  readonly descricao: string;
  /** Reverte o estado para como estava antes da ação. */
  readonly restaurar: () => void;
}

/** Limite da pilha de desfazer: ações mais antigas que isso são descartadas em memória (nunca persistidas). */
export const LIMITE_PILHA_DESFAZER = 20;

/**
 * Compara a lista antes e depois de uma ação e devolve a função que desfaz só essa diferença numa
 * lista qualquer: mexe apenas nos campos que a ação mudou, nas transações que ela mudou. O que foi
 * importado depois continua na lista, o que já não existe não volta, e um campo alterado de novo
 * depois da ação fica com o valor mais recente. `nomeAtual` diz como se chama hoje uma categoria da
 * época da ação: renomear não conta como alterar de novo.
 */
export function prepararReversao(
  antes: Transacao[],
  depois: Transacao[],
  nomeAtual: (nome: Categoria) => Categoria = (nome) => nome,
): (atual: Transacao[]) => Transacao[] {
  const antesPorId = new Map(antes.map((item) => [item.id, item]));
  const mudancas = new Map<string, { campos: (keyof Transacao)[]; velha: Transacao; nova: Transacao }>();
  for (const nova of depois) {
    const velha = antesPorId.get(nova.id);
    if (!velha || velha === nova) {
      continue;
    }
    const campos = [...new Set([...Object.keys(velha), ...Object.keys(nova)])] as (keyof Transacao)[];
    mudancas.set(nova.id, { campos: campos.filter((campo) => !iguais(velha[campo], nova[campo])), velha, nova });
  }
  return (atual) =>
    atual.map((item) => {
      const mudanca = mudancas.get(item.id);
      if (!mudanca) {
        return item;
      }
      const [de, para] = [mudanca.velha, mudanca.nova].map((versao) => trocarCategoria(versao, nomeAtual));
      const aReverter = mudanca.campos.filter((campo) => iguais(item[campo], para[campo]));
      return aReverter.length === 0 ? item : { ...item, ...Object.fromEntries(aReverter.map((campo) => [campo, de[campo]])) };
    });
}

/**
 * Pilha de ações desfazíveis (correções de categoria e edições de regra), mantida
 * só em memória — não sobrevive a um recarregar de página.
 */
@Injectable({ providedIn: 'root' })
export class UndoService {
  private readonly _pilha = signal<AcaoDesfazer[]>([]);
  readonly pilha = this._pilha.asReadonly();
  readonly podeDesfazer = computed(() => this._pilha().length > 0);

  empilhar(acao: AcaoDesfazer): void {
    this._pilha.update((lista) => {
      const nova = [...lista, acao];
      return nova.length > LIMITE_PILHA_DESFAZER ? nova.slice(nova.length - LIMITE_PILHA_DESFAZER) : nova;
    });
  }

  /** Desfaz a última ação da pilha, executando sua restauração. Retorna a ação desfeita, ou null se a pilha estava vazia. */
  desfazer(): AcaoDesfazer | null {
    const lista = this._pilha();
    if (lista.length === 0) {
      return null;
    }
    const ultima = lista[lista.length - 1];
    this._pilha.set(lista.slice(0, -1));
    ultima.restaurar();
    return ultima;
  }

  limpar(): void {
    this._pilha.set([]);
  }
}
