import { Injectable, computed, inject, signal } from '@angular/core';
import { CATEGORIAS } from '../models/transaction';
import { CategoriaItem } from '../models/category';
import { PersistenceService } from './persistence.service';

/**
 * Categorias são hoje editáveis pelo usuário: criar, renomear e arquivar.
 * A lista é semeada com as categorias padrão (CATEGORIAS) na primeira
 * execução e, a partir daí, persistida localmente (localStorage) a cada
 * mutação — igual ao padrão do RulesService.
 *
 * Arquivar some a categoria das sugestões/seletores de novas escolhas, mas
 * nunca apaga nada: transações e regras que já usam aquele nome continuam
 * mostrando o histórico normalmente.
 */
@Injectable({ providedIn: 'root' })
export class CategoriesService {
  private readonly persistence = inject(PersistenceService);
  private readonly _categorias = signal<CategoriaItem[]>(this.carregarOuSemear());

  readonly categorias = this._categorias.asReadonly();
  readonly categoriasAtivas = computed(() => this._categorias().filter((categoria) => !categoria.arquivada));
  readonly nomesAtivos = computed(() => this.categoriasAtivas().map((categoria) => categoria.nome));

  private carregarOuSemear(): CategoriaItem[] {
    const persistidas = this.persistence.carregarCategorias();
    if (persistidas.length > 0) {
      return persistidas;
    }
    return CATEGORIAS.map((nome) => ({ id: nome, nome, arquivada: false }));
  }

  /** Nomes a oferecer num seletor: as ativas, mais a categoria atual mesmo que tenha sido arquivada (pra não quebrar a seleção já feita). */
  opcoesParaSelecao(categoriaAtual: string): string[] {
    const ativos = this.nomesAtivos();
    return ativos.includes(categoriaAtual) ? ativos : [...ativos, categoriaAtual];
  }

  existeNome(nome: string, ignorarId?: string): boolean {
    const normalizado = nome.trim().toLowerCase();
    return this._categorias().some((categoria) => categoria.id !== ignorarId && categoria.nome.toLowerCase() === normalizado);
  }

  /** Cria uma categoria nova. Retorna null se o nome for vazio ou já existir (case-insensitive). */
  criar(nome: string): CategoriaItem | null {
    const nomeLimpo = nome.trim();
    if (!nomeLimpo || this.existeNome(nomeLimpo)) {
      return null;
    }
    const nova: CategoriaItem = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      nome: nomeLimpo,
      arquivada: false,
    };
    this._categorias.update((lista) => [...lista, nova]);
    this.persistir();
    return nova;
  }

  /** Renomeia a categoria. Retorna o nome anterior quando a mudança é aplicada, ou null se inválida/sem mudança (nome vazio, igual ao atual, ou já usado por outra). */
  renomear(id: string, novoNome: string): string | null {
    const nomeLimpo = novoNome.trim();
    const atual = this._categorias().find((categoria) => categoria.id === id);
    if (!atual || !nomeLimpo || atual.nome === nomeLimpo || this.existeNome(nomeLimpo, id)) {
      return null;
    }
    const nomeAnterior = atual.nome;
    this._categorias.update((lista) => lista.map((categoria) => (categoria.id === id ? { ...categoria, nome: nomeLimpo } : categoria)));
    this.persistir();
    return nomeAnterior;
  }

  /** Arquiva a categoria. Retorna false (sem efeito) se ela já estiver arquivada ou for a última categoria ativa — sempre precisa sobrar ao menos uma ativa pra categorizar algo novo. */
  arquivar(id: string): boolean {
    const atual = this._categorias().find((categoria) => categoria.id === id);
    if (!atual || atual.arquivada) {
      return false;
    }
    if (this.categoriasAtivas().length <= 1) {
      return false;
    }
    this._categorias.update((lista) => lista.map((categoria) => (categoria.id === id ? { ...categoria, arquivada: true } : categoria)));
    this.persistir();
    return true;
  }

  desarquivar(id: string): void {
    this._categorias.update((lista) => lista.map((categoria) => (categoria.id === id ? { ...categoria, arquivada: false } : categoria)));
    this.persistir();
  }

  /** Substitui a lista inteira por um snapshot anterior (usado para desfazer uma renomeação/arquivamento). */
  restaurarCategorias(categorias: CategoriaItem[]): void {
    this._categorias.set(categorias);
    this.persistir();
  }

  /** Volta à lista padrão de fábrica, descartando categorias personalizadas e arquivamentos (usado pelo "apagar tudo"). */
  restaurarPadrao(): void {
    this._categorias.set(CATEGORIAS.map((nome) => ({ id: nome, nome, arquivada: false })));
    this.persistir();
  }

  private persistir(): void {
    this.persistence.salvarCategorias(this._categorias());
  }
}
