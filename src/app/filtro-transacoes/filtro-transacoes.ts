import { Component, ElementRef, effect, input, output, signal, viewChild } from '@angular/core';
import { t } from '../idioma/idioma';
import { ButtonComponent, CheckboxComponent } from 'ng-m3';
import { Categoria } from '../models/transaction';
import { ReaisPipe } from '../formato/formato';
import { NomeCategoriaPipe } from '../nome-categoria/nome-categoria';

/** Evento de um clique numa checkbox de categoria: qual categoria e o novo estado (marcada ou não). */
export interface AlternarCategoriaEvento {
  categoria: Categoria;
  selecionada: boolean;
}

/** Evento de um clique numa checkbox de etiqueta: qual etiqueta e o novo estado (marcada ou não). */
export interface AlternarEtiquetaEvento {
  etiqueta: string;
  selecionada: boolean;
}

/**
 * Painel de busca e filtro das transações importadas: texto da descrição (ignora acentos e
 * maiúsculas/minúsculas), várias categorias ao mesmo tempo, atalho "só sem categoria" e faixa de
 * valor (mínimo/máximo). Não guarda estado -- recebe os valores atuais por input e emite a
 * intenção de mudança por output, como `app-painel-resumo`; quem decide e persiste o filtro é o
 * `App` (mesmo padrão já usado para busca/categoria/mês antes deste componente existir).
 */
@Component({
  selector: 'app-filtro-transacoes',
  imports: [NomeCategoriaPipe, ReaisPipe, ButtonComponent, CheckboxComponent],
  templateUrl: './filtro-transacoes.html',
  styleUrl: './filtro-transacoes.css',
})
export class FiltroTransacoesComponent {
  protected readonly t = t;
  readonly busca = input.required<string>();
  readonly categoriasDisponiveis = input.required<Categoria[]>();
  readonly categoriasSelecionadas = input.required<ReadonlySet<Categoria>>();
  readonly somenteSemCategoria = input.required<boolean>();
  /** Etiquetas usadas em ao menos uma transação (vem de `app.ts/etiquetasConhecidas`); [] = nenhuma etiqueta criada ainda. */
  readonly etiquetasDisponiveis = input.required<string[]>();
  readonly etiquetasSelecionadas = input.required<ReadonlySet<string>>();
  readonly valorMinTexto = input.required<string>();
  readonly valorMaxTexto = input.required<string>();
  readonly contagem = input.required<number>();
  readonly total = input.required<number>();
  readonly temFiltrosAtivos = input.required<boolean>();

  readonly buscaChange = output<string>();
  readonly categoriaToggle = output<AlternarCategoriaEvento>();
  readonly etiquetaToggle = output<AlternarEtiquetaEvento>();
  readonly somenteSemCategoriaChange = output<boolean>();
  readonly valorMinChange = output<string>();
  readonly valorMaxChange = output<string>();
  readonly limpar = output<void>();

  /** A saída `change` do `iu-checkbox` tem o nome do evento do navegador, e o Angular entrega os dois: o
   * novo estado (true ou false) e, logo depois, o evento em si. Só o primeiro diz se foi marcado; tratar o
   * segundo como "marcado" impediria desmarcar. */
  protected aoAlternarCategoria(categoria: Categoria, selecionada: unknown): void {
    if (typeof selecionada === 'boolean') {
      this.categoriaToggle.emit({ categoria, selecionada });
    }
  }

  protected aoAlternarEtiqueta(etiqueta: string, selecionada: unknown): void {
    if (typeof selecionada === 'boolean') {
      this.etiquetaToggle.emit({ etiqueta, selecionada });
    }
  }

  protected aoAlternarSemCategoria(selecionada: unknown): void {
    if (typeof selecionada === 'boolean') {
      this.somenteSemCategoriaChange.emit(selecionada);
    }
  }

  /** Os filtros menos usados ficam recolhidos para a lista aparecer logo; abrem sozinhos quando um
   * deles está valendo, e só a pessoa fecha. */
  protected readonly maisFiltrosAbertos = signal(false);
  private readonly abrirQuandoValendo = effect(() => {
    const valendo =
      this.categoriasSelecionadas().size > 0 ||
      this.etiquetasSelecionadas().size > 0 ||
      this.somenteSemCategoria() ||
      this.valorMinTexto() !== '' ||
      this.valorMaxTexto() !== '';
    if (valendo) {
      this.maisFiltrosAbertos.set(true);
    }
  });

  private readonly listaCategoriasEl = viewChild<ElementRef<HTMLElement>>('listaCategorias');

  /** Tabindex roving no grupo de checkboxes de categoria (+ "Só sem categoria"): o grupo inteiro
   * vira 1 parada só de Tab (só o item ativo tem tabindex="0", o resto fica em "-1") e as setas
   * movem o foco dentro dele -- mesmo padrão já usado pra navegar entre linhas da tabela
   * (ver GradeTransacoesDirective), só que aqui os itens são `md-checkbox` (custom element do
   * @material/web dentro de `iu-checkbox`, sem input próprio pra isso), por isso o tabIndex é
   * lido/escrito direto no DOM em vez de via binding de template. Roda de novo sempre que a lista
   * de categorias ou o estado "somente sem categoria" mudar (checkboxes somem/desabilitam).
   */
  private readonly sincronizarTabindexGrupo = effect(() => {
    this.categoriasDisponiveis();
    this.somenteSemCategoria();
    queueMicrotask(() => this.aplicarTabindexRoving());
  });

  private obterItensDoGrupo(): HTMLElement[] {
    const raiz = this.listaCategoriasEl()?.nativeElement;
    if (!raiz) return [];
    return Array.from(raiz.querySelectorAll<HTMLElement>('md-checkbox'));
  }

  private aplicarTabindexRoving(): void {
    const itens = this.obterItensDoGrupo();
    const habilitados = itens.filter((el) => !(el as unknown as { disabled?: boolean }).disabled);
    if (habilitados.length === 0) return;
    const ativo = document.activeElement;
    const focado = habilitados.find((el) => el === ativo);
    const comTabindexZero = habilitados.find((el) => el.tabIndex === 0);
    const escolhido = focado ?? comTabindexZero ?? habilitados[0];
    for (const el of itens) {
      el.tabIndex = el === escolhido ? 0 : -1;
    }
  }

  /** ←/↑ e →/↓ andam entre os itens habilitados do grupo sem precisar de Tab; Home/End vão direto
   * pro primeiro/último. Ignora a tecla se ela não veio de um `md-checkbox` do próprio grupo (o
   * keydown de outro controle dentro do fieldset -- ex.: nenhum hoje, mas robusto a futuros --
   * não deveria mover o foco do grupo). */
  aoTeclaNoGrupo(event: KeyboardEvent): void {
    const alvo = (event.target as HTMLElement)?.closest?.('md-checkbox');
    if (!alvo) return;

    const itens = this.obterItensDoGrupo();
    const habilitados = itens.filter((el) => !(el as unknown as { disabled?: boolean }).disabled);
    const indiceAtual = habilitados.indexOf(alvo as HTMLElement);
    if (indiceAtual === -1) return;

    let proximoIndice: number | null = null;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      proximoIndice = Math.min(indiceAtual + 1, habilitados.length - 1);
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      proximoIndice = Math.max(indiceAtual - 1, 0);
    } else if (event.key === 'Home') {
      proximoIndice = 0;
    } else if (event.key === 'End') {
      proximoIndice = habilitados.length - 1;
    } else {
      return;
    }

    if (proximoIndice === indiceAtual) return;
    event.preventDefault();
    const proximo = habilitados[proximoIndice];
    for (const el of itens) {
      el.tabIndex = el === proximo ? 0 : -1;
    }
    proximo.focus();
  }

  estaSelecionada(categoria: Categoria): boolean {
    return this.categoriasSelecionadas().has(categoria);
  }

  estaEtiquetaSelecionada(etiqueta: string): boolean {
    return this.etiquetasSelecionadas().has(etiqueta);
  }
}
