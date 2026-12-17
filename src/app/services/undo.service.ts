import { Injectable, computed, signal } from '@angular/core';

/** Tipo da ação desfazível, usado só para a mensagem de aviso exibida ao desfazer. */
export type TipoAcaoDesfazer = 'correcao' | 'regra' | 'categoria';

export interface AcaoDesfazer {
  readonly tipo: TipoAcaoDesfazer;
  /** Texto curto descrevendo a ação, usado no aviso "<descrição> desfeito." */
  readonly descricao: string;
  /** Reverte o estado para como estava antes da ação. */
  readonly restaurar: () => void;
}

/** Limite da pilha de desfazer: ações mais antigas que isso são descartadas em memória (nunca persistidas). */
export const LIMITE_PILHA_DESFAZER = 20;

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
