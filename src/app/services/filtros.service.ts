import { Injectable, computed, inject, linkedSignal, signal } from '@angular/core';
import { AlternarCategoriaEvento, AlternarEtiquetaEvento } from '../filtro-transacoes/filtro-transacoes';
import { aoTrocarIdioma, lerDecimal } from '../formato/formato';
import { Categoria } from '../models/transaction';
import { CategoriesService } from './categories.service';
import { DivisaoService } from './divisao.service';
import { PersistenceService } from './persistence.service';
import { TransacoesService } from './transacoes.service';

/** Quantas transações a tabela desenha de cada vez: o tempo de abrir a tela não depende do tamanho do
 * extrato. Contagem, soma, resumo e exportação usam sempre a lista filtrada inteira. */
export const TRANSACOES_POR_PAGINA = 50;

/** Normaliza texto para a busca por descrição: minúsculas, espaços nas pontas removidos e
 * acentos retirados (NFD separa a letra do diacrítico; o regex remove só o diacrítico) -- assim
 * "mercado" acha "Mercadão" e "cafe" acha "Café". */
function normalizarTextoBusca(texto: string): string {
  return texto
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');
}

/** Busca, filtros e página da tabela de transações. */
@Injectable()
export class FiltrosService {
  private readonly categoriesService = inject(CategoriesService);
  private readonly divisaoService = inject(DivisaoService);
  private readonly persistence = inject(PersistenceService);
  private readonly transacoes = inject(TransacoesService);

  readonly buscaDescricao = signal('');
  /** Categorias marcadas no filtro (checkboxes, várias ao mesmo tempo); vazio = nenhum filtro de categoria (mostra todas). */
  readonly filtroCategorias = signal<ReadonlySet<Categoria>>(new Set());
  /** Atalho "só sem categoria": quando ligado, ignora `filtroCategorias` e mostra só a categoria "Outros"
   * (mesma convenção já usada no rótulo do filtro antigo -- "Outros" é exibido como "Sem categoria"). */
  readonly filtroSemCategoria = signal(false);
  /** Etiquetas marcadas no filtro (checkboxes, várias ao mesmo tempo, união entre elas -- mesma
   * convenção do filtro de categoria); vazio = nenhum filtro de etiqueta (mostra todas). */
  readonly filtroEtiquetas = signal<ReadonlySet<string>>(new Set());
  /** Texto bruto dos campos de valor mínimo/máximo (controlados), para o número inválido não travar
   * a digitação -- o valor numérico efetivo usado no filtro vem de `filtroValorMin`/`filtroValorMax`. */
  readonly filtroValorMinTexto = signal('');
  readonly filtroValorMaxTexto = signal('');
  readonly filtroValorMin = signal<number | null>(null);
  readonly filtroValorMax = signal<number | null>(null);
  /** Mês escolhido no filtro, persistido localmente para voltar ao reabrir a página. */
  readonly filtroMes = signal<string>(this.persistence.carregarFiltroMes());

  constructor() {
    aoTrocarIdioma((reescrever) => {
      this.filtroValorMinTexto.update(reescrever);
      this.filtroValorMaxTexto.update(reescrever);
    });
  }

  /** Nomes de categoria oferecidos nas checkboxes do filtro: ativas, exceto "Outros" -- "só sem
   * categoria" é o atalho dedicado para ela (ver `filtroSemCategoria`), não faz sentido escolhê-la
   * das duas formas ao mesmo tempo. */
  readonly categoriasParaFiltro = computed(() =>
    this.categoriesService.categorias()
      .filter((categoria) => !categoria.arquivada && categoria.nome !== this.categoriesService.nomeDaPadrao('Outros'))
      .map((categoria) => categoria.nome),
  );

  /** Transações após busca por descrição (ignora acentos e maiúsculas/minúsculas) + filtro de
   * categoria (várias, ou "só sem categoria") + faixa de valor + filtro de mês (o "recorte" da busca). */
  readonly filtradas = computed(() => {
    const busca = normalizarTextoBusca(this.buscaDescricao());
    const etiquetasSelecionadas = this.filtroEtiquetas();
    const valorMin = this.filtroValorMin();
    const valorMax = this.filtroValorMax();
    const mes = this.filtroMes();
    return this.transacoes.lista().filter((transacao) => {
      if (busca && !normalizarTextoBusca(transacao.descricao).includes(busca)) {
        return false;
      }
      if (!(transacao.partes ?? [transacao]).some((item) => this.passaNoFiltroCategoria(item.categoria))) {
        return false;
      }
      if (etiquetasSelecionadas.size > 0 && !(transacao.etiquetas ?? []).some((etiqueta) => etiquetasSelecionadas.has(etiqueta))) {
        return false;
      }
      if (valorMin !== null && transacao.valor < valorMin) {
        return false;
      }
      if (valorMax !== null && transacao.valor > valorMax) {
        return false;
      }
      if (mes !== 'todos' && transacao.data.slice(0, 7) !== mes) {
        return false;
      }
      return true;
    });
  });

  /** Filtro de categoria da tela (várias, ou "só sem categoria"); sem filtro, passa tudo. */
  private passaNoFiltroCategoria(categoria: Categoria): boolean {
    if (this.filtroSemCategoria()) {
      return categoria === this.categoriesService.nomeDaPadrao('Outros');
    }
    const selecionadas = this.filtroCategorias();
    return selecionadas.size === 0 || selecionadas.has(categoria);
  }

  /** Soma dos valores do recorte filtrado (não do total geral importado). De uma transação dividida
   * conta só as partes das categorias filtradas. */
  readonly totalFiltrado = computed(() =>
    this.filtradasExpandidas().reduce((soma, transacao) => soma + transacao.valor, 0),
  );

  /** Há algum filtro (busca, categoria, sem categoria, valor ou mês) diferente do padrão — controla
   * se o botão "Limpar filtros" aparece. */
  readonly existemFiltrosAtivos = computed(
    () =>
      this.buscaDescricao().trim() !== '' ||
      this.filtroCategorias().size > 0 ||
      this.filtroSemCategoria() ||
      this.filtroEtiquetas().size > 0 ||
      this.filtroValorMin() !== null ||
      this.filtroValorMax() !== null ||
      this.filtroMes() !== 'todos',
  );

  /** `filtradas` expandida pelas partes de cada divisão -- base dos cálculos abaixo da
   * tabela (resumo por categoria e download do resumo mensal), que precisam contar cada parte na
   * sua própria categoria em vez da transação original inteira. Com filtro de categoria, ficam só
   * as partes das categorias escolhidas. */
  readonly filtradasExpandidas = computed(() =>
    this.divisaoService
      .expandir(this.filtradas())
      .filter((transacao) => this.passaNoFiltroCategoria(transacao.categoria)),
  );

  readonly totalPaginas = computed(() => Math.max(1, Math.ceil(this.filtradas().length / TRANSACOES_POR_PAGINA)));

  /** Página pedida (a partir de 1). Mudar a busca ou um filtro volta à primeira; corrigir uma transação, não. */
  private readonly paginaPedida = linkedSignal<unknown, number>({
    source: () => [
      this.buscaDescricao(),
      this.filtroCategorias(),
      this.filtroSemCategoria(),
      this.filtroEtiquetas(),
      this.filtroValorMin(),
      this.filtroValorMax(),
      this.filtroMes(),
    ],
    computation: () => 1,
  });

  /** Página na tela: nunca além da última, que muda quando a lista encolhe. */
  readonly pagina = computed(() => Math.min(this.paginaPedida(), this.totalPaginas()));

  /** Posição, na lista filtrada, da primeira transação da página. */
  readonly inicioDaPagina = computed(() => (this.pagina() - 1) * TRANSACOES_POR_PAGINA);

  readonly daPagina = computed(() => this.filtradas().slice(this.inicioDaPagina(), this.inicioDaPagina() + TRANSACOES_POR_PAGINA));

  irParaPagina(pagina: number): void {
    this.paginaPedida.set(Math.min(Math.max(1, pagina), this.totalPaginas()));
  }

  /** Mostra a página onde está a transação de posição `indice` na lista filtrada. */
  mostrar(indice: number): void {
    this.irParaPagina(Math.floor(indice / TRANSACOES_POR_PAGINA) + 1);
  }

  /** Mês e etiqueta que não têm mais nenhuma transação saem do filtro: a tela não teria como desmarcá-los. */
  soltarSemDados(): void {
    if (this.filtroMes() !== 'todos' && !this.transacoes.mesesDisponiveis().includes(this.filtroMes())) {
      this.filtroMes.set('todos');
    }
    const conhecidas = this.transacoes.etiquetasConhecidas();
    if ([...this.filtroEtiquetas()].some((etiqueta) => !conhecidas.includes(etiqueta))) {
      this.filtroEtiquetas.update((atual) => new Set([...atual].filter((etiqueta) => conhecidas.includes(etiqueta))));
    }
  }

  atualizarBusca(valor: string): void {
    this.buscaDescricao.set(valor);
  }

  /** Marca ou desmarca uma categoria no filtro (checkbox) -- várias podem ficar marcadas ao mesmo tempo. */
  atualizarFiltroCategoria(evento: AlternarCategoriaEvento): void {
    this.filtroCategorias.update((atual) => {
      const novo = new Set(atual);
      if (evento.selecionada) {
        novo.add(evento.categoria);
      } else {
        novo.delete(evento.categoria);
      }
      return novo;
    });
  }

  atualizarFiltroSemCategoria(valor: boolean): void {
    this.filtroSemCategoria.set(valor);
  }

  /** Marca ou desmarca uma etiqueta no filtro (checkbox) -- várias podem ficar marcadas ao mesmo
   * tempo (união entre elas: mostra a transação que tiver QUALQUER uma das etiquetas marcadas). */
  atualizarFiltroEtiqueta(evento: AlternarEtiquetaEvento): void {
    this.filtroEtiquetas.update((atual) => {
      const novo = new Set(atual);
      if (evento.selecionada) {
        novo.add(evento.etiqueta);
      } else {
        novo.delete(evento.etiqueta);
      }
      return novo;
    });
  }

  /** Converte o texto digitado no campo de valor mínimo/máximo em número -- campo vazio ou não
   * numérico vira null (sem limite), nunca bloqueia o filtro com NaN. */
  atualizarFiltroValorMin(texto: string): void {
    this.filtroValorMinTexto.set(texto);
    this.filtroValorMin.set(lerDecimal(texto));
  }

  atualizarFiltroValorMax(texto: string): void {
    this.filtroValorMaxTexto.set(texto);
    this.filtroValorMax.set(lerDecimal(texto));
  }

  atualizarFiltroMes(valor: string): void {
    this.filtroMes.set(valor);
    this.persistence.salvarFiltroMes(valor);
  }

  /** Volta busca e filtros ao estado inicial. */
  limpar(): void {
    this.buscaDescricao.set('');
    this.filtroCategorias.set(new Set());
    this.filtroSemCategoria.set(false);
    this.filtroEtiquetas.set(new Set());
    this.filtroValorMinTexto.set('');
    this.filtroValorMaxTexto.set('');
    this.filtroValorMin.set(null);
    this.filtroValorMax.set(null);
    this.filtroMes.set('todos');
    this.persistence.salvarFiltroMes('todos');
  }

  /** A categoria mudou de nome: o filtro que a usava acompanha. */
  trocarCategoria(de: Categoria, para: Categoria): void {
    if (this.filtroCategorias().has(de)) {
      this.filtroCategorias.update((atual) => new Set([...atual].map((nome) => (nome === de ? para : nome))));
    }
  }

  /** A etiqueta mudou de nome (ou, com null, deixou de existir). */
  trocarEtiqueta(de: string, para: string | null): void {
    if (this.filtroEtiquetas().has(de)) {
      const outras = [...this.filtroEtiquetas()].filter((etiqueta) => etiqueta !== de);
      this.filtroEtiquetas.set(new Set(para === null ? outras : [...outras, para]));
    }
  }
}
