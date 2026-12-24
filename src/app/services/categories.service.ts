import { Injectable, computed, inject, signal } from '@angular/core';
import { t } from '../idioma/idioma';
import { Categoria } from '../models/transaction';
import { CategoriaItem, categoriasPadrao } from '../models/category';
import { encontrarCategoria, NomesAntigos } from './nomes-categoria';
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
  private readonly _categorias = signal<CategoriaItem[]>(this.ouPadrao(this.persistence.carregarCategorias()));
  private readonly _nomesAntigos = signal<NomesAntigos>(this.persistence.carregarNomesAntigos());

  readonly categorias = this._categorias.asReadonly();
  readonly categoriasAtivas = computed(() => this._categorias().filter((categoria) => !categoria.arquivada));
  readonly nomesAtivos = computed(() => this.categoriasAtivas().map((categoria) => categoria.nome));

  /** Nome mostrado das categorias de fábrica que ainda têm o nome de fábrica, no idioma da tela. */
  private readonly traduzidas = computed(() => {
    const nomes = new Map<Categoria, string>();
    for (const categoria of this._categorias()) {
      const traduzido = this.rotuloDe(categoria);
      if (traduzido !== categoria.nome) {
        nomes.set(categoria.nome, traduzido);
      }
    }
    return nomes;
  });

  constructor() {
    this.persistence.acompanhar('categorias', (categorias) => this._categorias.set(this.ouPadrao(categorias)));
    this.persistence.acompanhar('nomes-antigos', (nomes) => this._nomesAntigos.set(nomes));
  }

  /** Sem nenhuma categoria salva, vale a lista padrão. */
  private ouPadrao(salvas: CategoriaItem[]): CategoriaItem[] {
    return salvas.length > 0 ? salvas : categoriasPadrao();
  }

  /**
   * Como mostrar uma categoria. Só o texto na tela muda com o idioma: o nome guardado, que é o que as
   * transações, regras, metas, filtros e arquivos usam, continua o mesmo. Categoria criada ou renomeada
   * pela pessoa aparece como ela escreveu.
   */
  rotulo(nome: Categoria): string {
    return this.traduzidas().get(nome) ?? nome;
  }

  /** Mesmo papel de `rotulo`, a partir do item. O id de uma categoria de fábrica é o nome dela: se os dois
   * ainda são iguais, ninguém a renomeou. Se outra já se chama como a tradução, fica o nome guardado, para
   * não aparecerem duas iguais. */
  rotuloDe({ id, nome }: CategoriaItem): string {
    const padrao: Record<string, string> = t().categoriasPadrao;
    if (id !== nome || !Object.hasOwn(padrao, nome)) {
      return nome;
    }
    const traduzido = padrao[nome];
    const usado = this._categorias().some((outra) => outra.id !== id && outra.nome.toLowerCase() === traduzido.toLowerCase());
    return usado ? nome : traduzido;
  }

  /** Nomes a oferecer num seletor: as ativas, mais a categoria atual mesmo que tenha sido arquivada (pra não quebrar a seleção já feita). */
  opcoesParaSelecao(categoriaAtual: string): string[] {
    const ativos = this.nomesAtivos();
    return ativos.includes(categoriaAtual) ? ativos : [...ativos, categoriaAtual];
  }

  /** Já há uma categoria com esse nome, seja o guardado ou o que aparece na tela. */
  existeNome(nome: string, ignorarId?: string): boolean {
    const normalizado = nome.trim().toLowerCase();
    return this._categorias().some(
      (categoria) =>
        categoria.id !== ignorarId && [categoria.nome, this.rotulo(categoria.nome)].some((usado) => usado.toLowerCase() === normalizado),
    );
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
    if (!atual || !nomeLimpo || nomeLimpo === atual.nome || nomeLimpo === this.rotuloDe(atual) || this.existeNome(nomeLimpo, id)) {
      return null;
    }
    const nomeAnterior = atual.nome;
    this.guardarNomesAntigos({ ...this._nomesAntigos(), [nomeAnterior]: id });
    this._categorias.update((lista) => lista.map((categoria) => (categoria.id === id ? { ...categoria, nome: nomeLimpo } : categoria)));
    this.persistir();
    return nomeAnterior;
  }

  /**
   * Volta ao nome de antes da renomeação. Retorna false (sem efeito) se a categoria já mudou de nome
   * de novo, ou se outra que já existia na época (`idsNaEpoca`) ficou com o nome antigo. Uma criada
   * depois com o nome antigo é absorvida, para não sobrarem duas iguais.
   */
  desfazerRenomeacao(id: string, nomeNovo: string, nomeAnterior: string, idsNaEpoca: ReadonlySet<string>): boolean {
    const atual = this._categorias().find((categoria) => categoria.id === id);
    const donas = this._categorias().filter((item) => item.id !== id && item.nome.toLowerCase() === nomeAnterior.toLowerCase());
    if (atual?.nome !== nomeNovo || donas.some((item) => idsNaEpoca.has(item.id))) {
      return false;
    }
    const antigos = Object.entries(this._nomesAntigos()).map(([nome, dono]) => [nome, donas.some((item) => item.id === dono) ? id : dono]);
    this.guardarNomesAntigos({ ...Object.fromEntries(antigos), [nomeNovo]: id });
    this.restaurarCategorias(
      this._categorias()
        .filter((item) => !donas.includes(item))
        .map((item) => (item.id === id ? { ...item, nome: nomeAnterior } : item)),
    );
    return true;
  }

  /** Nome atual de uma categoria padrão, que pode ter sido renomeada. */
  nomeDaPadrao(nome: Categoria): Categoria {
    return this._categorias().find((categoria) => categoria.id === nome)?.nome ?? nome;
  }

  /** Guarda a que categoria cada nome se refere agora. A função devolvida diz como ela se chama
   * no momento da chamada, mesmo que tenha sido renomeada (aqui ou em outra aba) nesse meio-tempo. */
  prepararTradutor(): (nome: Categoria) => Categoria {
    const [categorias, antigos] = [this._categorias(), this._nomesAntigos()];
    return (nome) => {
      const id = encontrarCategoria(nome, categorias, antigos)?.id;
      return this._categorias().find((categoria) => categoria.id === id)?.nome ?? nome;
    };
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
    this._categorias.set(categoriasPadrao());
    this.persistir();
  }

  private guardarNomesAntigos(nomes: NomesAntigos): void {
    this._nomesAntigos.set(nomes);
    this.persistence.salvarNomesAntigos(nomes);
  }

  private persistir(): void {
    this.persistence.salvarCategorias(this._categorias());
  }
}
