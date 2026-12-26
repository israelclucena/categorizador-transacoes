import {
  Component,
  Injector,
  CUSTOM_ELEMENTS_SCHEMA,
  ElementRef,
  HostBinding,
  HostListener,
  Signal,
  computed,
  afterNextRender,
  afterRenderEffect,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { ButtonComponent, ChipComponent, IconButtonComponent, ListComponent, ListItemComponent, SelectComponent } from 'ng-m3';
import { Idioma, escolherIdioma, mensagem, t } from './idioma/idioma';
import { CATEGORIAS, Categoria, ParteTransacao, Transacao } from './models/transaction';
import { RegraCategorizacao } from './models/rule';
import { AlternarCategoriaEvento, AlternarEtiquetaEvento, FiltroTransacoesComponent } from './filtro-transacoes/filtro-transacoes';
import { AvisoParecidasComponent } from './aviso-parecidas/aviso-parecidas';
import { BackupDadosComponent } from './backup-dados/backup-dados';
import { DividirTransacaoComponent } from './dividir-transacao/dividir-transacao';
import { EditorEtiquetasComponent } from './editor-etiquetas/editor-etiquetas';
import { GradeTransacoesDirective } from './grade-transacoes/grade-transacoes';
import { AcoesTransacoesComponent } from './acoes-transacoes/acoes-transacoes';
import { OrdemDasDatasComponent } from './ordem-das-datas/ordem-das-datas';
import { PaginadorComponent } from './paginador/paginador';
import { PainelAnalisesComponent } from './painel-analises/painel-analises';
import { PainelResumoComponent } from './painel-resumo/painel-resumo';
import { RenomearEtiquetaEvento } from './total-por-etiqueta/total-por-etiqueta';
import { NomeCategoriaPipe } from './nome-categoria/nome-categoria';
import { PularParaTabelaComponent } from './pular-para-tabela/pular-para-tabela';
import { HistoricoImportacoesComponent } from './historico-importacoes/historico-importacoes';
import { ResumoAnoComponent } from './resumo-ano/resumo-ano';
import { ResumoImpressaoComponent } from './resumo-impressao/resumo-impressao';
import { ResumoMesCategoriaComponent } from './resumo-mes-categoria/resumo-mes-categoria';
import { SeletorIdiomaComponent } from './seletor-idioma/seletor-idioma';
import { AjudaService } from './services/ajuda.service';
import { CategoriesService } from './services/categories.service';
import { LinhasIgnoradasComponent } from './linhas-ignoradas/linhas-ignoradas';
import { ExportService } from './services/export.service';
import { ImportarLoteComponent } from './importar-lote/importar-lote';
import { LinhaLoteNova } from './services/importar-lote.service';
import { ImportacoesService, ItemHistorico } from './services/importacoes.service';
import { PersistenceService } from './services/persistence.service';
import { MetasService } from './services/metas.service';
import { agruparPorCategoria } from './services/agrupar-por-categoria';
import { calcularGasto, calcularProgressoOrcamento, formatarMes, gastoPorCategoria, OrcamentoService } from './services/orcamento.service';
import { detectarRecorrentes, RecorrenciaService } from './services/recorrencia.service';
import { ItemRecorrenteView } from './recorrentes/recorrentes';
import { PlanoRestauracao } from './services/backup.service';
import { RulesFileService } from './services/rules-file.service';
import { RulesService } from './services/rules.service';
import { TemaService } from './services/tema.service';
import { AtualizacaoService } from './services/atualizacao.service';
import { UndoService } from './services/undo.service';
import { trocarCategorias } from './services/nomes-categoria';
import { DataPipe, ReaisPipe, formatarData, formatarPercentual, formatarReais, rotuloMes } from './formato/formato';
import { MensagensService } from './services/mensagens.service';
import { TransacoesService } from './services/transacoes.service';
import { DesfazerService } from './services/desfazer.service';
import { FiltrosService } from './services/filtros.service';
import { CorrecoesService } from './services/correcoes.service';
import { DetalhesService } from './services/detalhes.service';
import { ImportarExtratoService } from './services/importar-extrato.service';
import { ResumoDoMesService } from './services/resumo-do-mes.service';
import { EvolucaoMesesService } from './services/evolucao-meses.service';

@Component({
  selector: 'app-root',
  imports: [
    AvisoParecidasComponent,
    DataPipe,
    NomeCategoriaPipe,
    ReaisPipe,
    ButtonComponent,
    ChipComponent,
    IconButtonComponent,
    ListComponent,
    ListItemComponent,
    SelectComponent,
    BackupDadosComponent,
    DividirTransacaoComponent,
    EditorEtiquetasComponent,
    FiltroTransacoesComponent,
    GradeTransacoesDirective,
    HistoricoImportacoesComponent,
    ImportarLoteComponent,
    LinhasIgnoradasComponent,
    AcoesTransacoesComponent,
    OrdemDasDatasComponent,
    PaginadorComponent,
    PainelAnalisesComponent,
    PainelResumoComponent,
    PularParaTabelaComponent,
    ResumoAnoComponent,
    ResumoImpressaoComponent,
    ResumoMesCategoriaComponent,
    SeletorIdiomaComponent,
  ],
  templateUrl: './app.html',
  styleUrl: './app.css',
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  // Estado desta tela: nasce e some com ela.
  providers: [
    MensagensService,
    TransacoesService,
    DesfazerService,
    FiltrosService,
    CorrecoesService,
    DetalhesService,
    ImportarExtratoService,
    ResumoDoMesService,
    EvolucaoMesesService,
  ],
})
export class App {
  protected readonly t = t;
  protected readonly rotuloMes = rotuloMes;
  private readonly categoriesService = inject(CategoriesService);
  private readonly correcoes = inject(CorrecoesService);
  private readonly desfazerService = inject(DesfazerService);
  private readonly detalhes = inject(DetalhesService);
  private readonly evolucao = inject(EvolucaoMesesService);
  private readonly exportService = inject(ExportService);
  protected readonly filtros = inject(FiltrosService);
  private readonly importacoesService = inject(ImportacoesService);
  protected readonly importar = inject(ImportarExtratoService);
  private readonly injector = inject(Injector);
  private readonly mensagens = inject(MensagensService);
  private readonly metasService = inject(MetasService);
  private readonly orcamentoService = inject(OrcamentoService);
  private readonly persistence = inject(PersistenceService);
  private readonly recorrenciaService = inject(RecorrenciaService);
  private readonly resumoDoMes = inject(ResumoDoMesService);
  private readonly rulesFileService = inject(RulesFileService);
  private readonly rulesService = inject(RulesService);
  private readonly transacoesService = inject(TransacoesService);
  private readonly undoService = inject(UndoService);
  private readonly temaService = inject(TemaService);
  private readonly ajudaService = inject(AjudaService);
  private readonly atualizacaoService = inject(AtualizacaoService);

  protected readonly regras = this.rulesService.regras;
  protected readonly categorias = this.categoriesService.categorias;
  protected readonly metas = this.metasService.metas;
  protected readonly orcamentoMensal = this.orcamentoService.orcamento;
  protected readonly recorrentesDispensadas = this.recorrenciaService.dispensados;
  protected readonly mesOrcamento = formatarMes(this.resumoDoMes.hoje);
  protected readonly podeDesfazer = this.undoService.podeDesfazer;
  protected readonly tema = this.temaService.tema;
  /** Service worker baixou uma versão nova em segundo plano: avisa e deixa recarregar quando o usuário quiser. */
  protected readonly atualizacaoDisponivel = this.atualizacaoService.disponivel;
  /** Painel "Como usar": abre sozinho na primeira visita (sem chave salva) e fica disponível pelo botão de ajuda ou pelo atalho "?". */
  protected readonly ajudaAberta = signal(this.ajudaService.deveAbrirNaPrimeiraVisita);
  private readonly painelAjudaEl = viewChild<ElementRef<HTMLElement>>('painelAjuda');
  private readonly botaoAjudaEl: Signal<ElementRef<HTMLElement> | undefined> = viewChild('botaoAjuda', {
    read: ElementRef,
  });

  /** Ao abrir o painel "Como usar" (auto na 1ª visita, botão ou atalho "?"), o foco vai para o
   * próprio painel — base do focus trap (role="dialog" aria-modal="true" precisa prender o foco). */
  private readonly focarPainelAoAbrirAjuda = effect(() => {
    if (!this.ajudaAberta()) return;
    this.painelAjudaEl()?.nativeElement.focus();
  });

  private readonly linkPularTabelaEl = viewChild<PularParaTabelaComponent>('linkPularTabela');

  @HostBinding('class.tema-escuro')
  protected get temaEscuro(): boolean {
    return this.tema() === 'escuro';
  }
  protected readonly transacoes = this.transacoesService.lista;
  protected readonly transacoesExpandidas = this.transacoesService.expandidas;
  protected readonly mesesDisponiveis = this.transacoesService.mesesDisponiveis;
  protected readonly etiquetasConhecidas = this.transacoesService.etiquetasConhecidas;

  /** Antes desta correção, carregar a 1ª transação da sessão (exemplo ou CSV/OFX) destruía o
   * botão/painel focado e o navegador perdia o rasto de onde continuar o Tab: a navegação
   * seguinte pulava pro painel-categorias e só voltava pro topo da página depois de passar por
   * TODAS as categorias e regras -- 48 Tabs reais medidos até a 1ª linha da tabela. A correção
   * move o foco explicitamente pro link "Pular para as transações" assim
   * que a lista deixa de estar vazia pela 1ª vez na sessão -- ponto de entrada visível, 1 Enter
   * até a tabela. `tinhaTransacoesAntes` começa com o valor JÁ carregado da persistência (se
   * houver) pra não roubar o foco inicial de quem abre a página com dados salvos -- só dispara
   * numa transição de vazio pra carregado durante a sessão. */
  private tinhaTransacoesAntes = this.transacoes().length > 0;
  private readonly focarAoCarregarPrimeiraVez = effect(() => {
    const temAgora = this.transacoes().length > 0;
    if (!temAgora) {
      this.tinhaTransacoesAntes = false;
      return;
    }
    // `linkPularTabelaEl()` só resolve DEPOIS que o `@if` que renderiza o link processa a mesma
    // mudança de `transacoes()` -- nesta mesma passada do efeito ele ainda pode vir undefined; o
    // efeito reexecuta sozinho assim que a query do viewChild resolver (é um signal, e o efeito
    // leu ele aqui embaixo), então só marca "já tratada" quando o foco realmente aconteceu.
    if (!this.tinhaTransacoesAntes) {
      const link = this.linkPularTabelaEl();
      if (!link) return;
      link.focar();
    }
    this.tinhaTransacoesAntes = true;
  });

  constructor() {
    this.persistence.acompanhar('transacoes', (transacoes) => {
      // Lista que chega de outra aba não é a 1ª carga desta: não rouba o foco.
      this.tinhaTransacoesAntes ||= transacoes.length > 0;
      this.transacoes.set(transacoes);
      this.filtros.soltarSemDados();
    });
    this.persistence.acompanharApagarTudo(() => {
      this.undoService.limpar();
      this.ofertaRegra.set(null);
      this.filtroMes.set('todos');
    });
    this.persistence.conferirCategorias();
    this.filtros.soltarSemDados();
  }

  /** O select do Material guarda o texto da opção escolhida e não percebe que ele mudou: ao trocar de
   * idioma, escolhe de novo a mesma opção, o que só refaz o texto (não dispara `change`). */
  private readonly refazerTextoDosSelects = afterRenderEffect(() => {
    t();
    untracked(() => {
      const selects = document.querySelectorAll<HTMLElement & { value: string; select?: (valor: string) => void }>('md-outlined-select');
      selects.forEach((campo) => campo.select?.(campo.value));
    });
  });

  protected readonly erro = this.mensagens.erro;
  protected readonly anuncio = this.mensagens.anuncio;
  protected readonly confirmandoApagarTudo = signal(false);
  /** Id da regra com a confirmação inline de remoção aberta na lista "Regras aprendidas" (null = nenhuma). */
  protected readonly confirmandoRemoverRegraId = signal<string | null>(null);
  /** Regras lidas de um arquivo `.json` válido, aguardando confirmação antes de substituir as atuais. */
  protected readonly previaCarregarRegras = signal<RegraCategorizacao[] | null>(null);
  /** Metas lidas junto do arquivo de regras (quando presentes). Null = arquivo sem o campo "metas"
   * (versão 1) -- nesse caso a confirmação não mexe nas metas já salvas no navegador. */
  private previaCarregarMetas: Record<string, number> | null = null;
  /** Mensagem de erro da carga de arquivo de regras (arquivo inválido, versão desconhecida etc). */
  protected readonly erroRegras = mensagem(null);
  /** "Apagar tudo" só faz sentido (e só aparece) quando há algo que ele de fato muda: transações, regras
   * aprendidas, ou categorias já diferentes do padrão semeado (criada, renomeada ou arquivada). */
  protected readonly existeAlgoParaApagar = computed(
    () =>
      this.transacoes().length > 0 ||
      this.regras().length > 0 ||
      this.categorias().length !== CATEGORIAS.length ||
      this.categorias().some((categoria) => categoria.arquivada || !CATEGORIAS.includes(categoria.nome as (typeof CATEGORIAS)[number])) ||
      Object.keys(this.metasService.metas()).length > 0 ||
      this.importacoes().length > 0,
  );

  protected readonly ofertaRegra = this.correcoes.ofertaRegra;
  protected readonly transacaoEmDivisao = this.detalhes.emDivisao;
  protected readonly categoriasParaDivisao = this.detalhes.categoriasParaDivisao;

  protected readonly previaImportacao = this.importar.previaImportacao;
  protected readonly carregando = this.importar.carregando;
  protected readonly modoImportacaoRepetidas = this.importar.modoImportacaoRepetidas;
  protected readonly pularParecidas = this.importar.pularParecidas;
  protected readonly historico = this.importar.historico;
  /** O último CSV exportado tem algo que ele não consegue devolver ao ser importado de novo. */
  protected readonly exportouCsvIncompleto = signal(false);

  protected readonly buscaDescricao = this.filtros.buscaDescricao;
  protected readonly filtroCategorias = this.filtros.filtroCategorias;
  protected readonly filtroSemCategoria = this.filtros.filtroSemCategoria;
  protected readonly filtroEtiquetas = this.filtros.filtroEtiquetas;
  protected readonly filtroValorMinTexto = this.filtros.filtroValorMinTexto;
  protected readonly filtroValorMaxTexto = this.filtros.filtroValorMaxTexto;
  protected readonly filtroValorMin = this.filtros.filtroValorMin;
  protected readonly filtroValorMax = this.filtros.filtroValorMax;
  protected readonly filtroMes = this.filtros.filtroMes;
  protected readonly categoriasParaFiltro = this.filtros.categoriasParaFiltro;
  protected readonly existemFiltrosAtivos = this.filtros.existemFiltrosAtivos;
  protected readonly totalFiltrado = this.filtros.totalFiltrado;
  protected readonly transacoesFiltradas = this.filtros.filtradas;
  protected readonly transacoesFiltradasExpandidas = this.filtros.filtradasExpandidas;
  /** Armazenamento do navegador disponível para persistir dados (false em aba privada, por exemplo). */
  protected readonly armazenamentoDisponivel = this.persistence.armazenamentoDisponivel;
  /** Último aviso de armazenamento (dado ignorado, cota cheia, etc.) para mostrar discretamente na tela. */
  protected readonly avisoArmazenamento = this.persistence.aviso;
  protected readonly temMudancaNaoSalva = this.persistence.temMudancaNaoSalva;

  /** Alterna entre a tela principal e a página de resumo mensal para impressão. */
  protected readonly modoResumoImpressao = signal(false);
  /** O resumo do ano ocupa o lugar da tela principal enquanto está aberto. */
  protected readonly resumoAnoAberto = signal(false);

  protected readonly importacoes = this.importacoesService.importacoes;
  private readonly importarLoteEl = viewChild<ImportarLoteComponent>('importarLote');
  /** Um arquivo aberto já foi comparado com a lista. Desfazer outra importação agora deixaria de fora o que
   * ele tem de repetido com ela. */
  protected readonly importacaoAberta = computed(
    () => this.previaImportacao() !== null || this.carregando() || !!this.importarLoteEl()?.pendente(),
  );

  protected readonly totalGeral = computed(() =>
    this.transacoes().reduce((soma, transacao) => soma + transacao.valor, 0),
  );

  /** Gasto do mês corrente de verdade (hoje, não o mês filtrado na tela nem o do resumo de
   * impressão) -- o orçamento mensal é "quanto ainda posso gastar agora", sempre relativo a hoje. */
  protected readonly gastoMesAtual = computed(() => {
    return calcularGasto(this.transacoesExpandidas().filter((transacao) => transacao.data.slice(0, 7) === this.mesOrcamento));
  });

  /** Progresso do orçamento mensal total pro mês corrente -- alimenta o bloco "quanto ainda posso
   * gastar" no topo do resumo da tela principal. */
  protected readonly progressoOrcamento = computed(() =>
    calcularProgressoOrcamento(this.gastoMesAtual(), this.orcamentoMensal(), this.mesOrcamento, this.resumoDoMes.hoje),
  );

  /** Categoria de onde mais saiu dinheiro, com o total gasto (positivo) e quantas transações. Receita
   * não concorre: "a maior é Salário" não diz nada sobre os gastos. null quando nada saiu. */
  protected readonly maiorGasto = computed(() => {
    const gastos = [...gastoPorCategoria(this.transacoesExpandidas())].map(([categoria, gasto]) => ({ categoria, ...gasto }));
    const maior = gastos.reduce((atual, item) => (item.valor > atual.valor ? item : atual), { categoria: '', valor: 0, quantidade: 0 });
    return maior.valor > 0 ? maior : null;
  });

  /** Total e quantidade por etiqueta, de TODAS as transações (não do filtro da tela) -- uma transação com 2 etiquetas entra na soma das duas.
   * Alimenta o bloco recolhido "Por etiqueta" no resumo. */
  protected readonly totalPorEtiqueta = computed(() => {
    const totais = new Map<string, { valor: number; quantidade: number }>();
    for (const transacao of this.transacoes()) {
      for (const etiqueta of transacao.etiquetas ?? []) {
        const atual = totais.get(etiqueta) ?? { valor: 0, quantidade: 0 };
        totais.set(etiqueta, { valor: atual.valor + transacao.valor, quantidade: atual.quantidade + 1 });
      }
    }
    return [...totais.entries()]
      .sort((a, b) => Math.abs(b[1].valor) - Math.abs(a[1].valor))
      .map(([etiqueta, { valor, quantidade }]) => ({ etiqueta, valor, quantidade }));
  });

  protected readonly progressoOrcamentoMesResumo = this.resumoDoMes.progressoOrcamentoMesResumo;
  protected readonly mesResumoEfetivo = this.resumoDoMes.mesResumoEfetivo;
  protected readonly totalMesResumo = this.resumoDoMes.totalMesResumo;
  protected readonly categoriasMesResumo = this.resumoDoMes.categoriasMesResumo;
  protected readonly metasMesResumo = this.resumoDoMes.metasMesResumo;
  protected readonly temMetasMesResumo = this.resumoDoMes.temMetasMesResumo;
  protected readonly mesAnteriorResumo = this.resumoDoMes.mesAnteriorResumo;
  protected readonly comparativoCategoriasMesResumo = this.resumoDoMes.comparativoCategoriasMesResumo;
  protected readonly maioresAltasComparativo = this.resumoDoMes.maioresAltasComparativo;
  protected readonly maioresQuedasComparativo = this.resumoDoMes.maioresQuedasComparativo;
  protected readonly maioresGastosMesResumo = this.resumoDoMes.maioresGastosMesResumo;

  /** Total, quantidade e percentual por categoria do recorte filtrado na tela principal (busca + categoria + mês) —
   * exibido abaixo da tabela de transações; recalcula sozinho a cada correção de categoria ou desfazer, por
   * derivar de `transacoesFiltradas`, que por sua vez deriva do signal `transacoes`. */
  protected readonly resumoCategoriasRecorte = computed(() => agruparPorCategoria(this.transacoesFiltradasExpandidas()));

  /** Categorias que podem receber meta, com o que já gastaram dela. A meta fala do mês inteiro: dos filtros
   * da tela só vale o mês, nunca a busca, o valor, a etiqueta ou a categoria. Com todos os meses, a lista
   * traz todas as categorias e o gasto continua sendo o de um mês só (`mesMeta`). */
  protected readonly metasCategorias = computed(() => {
    const doMes = (mes: string) => this.transacoesExpandidas().filter((transacao) => transacao.data.slice(0, 7) === mes);
    const listadas = this.filtroMes() === 'todos' ? this.transacoesExpandidas() : doMes(this.filtroMes());
    return this.resumoDoMes.compararComMetas(agruparPorCategoria(listadas), doMes(this.mesMeta()));
  });

  /** Mês (aaaa-mm) comparado com as metas: o do filtro ou, com todos os meses, o mais recente importado. */
  protected readonly mesMeta = computed(() =>
    this.filtroMes() !== 'todos' ? this.filtroMes() : (this.mesesDisponiveis().at(-1) ?? ''),
  );

  /** Texto alternativo das barras do resumo por categoria do recorte, para leitores de tela (role="img" + aria-label). */
  protected readonly descricaoResumoCategoriasRecorte = computed(() => {
    const itens = this.resumoCategoriasRecorte();
    if (itens.length === 0) {
      return t().porCategoria.graficoVazio(this.rotuloRecorte());
    }
    const partes = itens.map((item) =>
      t().porCategoria.graficoItem(this.rotuloCategoria(item.categoria), formatarReais(item.valor), formatarPercentual(item.percentual)),
    );
    return t().porCategoria.grafico(this.rotuloRecorte(), partes.join('. '));
  });

  /** Total e quantidade por mês e categoria do recorte filtrado (busca + categoria + mês) --
   * alimenta o download "Baixar resumo". Mês sem transação no recorte simplesmente não aparece
   * (não há chave pra ele no Map). Ordenado por mês (asc) e, dentro do mês, por valor absoluto (desc). */
  protected readonly resumoMensalPorCategoria = computed(() => {
    const totais = new Map<string, { mes: string; categoria: Categoria; total: number; quantidade: number }>();
    for (const transacao of this.transacoesFiltradasExpandidas()) {
      const mes = transacao.data.slice(0, 7);
      const chave = `${mes}\u0000${transacao.categoria}`;
      const atual = totais.get(chave) ?? { mes, categoria: transacao.categoria, total: 0, quantidade: 0 };
      totais.set(chave, { ...atual, total: atual.total + transacao.valor, quantidade: atual.quantidade + 1 });
    }
    return [...totais.values()].sort(
      (a, b) => a.mes.localeCompare(b.mes) || Math.abs(b.total) - Math.abs(a.total),
    );
  });

  protected readonly categoriaEvolucaoSelecionada = this.evolucao.categoriaEvolucaoSelecionada;
  protected readonly categoriasEvolucaoMeses = this.evolucao.categoriasEvolucaoMeses;
  protected readonly itensEvolucaoMeses = this.evolucao.itensEvolucaoMeses;
  protected readonly mediaEvolucaoMeses = this.evolucao.mediaEvolucaoMeses;
  protected readonly mesMaisAltoEvolucaoMeses = this.evolucao.mesMaisAltoEvolucaoMeses;
  protected readonly descricaoEvolucaoMeses = this.evolucao.descricaoEvolucaoMeses;

  /** Troca a categoria da seção "Últimos meses" -- 'total' (valor do item "Total" no seletor) volta pra série do total geral. */
  atualizarCategoriaEvolucaoMeses(valor: string): void {
    this.categoriaEvolucaoSelecionada.set(valor === 'total' ? null : valor);
  }

  /** Cobranças recorrentes (bloco "Todo mês") -- só detecta com 2+ meses importados; com menos
   * que isso, não há base pra calcular "intervalo mensal", a lista fica vazia de propósito. */
  protected readonly itensRecorrentes = computed((): ItemRecorrenteView[] => {
    if (this.mesesDisponiveis().length < 2) {
      return [];
    }
    return detectarRecorrentes(this.transacoes(), this.recorrenciaService.dispensados()).map((item) => ({
      chave: item.chave,
      nome: item.nome,
      valorMedio: item.valorMedio,
      ultimoMesRotulo: rotuloMes(item.ultimoMes),
      mesesSeguidos: item.mesesSeguidos,
      subiuMaisDe10: item.subiuMaisDe10,
      percentualVariacao: item.percentualVariacao,
    }));
  });

  /** Soma do valor médio (absoluto) de todas as cobranças recorrentes detectadas -- quanto sai todo mês com assinaturas. */
  protected readonly totalMensalRecorrentes = computed(() =>
    this.itensRecorrentes().reduce((soma, item) => soma + Math.abs(item.valorMedio), 0),
  );

  /** Projeção simples do total mensal das recorrentes para 12 meses. */
  protected readonly total12MesesRecorrentes = computed(() => this.totalMensalRecorrentes() * 12);

  /** Marca uma cobrança como "Não é recorrente" -- some do bloco "Todo mês" e a escolha fica
   * guardada (não insiste de novo nem numa recarga da página). */
  marcarComoNaoRecorrente(item: ItemRecorrenteView): void {
    this.recorrenciaService.dispensar(item.chave);
    this.anuncio.set(() => t().recorrentes.dispensada(item.nome));
  }

  onArquivoSelecionado(event: Event): Promise<void> {
    return this.importar.onArquivoSelecionado(event);
  }

  carregarExemplo(): Promise<void> {
    return this.importar.carregarExemplo();
  }

  baixarExemplo(evento: Event): Promise<void> {
    return this.importar.baixarExemplo(evento);
  }

  prepararImportacao(conteudo: string, nomeArquivo = ''): void {
    this.importar.prepararImportacao(conteudo, nomeArquivo);
  }

  prepararImportacaoOfx(conteudo: string, nomeArquivo = ''): void {
    this.importar.prepararImportacaoOfx(conteudo, nomeArquivo);
  }

  confirmarImportacao(): void {
    this.importar.confirmarImportacao();
  }

  cancelarImportacao(): void {
    this.importar.cancelarImportacao();
  }

  atualizarModoImportacaoRepetidas(modo: 'pular' | 'todas'): void {
    this.importar.atualizarModoImportacaoRepetidas(modo);
  }

  importarCsv(conteudo: string, pularRepetidas = true, pularParecidas = false, nomeArquivo = ''): void {
    this.importar.importarCsv(conteudo, pularRepetidas, pularParecidas, nomeArquivo);
  }

  importarOfx(conteudo: string, pularRepetidas = true, pularParecidas = false, nomeArquivo = ''): void {
    this.importar.importarOfx(conteudo, pularRepetidas, pularParecidas, nomeArquivo);
  }

  confirmarLoteImportacao(linhas: LinhaLoteNova[]): void {
    this.importar.confirmarLoteImportacao(linhas);
  }

  desfazerImportacao(pedida: ItemHistorico): void {
    this.importar.desfazer(pedida, this.importacaoAberta());
  }

  atualizarBusca(valor: string): void {
    this.filtros.atualizarBusca(valor);
  }

  atualizarFiltroCategoria(evento: AlternarCategoriaEvento): void {
    this.filtros.atualizarFiltroCategoria(evento);
  }

  atualizarFiltroSemCategoria(valor: boolean): void {
    this.filtros.atualizarFiltroSemCategoria(valor);
  }

  atualizarFiltroEtiqueta(evento: AlternarEtiquetaEvento): void {
    this.filtros.atualizarFiltroEtiqueta(evento);
  }

  atualizarFiltroValorMin(texto: string): void {
    this.filtros.atualizarFiltroValorMin(texto);
  }

  atualizarFiltroValorMax(texto: string): void {
    this.filtros.atualizarFiltroValorMax(texto);
  }

  atualizarFiltroMes(valor: string): void {
    this.filtros.atualizarFiltroMes(valor);
  }

  limparFiltros(): void {
    this.filtros.limpar();
  }

  /** Mostra outra página a partir da primeira linha dela. */
  protected mudarPagina(pagina: number): void {
    this.filtros.irParaPagina(pagina);
    afterNextRender(
      () => {
        const painel = document.querySelector<HTMLElement>('.painel-tabela');
        painel?.scrollTo?.({ top: 0 });
        if (painel && painel.getBoundingClientRect().top < 0) {
          painel.scrollIntoView({ block: 'start' });
        }
      },
      { injector: this.injector },
    );
  }

  /** Transação com o seletor de categoria na tela. As outras mostram só o nome: um seletor do Material por
   * linha é o que fazia um extrato grande travar. */
  protected readonly categoriaEmEdicaoId = signal<string | null>(null);
  /** A linha em edição saiu da tela (outra página, filtro): ao voltar, ela volta fechada. */
  private readonly fecharEdicaoForaDaPagina = effect(() => {
    const id = this.categoriaEmEdicaoId();
    if (id !== null && !this.filtros.daPagina().some((transacao) => transacao.id === id)) {
      this.categoriaEmEdicaoId.set(null);
    }
  });

  /** Troca o nome da categoria pelo seletor e já abre a lista. */
  protected editarCategoria(id: string, celula: HTMLElement): void {
    this.categoriaEmEdicaoId.set(id);
    afterNextRender(
      async () => {
        const campo = celula.querySelector<HTMLElement & { updateComplete?: Promise<unknown> }>('md-outlined-select');
        await campo?.updateComplete;
        campo?.focus();
        campo?.click();
      },
      { injector: this.injector },
    );
  }

  /** O foco saiu da célula: o seletor volta a ser só o nome. Trocar de janela não conta. */
  protected aoSairDaCategoria(event: FocusEvent): void {
    const celula = event.currentTarget as HTMLElement;
    setTimeout(() => {
      const listaAberta = celula.querySelector<HTMLElement & { open?: boolean }>('md-outlined-select')?.open;
      if (document.hasFocus() && !celula.contains(document.activeElement) && !listaAberta) {
        this.categoriaEmEdicaoId.update((id) => (celula.dataset['testid'] === `categoria-${id}` ? null : id));
      }
    });
  }

  /** Nome da linha da tabela para o leitor de tela. */
  protected descricaoLinha(transacao: Transacao): string {
    return t().lista.linha(
      formatarData(transacao.data),
      transacao.descricao,
      formatarReais(transacao.valor),
      this.rotuloCategoria(transacao.categoria),
    );
  }

  /** Mês do filtro por escrito, ou "todos os meses". */
  protected rotuloRecorte(): string {
    return this.filtroMes() === 'todos' ? t().comum.todosOsMeses : rotuloMes(this.filtroMes());
  }

  private rotuloCategoria(nome: Categoria): string {
    return this.categoriesService.rotulo(nome);
  }

  atualizarMeta(categoria: Categoria, valorTexto: string): void {
    this.metasService.definirPeloTexto(categoria, valorTexto);
  }

  corrigirCategoria(id: string, categoria: Categoria): void {
    this.correcoes.corrigirCategoria(id, categoria);
  }

  aceitarOfertaRegra(): void {
    this.correcoes.aceitarOfertaRegra();
  }

  recusarOfertaRegra(): void {
    this.correcoes.recusarOfertaRegra();
  }

  abrirDivisao(id: string): void {
    this.detalhes.abrirDivisao(id);
  }

  fecharDivisao(): void {
    this.detalhes.fecharDivisao();
  }

  confirmarDivisao(id: string, partes: ParteTransacao[]): void {
    this.detalhes.confirmarDivisao(id, partes);
  }

  reverterDivisao(id: string): void {
    this.detalhes.reverterDivisao(id);
  }

  adicionarEtiqueta(id: string, textoBruto: string): void {
    this.detalhes.adicionarEtiqueta(id, textoBruto);
  }

  removerEtiquetaDaTransacao(id: string, etiqueta: string): void {
    this.detalhes.removerEtiquetaDaTransacao(id, etiqueta);
  }

  renomearEtiquetaGlobal(evento: RenomearEtiquetaEvento): void {
    this.detalhes.renomearEtiquetaGlobal(evento);
  }

  removerEtiquetaGlobal(etiqueta: string): void {
    this.detalhes.removerEtiquetaGlobal(etiqueta);
  }

  atualizarNota(id: string, notaBruta: string): void {
    this.detalhes.atualizarNota(id, notaBruta);
  }

  /** Ativado pelo link "Pular para as transações" (1ª parada de Tab da página): foca direto a
   * linha atualmente ativa da tabela (tabindex roving — ver GradeTransacoesDirective), ou, se o filtro não
   * encontrou nenhuma, a mensagem de estado vazio do filtro -- nunca deixa o link não fazer nada. */
  protected pularParaTransacoes(): void {
    const linhaAtiva = document.querySelector<HTMLElement>('.tabela-transacoes tbody tr[tabindex="0"]');
    if (linhaAtiva) {
      linhaAtiva.focus();
      return;
    }
    document.querySelector<HTMLElement>('[data-testid="estado-vazio-filtro"]')?.focus();
  }

  desfazerUltimaAcao(): void {
    this.desfazerService.desfazerUltima();
  }

  /** Alterna entre tema claro e escuro; a escolha fica fixa e persiste (deixa de seguir o sistema). */
  alternarTema(): void {
    this.temaService.alternar();
  }

  /** Troca o idioma da tela. Nada do que está guardado muda: só o que se lê e como se escreve um valor. */
  async trocarIdioma(novo: Idioma): Promise<void> {
    if (await escolherIdioma(novo)) {
      this.anuncio.set(() => t().idioma.mudou);
    } else {
      this.erro.set(() => t().idioma.naoCarregou);
    }
  }

  /** Recarrega a página pra servir a versão nova que o service worker já baixou em segundo plano. */
  recarregarParaAtualizar(): void {
    this.atualizacaoService.recarregar();
  }

  @HostListener('document:keydown', ['$event'])
  protected onAtalhoTeclado(event: KeyboardEvent): void {
    const alvo = event.target;
    const emCampoEditavel = alvo instanceof Element && alvo.matches('INPUT:not([type="file"], [type="radio"], [type="checkbox"]), TEXTAREA, SELECT');

    if (event.key === 'Escape' && this.ajudaAberta()) {
      event.preventDefault();
      this.fecharAjuda();
      return;
    }

    if (event.key === 'Tab' && this.ajudaAberta()) {
      this.prenderFocoNoPainelAjuda(event);
      return;
    }

    if (!emCampoEditavel && event.key === '?') {
      event.preventDefault();
      if (this.ajudaAberta()) {
        this.fecharAjuda();
      } else {
        this.abrirAjuda();
      }
      return;
    }

    if (emCampoEditavel || !(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'z') {
      return;
    }
    event.preventDefault();
    this.desfazerUltimaAcao();
  }

  /** Abre o painel "Como usar" (botão de ajuda no cabeçalho ou atalho "?"). */
  abrirAjuda(): void {
    this.ajudaAberta.set(true);
  }

  /** Fecha o painel "Como usar", marca que ele já foi visto (não abre mais sozinho) e devolve o
   * foco ao botão "Ajuda" — sem isso o foco cairia no <body> (ou, com o fundo clicável removido do
   * DOM, se perderia de vez), já que não há garantia de qual elemento o abriu (1ª visita é automática).
   * O botão nativo fica dentro do shadow DOM do `md-outlined-button` (Material Web) — inacessível
   * por `querySelector` de fora. A classe `.iu-btn` (hook do próprio ButtonComponent) identifica
   * esse elemento, cujo `focus()` já delega pro `<button>` interno (ver @material/web/button). */
  fecharAjuda(): void {
    this.ajudaAberta.set(false);
    this.ajudaService.marcarComoVisto();
    this.botaoAjudaEl()?.nativeElement.querySelector<HTMLElement>('.iu-btn')?.focus();
  }

  /** Focus trap do painel "Como usar": Tab no último item volta pro primeiro (e vice-versa com
   * Shift+Tab), e qualquer Tab/Shift+Tab com o foco fora do painel (ex.: ainda no próprio painel,
   * que recebe foco ao abrir) entra nele — nada de Tab escapar para o resto da página por trás. */
  private prenderFocoNoPainelAjuda(event: KeyboardEvent): void {
    const painel = this.painelAjudaEl()?.nativeElement;
    if (!painel) return;

    // Sem `offsetParent`/`getBoundingClientRect` aqui: além de sempre `null` em jsdom (o que
    // esvaziaria a lista nos testes), `offsetParent` também é `null` para elementos
    // `position: fixed` num browser real — um falso-negativo que não queremos arriscar.
    const focaveis = Array.from(
      painel.querySelectorAll<HTMLElement>(
        'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
      ),
    ).filter((el) => !el.hasAttribute('disabled') && !el.hidden);
    if (focaveis.length === 0) {
      event.preventDefault();
      painel.focus();
      return;
    }

    const primeiro = focaveis[0];
    const ultimo = focaveis[focaveis.length - 1];
    const atual = document.activeElement as HTMLElement | null;
    const dentroDoPainel = !!atual && painel.contains(atual) && atual !== painel;

    if (event.shiftKey) {
      if (!dentroDoPainel || atual === primeiro) {
        event.preventDefault();
        ultimo.focus();
      }
      return;
    }

    if (!dentroDoPainel || atual === ultimo) {
      event.preventDefault();
      primeiro.focus();
    }
  }

  /** Abre a confirmação inline do botão "Apagar tudo". */
  pedirConfirmacaoApagarTudo(): void {
    this.confirmandoApagarTudo.set(true);
  }

  cancelarApagarTudo(): void {
    this.confirmandoApagarTudo.set(false);
  }

  /** Apaga transações, regras, categorias personalizadas, metas e tudo que está persistido localmente. */
  apagarTudo(): void {
    this.transacoes.set([]);
    this.rulesService.limpar();
    this.categoriesService.restaurarPadrao();
    this.metasService.restaurar({});
    this.importacoesService.restaurar([]);
    this.orcamentoService.remover();
    this.erro.set(null);
    this.confirmandoApagarTudo.set(false);
    this.persistence.apagarTudo();
    this.undoService.limpar();
    this.limparFiltros();
  }

  /** Aplica o plano de restauração calculado pelo `app-backup-dados` (já validado e, no modo
   * "juntar", já sem duplicar nada do que existia) -- a confirmação explícita já aconteceu no
   * próprio componente antes de emitir. Mesmo padrão sem desfazer de `apagarTudo`: substituir tudo
   * tem o próprio alcance (todos os domínios de dados de uma vez), não cabe num Ctrl+Z parcial. */
  restaurarBackup(plano: PlanoRestauracao): void {
    // Categorias primeiro: ao gravar o resto, os nomes são conferidos contra elas.
    this.categoriesService.restaurarCategorias(plano.categorias);
    this.importacoesService.restaurar(plano.importacoes);
    this.transacoesService.gravar(plano.transacoes);
    this.rulesService.restaurarRegras(plano.regras);
    this.metasService.restaurar(plano.metas);
    if (plano.preferencias) {
      this.filtroMes.set(plano.preferencias.filtroMes);
      this.persistence.salvarFiltroMes(plano.preferencias.filtroMes);
      this.temaService.definir(plano.preferencias.tema);
      this.orcamentoService.restaurar(plano.preferencias.orcamentoMensal ?? null);
    } else if (plano.orcamentoMensal !== null && this.orcamentoMensal() === null) {
      this.orcamentoService.restaurar(plano.orcamentoMensal);
    }
    if (plano.recorrentesDispensadas) {
      this.recorrenciaService.restaurar(plano.recorrentesDispensadas);
    }
    this.undoService.limpar();
    this.erro.set(null);
    const resumo = plano.resumo;
    this.anuncio.set(() => {
      const textos = t().copia;
      if (plano.modo === 'substituir') {
        return textos.substituiu(
          resumo.totalTransacoesArquivo,
          resumo.totalRegrasArquivo,
          resumo.totalCategoriasArquivo,
          resumo.totalMetasArquivo,
        );
      }
      const juntou = textos.juntou(resumo.transacoesNovas, resumo.regrasNovas, resumo.categoriasNovas, resumo.metasNovas);
      return resumo.transacoesParecidas > 0
        ? `${juntou} ${textos.juntouParecidas(resumo.transacoesParecidas, plano.pularParecidas)}`
        : juntou;
    });
  }

  /** Nomes a oferecer no seletor de categoria de uma linha: ativas + a categoria atual, mesmo arquivada. */
  opcoesCategoria(categoriaAtual: string): string[] {
    return this.categoriesService.opcoesParaSelecao(categoriaAtual);
  }

  criarCategoria(nome: string): void {
    const nova = this.categoriesService.criar(nome);
    if (!nova) {
      this.erro.set(() => t().categorias.nomeInvalido);
      return;
    }
    this.erro.set(null);
    this.anuncio.set(() => t().categorias.criada(nova.nome));
  }

  /** Renomeia uma categoria e propaga o nome novo pras transações e regras que já usavam o nome antigo (histórico acompanha o renomear). */
  renomearCategoria(id: string, novoNome: string): void {
    const idsNaEpoca = new Set(this.categoriesService.categorias().map((categoria) => categoria.id));
    const antes = this.categoriesService.categorias().find((categoria) => categoria.id === id);
    const nomeAnterior = this.categoriesService.renomear(id, novoNome);
    if (!antes || !nomeAnterior) {
      return;
    }
    const rotuloAnterior = () => this.categoriesService.rotuloDe(antes);
    this.propagarRenomeacao(nomeAnterior, novoNome.trim());
    this.erro.set(null);
    this.anuncio.set(() => t().categorias.renomeada(rotuloAnterior(), novoNome.trim()));
    this.desfazerService.empilhar('categoria', () => t().desfazer.renomearCategoria(rotuloAnterior()), () => {
        if (this.categoriesService.desfazerRenomeacao(id, novoNome.trim(), nomeAnterior, idsNaEpoca)) {
          this.propagarRenomeacao(novoNome.trim(), nomeAnterior);
        }
      });
  }

  /** Renomeia pelo campo da lista e deixa nele o nome que a categoria ficou tendo, mesmo que o digitado
   * não tenha sido aceito. */
  protected aoMudarNomeCategoria(id: string, campo: HTMLInputElement): void {
    this.renomearCategoria(id, campo.value);
    const nome = this.categorias().find((categoria) => categoria.id === id)?.nome;
    campo.value = nome === undefined ? campo.value : this.rotuloCategoria(nome);
  }

  /** Tudo que guarda a categoria pelo nome (transação, parte, regra, meta e filtro) passa a usar o
   * novo, inclusive o que entrou na lista por outra aba. */
  private propagarRenomeacao(nomeAnterior: Categoria, nomeNovo: Categoria): void {
    this.transacoesService.alterar((lista) =>
      trocarCategorias('transacoes', lista, (categoria) => (categoria === nomeAnterior ? nomeNovo : categoria)),
    );
    this.rulesService.renomearCategoriaEmRegras(nomeAnterior, nomeNovo);
    this.metasService.renomearCategoria(nomeAnterior, nomeNovo);
    this.trocarCategoriaNosFiltros(nomeAnterior, nomeNovo);
  }

  /** Filtro da tabela, série de "Últimos meses" e oferta de regra guardam a categoria pelo nome: acompanham a renomeação. */
  private trocarCategoriaNosFiltros(de: Categoria, para: Categoria): void {
    this.filtros.trocarCategoria(de, para);
    if (this.categoriaEvolucaoSelecionada() === de) {
      this.categoriaEvolucaoSelecionada.set(para);
    }
    this.ofertaRegra.update((oferta) => (oferta?.categoria === de ? { ...oferta, categoria: para } : oferta));
  }

  /** Arquiva uma categoria: some das opções de novas escolhas, mas transações e regras que já a usam mantêm o histórico intacto. */
  arquivarCategoria(id: string): void {
    const categoria = this.categoriesService.categorias().find((item) => item.id === id);
    const ok = this.categoriesService.arquivar(id);
    if (!ok) {
      this.erro.set(() => t().categorias.ultimaAtiva);
      return;
    }
    this.erro.set(null);
    const rotulo = () => this.rotuloCategoria(categoria?.nome ?? id);
    this.anuncio.set(() => t().categorias.foiArquivada(rotulo()));
    this.desfazerService.empilhar('categoria', () => t().desfazer.arquivarCategoria(rotulo()), () => this.categoriesService.desarquivar(id));
  }

  desarquivarCategoria(id: string): void {
    this.categoriesService.desarquivar(id);
  }

  /** Abre a confirmação inline de remoção da linha de regra (mesmo padrão do "Apagar tudo"). */
  pedirConfirmacaoRemoverRegra(id: string): void {
    this.confirmandoRemoverRegraId.set(id);
  }

  cancelarRemoverRegra(): void {
    this.confirmandoRemoverRegraId.set(null);
  }

  atualizarPadraoRegra(id: string, padrao: string): void {
    this.correcoes.atualizarPadraoRegra(id, padrao);
  }

  atualizarCategoriaRegra(id: string, categoria: Categoria): void {
    this.correcoes.atualizarCategoriaRegra(id, categoria);
  }

  /** Remove a regra após confirmação, reclassifica as transações que ela governava e empilha o desfazer. */
  confirmarRemoverRegra(id: string): void {
    this.confirmandoRemoverRegraId.set(null);
    this.correcoes.removerRegra(id);
  }

  moverRegraParaCima(id: string): void {
    this.rulesService.moverParaCima(id);
  }

  moverRegraParaBaixo(id: string): void {
    this.rulesService.moverParaBaixo(id);
  }

  /** Baixa as regras aprendidas (e as metas por categoria) como um arquivo `.json` (com versão do
   * formato), para levar a outro aparelho. */
  salvarRegras(): void {
    const conteudo = this.rulesFileService.gerarJson(this.rulesService.regras(), this.metasService.metas());
    this.rulesFileService.baixarJson(conteudo, this.rulesFileService.nomeArquivo());
  }

  /** Lê e valida o arquivo de regras escolhido. Se válido, só monta a prévia -- a substituição de
   * verdade espera a confirmação em `confirmarCarregarRegras`. Arquivo inválido mostra uma
   * mensagem clara e não muda nada. */
  async onArquivoRegrasSelecionado(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const arquivo = input.files?.[0];
    if (!arquivo) {
      return;
    }
    this.erroRegras.set(null);
    this.previaCarregarRegras.set(null);
    this.previaCarregarMetas = null;
    try {
      const conteudo = await arquivo.text();
      const resultado = this.rulesFileService.validar(conteudo);
      if (!resultado.ok) {
        this.erroRegras.set(() => resultado.erro ?? t().regras.erroFormato);
        return;
      }
      this.previaCarregarRegras.set(resultado.regras);
      this.previaCarregarMetas = resultado.metas;
    } catch {
      this.erroRegras.set(() => t().comum.naoFoiPossivelLer);
    } finally {
      input.value = '';
    }
  }

  /** Substitui as regras atuais pelas do arquivo carregado, após a confirmação do usuário. Também
   * substitui as metas quando o arquivo as trazia (arquivo antigo, versão 1, não mexe nas metas
   * atuais). Empilha desfazer dos dois juntos. */
  confirmarCarregarRegras(): void {
    const novasRegras = this.previaCarregarRegras();
    if (!novasRegras) {
      return;
    }
    const regrasAntes = this.rulesService.regras();
    const metasAntes = this.metasService.metas();
    const novasMetas = this.previaCarregarMetas;
    this.rulesService.restaurarRegras(novasRegras);
    if (novasMetas !== null) {
      this.metasService.restaurar(novasMetas);
    }
    const reverterRegras = this.rulesService.prepararReversao(regrasAntes, this.categoriesService.prepararTradutor());
    const reverterMetas = this.metasService.prepararReversao(metasAntes, this.categoriesService.prepararTradutor());
    this.previaCarregarRegras.set(null);
    this.previaCarregarMetas = null;
    this.anuncio.set(() => t().regras.carregadas(novasRegras.length, regrasAntes.length));
    this.desfazerService.empilhar('regra', () => t().desfazer.carregarRegras, () => {
        reverterRegras();
        reverterMetas();
      });
  }

  cancelarCarregarRegras(): void {
    this.previaCarregarRegras.set(null);
    this.previaCarregarMetas = null;
  }

  /** Exporta as transações visíveis na tela (respeita busca + filtro de categoria + faixa de valor +
   * filtro de mês) -- com filtro ativo, avisa no anúncio de leitor de tela que o arquivo não tem
   * todas as transações importadas, só o recorte filtrado. */
  exportarCsv(): void {
    const recorte = this.transacoesFiltradas();
    // Transações divididas viram uma linha por parte no CSV (cada uma com sua própria categoria e
    // valor) -- `recorte.length` abaixo conta transações, não linhas exportadas, de propósito: o
    // anúncio fala da mesma unidade ("transações") que o resto da tela.
    const conteudo = this.exportService.gerarCsv(this.transacoesFiltradasExpandidas());
    this.exportService.baixarCsv(conteudo, this.exportService.nomeArquivoExportacao());
    this.exportouCsvIncompleto.set(
      recorte.some(({ partes, categoriaCorrigida, etiquetas, nota }) => !!partes || categoriaCorrigida || !!etiquetas?.length || !!nota),
    );
    const [filtrado, total] = [this.existemFiltrosAtivos(), this.transacoes().length];
    this.anuncio.set(() =>
      filtrado ? t().lista.exportandoFiltradas(recorte.length, total) : t().lista.exportandoTodas(recorte.length),
    );
  }

  /** Baixa o resumo (mês;categoria;total;quantidade) do recorte visível na tela (mesmo recorte do "Exportar CSV"). */
  baixarResumoMensal(): void {
    const conteudo = this.exportService.gerarCsvResumoMensal(this.resumoMensalPorCategoria());
    this.exportService.baixarCsv(conteudo, this.exportService.nomeArquivoResumoMensal());
  }

  /** Abre a página de resumo mensal para impressão, começando no mês mais recente disponível. */
  abrirResumoImpressao(): void {
    this.resumoDoMes.mesResumo.set(null);
    this.modoResumoImpressao.set(true);
  }

  fecharResumoImpressao(): void {
    this.modoResumoImpressao.set(false);
  }

  /** Volta para a tela principal com o foco no botão que abriu o ano, que está bem abaixo do topo. */
  fecharResumoAno(): void {
    this.resumoAnoAberto.set(false);
    // A seção do botão volta sob demanda, e ele só aceita foco depois que o Material desenha o que há dentro
    // dele: tenta a cada quadro, por até um segundo.
    const focar = (tentativas: number) => {
      const botao = document.querySelector<HTMLElement>('.abrir-ano .iu-btn');
      botao?.focus();
      if ((!botao || !botao.contains(document.activeElement)) && tentativas > 0) {
        setTimeout(() => focar(tentativas - 1), 16);
      }
    };
    afterNextRender(() => setTimeout(() => focar(60)), { injector: this.injector });
  }

  atualizarMesResumo(mes: string): void {
    this.resumoDoMes.mesResumo.set(mes);
  }

  imprimirResumo(): void {
    window.print();
  }
}