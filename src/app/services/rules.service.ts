import { Injectable, inject, signal } from '@angular/core';
import { Categoria } from '../models/transaction';
import { RegraCategorizacao } from '../models/rule';
import { PersistenceService } from './persistence.service';

/**
 * Regras aprendidas a partir de correções do usuário. A ordem da lista é a
 * prioridade: em caso de duas regras casarem o mesmo texto, a primeira
 * (índice menor) vence. Regras novas entram no topo (prioridade máxima).
 *
 * As regras são persistidas localmente (localStorage) a cada mutação.
 */
@Injectable({ providedIn: 'root' })
export class RulesService {
  private readonly persistence = inject(PersistenceService);
  private readonly _regras = signal<RegraCategorizacao[]>(this.persistence.carregarRegras());
  readonly regras = this._regras.asReadonly();

  sugerir(descricao: string): Categoria | null {
    const texto = descricao.toLowerCase();
    for (const regra of this._regras()) {
      if (texto.includes(regra.padrao.toLowerCase())) {
        return regra.categoria;
      }
    }
    return null;
  }

  /** Cria uma regra nova a partir de uma correção manual, ou atualiza a existente com o mesmo
   * padrão. Retorna a regra criada/atualizada (null se a descrição estiver vazia), para quem
   * precisar do id dela em seguida -- ex.: oferecer generalizar o padrão (ver app.ts). */
  aprender(descricao: string, categoria: Categoria): RegraCategorizacao | null {
    const padrao = descricao.trim();
    if (!padrao) {
      return null;
    }
    const padraoNormalizado = padrao.toLowerCase();
    const existente = this._regras().find((regra) => regra.padrao.toLowerCase() === padraoNormalizado);
    if (existente) {
      this.atualizarCategoria(existente.id, categoria);
      return { ...existente, categoria };
    }
    const nova: RegraCategorizacao = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      padrao,
      categoria,
    };
    this._regras.update((lista) => [nova, ...lista]);
    this.persistir();
    return nova;
  }

  atualizarPadrao(id: string, padrao: string): void {
    const padraoLimpo = padrao.trim();
    if (!padraoLimpo) {
      return;
    }
    this._regras.update((lista) => lista.map((regra) => (regra.id === id ? { ...regra, padrao: padraoLimpo } : regra)));
    this.persistir();
  }

  atualizarCategoria(id: string, categoria: Categoria): void {
    this._regras.update((lista) => lista.map((regra) => (regra.id === id ? { ...regra, categoria } : regra)));
    this.persistir();
  }

  remover(id: string): void {
    this._regras.update((lista) => lista.filter((regra) => regra.id !== id));
    this.persistir();
  }

  moverParaCima(id: string): void {
    this._regras.update((lista) => {
      const indice = lista.findIndex((regra) => regra.id === id);
      if (indice <= 0) {
        return lista;
      }
      const copia = [...lista];
      [copia[indice - 1], copia[indice]] = [copia[indice], copia[indice - 1]];
      return copia;
    });
    this.persistir();
  }

  moverParaBaixo(id: string): void {
    this._regras.update((lista) => {
      const indice = lista.findIndex((regra) => regra.id === id);
      if (indice === -1 || indice >= lista.length - 1) {
        return lista;
      }
      const copia = [...lista];
      [copia[indice + 1], copia[indice]] = [copia[indice], copia[indice + 1]];
      return copia;
    });
    this.persistir();
  }

  /** Remove todas as regras (usado pelo "apagar tudo" da tela principal). */
  limpar(): void {
    this._regras.set([]);
    this.persistir();
  }

  /** Substitui a lista inteira de regras por um snapshot anterior (usado para desfazer). */
  restaurarRegras(regras: RegraCategorizacao[]): void {
    this._regras.set(regras);
    this.persistir();
  }

  /** Atualiza todas as regras que apontam pra uma categoria renomeada (usado pelo CategoriesService.renomear). */
  renomearCategoriaEmRegras(nomeAnterior: Categoria, nomeNovo: Categoria): void {
    this._regras.update((lista) =>
      lista.map((regra) => (regra.categoria === nomeAnterior ? { ...regra, categoria: nomeNovo } : regra)),
    );
    this.persistir();
  }

  private persistir(): void {
    this.persistence.salvarRegras(this._regras());
  }
}
