import {
  Component,
  CUSTOM_ELEMENTS_SCHEMA,
  ElementRef,
  HostBinding,
  HostListener,
  Signal,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { ButtonComponent, ChipComponent, IconButtonComponent, ListComponent, ListItemComponent, SelectComponent } from 'ng-m3';
import { CATEGORIAS, Categoria, ParteTransacao, Transacao } from './models/transaction';
import { RegraCategorizacao } from './models/rule';
import { AlternarCategoriaEvento, AlternarEtiquetaEvento, FiltroTransacoesComponent } from './filtro-transacoes/filtro-transacoes';
import { AvisoParecidasComponent } from './aviso-parecidas/aviso-parecidas';
import { BackupDadosComponent } from './backup-dados/backup-dados';
import { DividirTransacaoComponent } from './dividir-transacao/dividir-transacao';
import { DivisaoService } from './services/divisao.service';
import { EditorEtiquetasComponent } from './editor-etiquetas/editor-etiquetas';
import { AcoesTransacoesComponent } from './acoes-transacoes/acoes-transacoes';
import { PainelAnalisesComponent } from './painel-analises/painel-analises';
import { PainelResumoComponent } from './painel-resumo/painel-resumo';
import { RenomearEtiquetaEvento } from './total-por-etiqueta/total-por-etiqueta';
import { PularParaTabelaComponent } from './pular-para-tabela/pular-para-tabela';
import { ResumoImpressaoComponent } from './resumo-impressao/resumo-impressao';
import { ResumoMesCategoriaComponent } from './resumo-mes-categoria/resumo-mes-categoria';
import { AjudaService } from './services/ajuda.service';
import { arredondarCentavos } from './services/centavos';
import { CategorizerService } from './services/categorizer.service';
import { CategoriesService } from './services/categories.service';
import { CampoCsv, CsvParserService, FormatoDetectado, LinhaIgnorada } from './services/csv-parser.service';
import { resumirIgnoradas } from './services/linhas-ignoradas';
import { LinhasIgnoradasComponent } from './linhas-ignoradas/linhas-ignoradas';
import { contarSituacoes, DuplicatasService, LinhaImportavel } from './services/duplicatas.service';
import { ExportService } from './services/export.service';
import { ImportarLoteComponent } from './importar-lote/importar-lote';
import { LinhaLoteNova } from './services/importar-lote.service';
import { OfxParserService, pareceOfx, VersaoOfx } from './services/ofx-parser.service';
import { PersistenceService } from './services/persistence.service';
import { calcularProgressoMeta, MetasService } from './services/metas.service';
import { calcularGasto, calcularProgressoOrcamento, formatarMes, gastoPorCategoria, OrcamentoService } from './services/orcamento.service';
import { detectarRecorrentes, RecorrenciaService } from './services/recorrencia.service';
import { ItemRecorrenteView } from './recorrentes/recorrentes';
import { PlanoRestauracao } from './services/backup.service';
import { RulesFileService } from './services/rules-file.service';
import { RulesService, regraVale } from './services/rules.service';
import { SugestaoRegraService } from './services/sugestao-regra.service';
import { TemaService } from './services/tema.service';
import { AtualizacaoService } from './services/atualizacao.service';
import { prepararReversao, UndoService } from './services/undo.service';
import { iguais } from './services/juntar';
import { trocarCategorias } from './services/nomes-categoria';
import { DataBrPipe, ReaisPipe, formatarData, formatarPercentual, formatarReais, lerDecimal } from './formato/formato';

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

const ROTULOS_CAMPO: Record<CampoCsv, string> = {
  data: 'Data',
  descricao: 'Descrição',
  valor: 'Valor',
  debito: 'Débito',
  credito: 'Crédito',
  tipo: 'Tipo (débito ou crédito)',
};

export interface PreviaImportacao {
  conteudo: string;
  /** Mapeamento de colunas do CSV detectado; null quando a prévia é de um arquivo OFX (que não tem colunas). */
  formato: FormatoDetectado | null;
  /** Versão do OFX detectada (1.x SGML ou 2.x XML); null quando a prévia é de um CSV. */
  versaoOfx: VersaoOfx | null;
  amostra: LinhaImportavel[];
  totalLinhas: number;
  /** Quantas das `totalLinhas` já estão na lista atual (ver `DuplicatasService.classificar`). */
  totalRepetidas: number;
  /** Quantas se parecem com uma da lista sem certeza de serem repetidas (ver `pularParecidas`). */
  totalParecidas: number;
  /** Linhas do arquivo que não viraram transação, com o motivo. */
  ignoradas: LinhaIgnorada[];
}

/** 'estavel' = mesma magnitude do mês anterior (diferença zero), não é "subiu" nem "caiu". */
export type SinalComparativo = 'subiu' | 'caiu' | 'estavel';

export interface ComparativoCategoria {
  categoria: Categoria;
  valor: number;
  valorAnterior: number;
  diferencaValor: number;
  /** null quando `nova` é true (sem base pra calcular %, evita percentual infinito). */
  diferencaPercentual: number | null;
  /** true quando a categoria não teve nenhuma transação no mês anterior (categoria nova ou anterior zerado). */
  nova: boolean;
  sinal: SinalComparativo;
}

/** Um mês na janela da evolução dos últimos meses. `valor` null = mês sem NENHUMA transação
 * importada (lacuna real, não um total zerado) -- distinto de um total ou categoria que soma
 * zero num mês que tem outras transações, isso é um zero de verdade. */
export interface ItemEvolucaoMes {
  mes: string;
  rotuloMes: string;
  valor: number | null;
  /** 0-100, relativo ao maior valor absoluto (não-lacuna) da janela; 0 quando `valor` é null. */
  altura: number;
}

export interface MesValorEvolucao {
  mes: string;
  rotuloMes: string;
  valor: number;
}

@Component({
  selector: 'app-root',
  imports: [
    AvisoParecidasComponent,
    DataBrPipe, ReaisPipe,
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
    ImportarLoteComponent,
    LinhasIgnoradasComponent,
    AcoesTransacoesComponent,
    PainelAnalisesComponent,
    PainelResumoComponent,
    PularParaTabelaComponent,
    ResumoImpressaoComponent,
    ResumoMesCategoriaComponent,
  ],
  templateUrl: './app.html',
  styleUrl: './app.css',
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
})
export class App {
  private readonly csvParser = inject(CsvParserService);
  private readonly ofxParser = inject(OfxParserService);
  private readonly categorizer = inject(CategorizerService);
  private readonly duplicatasService = inject(DuplicatasService);
  private readonly rulesService = inject(RulesService);
  private readonly rulesFileService = inject(RulesFileService);
  private readonly metasService = inject(MetasService);
  private readonly orcamentoService = inject(OrcamentoService);
  private readonly recorrenciaService = inject(RecorrenciaService);
  private readonly sugestaoRegra = inject(SugestaoRegraService);
  private readonly categoriesService = inject(CategoriesService);
  private readonly divisaoService = inject(DivisaoService);
  private readonly exportService = inject(ExportService);
  private readonly persistence = inject(PersistenceService);
  private readonly undoService = inject(UndoService);
  private readonly temaService = inject(TemaService);
  private readonly ajudaService = inject(AjudaService);
  private readonly atualizacaoService = inject(AtualizacaoService);

  protected readonly regras = this.rulesService.regras;
  protected readonly categorias = this.categoriesService.categorias;
  protected readonly metas = this.metasService.metas;
  protected readonly orcamentoMensal = this.orcamentoService.orcamento;
  protected readonly recorrentesDispensadas = this.recorrenciaService.dispensados;
  /** Momento em que a tela carregou -- referência pra "hoje" no cálculo do orçamento mensal
   * (dia do mês, mês corrente). Fixo durante a sessão: não precisa reagir à passagem da meia-noite
   * com a aba aberta, igual ao resto do app (ex.: `BackupService.nomeArquivo`). */
  private readonly hojeOrcamento = new Date();
  protected readonly mesOrcamento = formatarMes(this.hojeOrcamento);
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
  protected readonly transacoes = signal<Transacao[]>(this.persistence.carregarTransacoes());

  /** Antes desta correção, carregar a 1ª transação da sessão (exemplo ou CSV/OFX) destruía o
   * botão/painel focado e o navegador perdia o rasto de onde continuar o Tab: a navegação
   * seguinte pulava pro painel-categorias e só voltava pro topo da página depois de passar por
   * TODAS as categorias e regras -- 48 Tabs reais medidos até a 1ª linha da tabela (ver detalhe
   * do card). A correção move o foco explicitamente pro link "Pular para as transações" assim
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
    });
    this.persistence.acompanharApagarTudo(() => {
      this.undoService.limpar();
      this.ofertaRegra.set(null);
      this.filtroMes.set('todos');
    });
    this.persistence.conferirCategorias();
  }

  protected readonly erro = signal<string | null>(null);
  protected readonly confirmandoApagarTudo = signal(false);
  /** Id da regra com a confirmação inline de remoção aberta na lista "Regras aprendidas" (null = nenhuma). */
  protected readonly confirmandoRemoverRegraId = signal<string | null>(null);
  /** Regras lidas de um arquivo `.json` válido, aguardando confirmação antes de substituir as atuais. */
  protected readonly previaCarregarRegras = signal<RegraCategorizacao[] | null>(null);
  /** Metas lidas junto do arquivo de regras (quando presentes). Null = arquivo sem o campo "metas"
   * (versão 1) -- nesse caso a confirmação não mexe nas metas já salvas no navegador. */
  private previaCarregarMetas: Record<string, number> | null = null;
  /** Mensagem de erro da carga de arquivo de regras (arquivo inválido, versão desconhecida etc). */
  protected readonly erroRegras = signal<string | null>(null);
  /** "Apagar tudo" só faz sentido (e só aparece) quando há algo que ele de fato muda: transações, regras
   * aprendidas, ou categorias já diferentes do padrão semeado (criada, renomeada ou arquivada). */
  protected readonly existeAlgoParaApagar = computed(
    () =>
      this.transacoes().length > 0 ||
      this.regras().length > 0 ||
      this.categorias().length !== CATEGORIAS.length ||
      this.categorias().some((categoria) => categoria.arquivada || !CATEGORIAS.includes(categoria.nome as (typeof CATEGORIAS)[number])) ||
      Object.keys(this.metasService.metas()).length > 0,
  );
  /** Mensagem lida pelo leitor de tela (região aria-live) ao corrigir uma categoria. */
  protected readonly anuncio = signal('');
  /** Oferta discreta, após uma correção manual, de generalizar a regra recém-aprendida para um
   * trecho da descrição sem número de documento/data (ex. "iFood Pedido 4521" -> "iFood Pedido"),
   * o que permite a regra casar com as próximas transações parecidas. Null = nenhuma oferta pendente. */
  protected readonly ofertaRegra = signal<{
    regraId: string;
    trecho: string;
    categoria: Categoria;
    quantidade: number;
  } | null>(null);
  /** Trechos para os quais o usuário já respondeu "Agora não" nesta sessão -- não insiste de novo
   * para o mesmo trecho (some ao recarregar a página, de propósito: não é persistido). */
  private readonly trechosRecusados = new Set<string>();

  /** Id da transação com o painel "Dividir" aberto (ação da linha na tabela); null = nenhum. */
  protected readonly transacaoEmDivisaoId = signal<string | null>(null);
  /** A própria transação (sempre a versão atual de `transacoes()`, não uma cópia presa no momento
   * em que o painel abriu) -- null quando `transacaoEmDivisaoId` é null ou a transação sumiu
   * (ex.: "Apagar tudo" com o painel aberto). */
  protected readonly transacaoEmDivisao = computed(() => {
    const id = this.transacaoEmDivisaoId();
    if (!id) {
      return null;
    }
    return this.transacoes().find((transacao) => transacao.id === id) ?? null;
  });
  /** Nomes de categoria oferecidos no painel de divisão -- só as ativas, mesmo padrão do filtro principal. */
  protected readonly categoriasParaDivisao = computed(() => this.categoriesService.nomesAtivos());

  protected readonly previaImportacao = signal<PreviaImportacao | null>(null);
  protected readonly carregando = signal(false);
  /** Escolha na prévia de importação quando há transações repetidas: pular (padrão) ou importar todas mesmo assim. */
  protected readonly modoImportacaoRepetidas = signal<'pular' | 'todas'>('pular');
  /** Escolha na prévia para as parecidas. Começa ligada só quando o arquivo parece ser o mesmo extrato
   * baixado de novo (ver `DuplicatasService.pareceMesmoExtrato`). */
  protected readonly pularParecidas = signal(false);
  /** O último CSV exportado tem algo que ele não consegue devolver ao ser importado de novo. */
  protected readonly exportouCsvIncompleto = signal(false);

  protected readonly buscaDescricao = signal('');
  /** Categorias marcadas no filtro (checkboxes, várias ao mesmo tempo); vazio = nenhum filtro de categoria (mostra todas). */
  protected readonly filtroCategorias = signal<ReadonlySet<Categoria>>(new Set());
  /** Atalho "só sem categoria": quando ligado, ignora `filtroCategorias` e mostra só a categoria "Outros"
   * (mesma convenção já usada no rótulo do filtro antigo -- "Outros" é exibido como "Sem categoria"). */
  protected readonly filtroSemCategoria = signal(false);
  /** Etiquetas marcadas no filtro (checkboxes, várias ao mesmo tempo, união entre elas -- mesma
   * convenção do filtro de categoria); vazio = nenhum filtro de etiqueta (mostra todas). */
  protected readonly filtroEtiquetas = signal<ReadonlySet<string>>(new Set());
  /** Texto bruto dos campos de valor mínimo/máximo (controlados), para o número inválido não travar
   * a digitação -- o valor numérico efetivo usado no filtro vem de `filtroValorMin`/`filtroValorMax`. */
  protected readonly filtroValorMinTexto = signal('');
  protected readonly filtroValorMaxTexto = signal('');
  protected readonly filtroValorMin = signal<number | null>(null);
  protected readonly filtroValorMax = signal<number | null>(null);
  /** Mês escolhido no filtro, persistido localmente para voltar ao reabrir a página. */
  protected readonly filtroMes = signal<string>(this.persistence.carregarFiltroMes());
  /** Armazenamento do navegador disponível para persistir dados (false em aba privada, por exemplo). */
  protected readonly armazenamentoDisponivel = this.persistence.armazenamentoDisponivel;
  /** Último aviso de armazenamento (dado ignorado, cota cheia, etc.) para mostrar discretamente na tela. */
  protected readonly avisoArmazenamento = this.persistence.aviso;
  protected readonly temMudancaNaoSalva = this.persistence.temMudancaNaoSalva;

  /** Alterna entre a tela principal e a página de resumo mensal para impressão. */
  protected readonly modoResumoImpressao = signal(false);
  /** Mês escolhido na página de impressão; null = segue `mesResumoEfetivo` (o mês mais recente). */
  protected readonly mesResumo = signal<string | null>(null);

  /** Transações com `this.transacoes()` expandidas pelas partes de cada divisão (DivisaoService) --
   * base de todo cálculo agregado (totais, gráfico, evolução por mês), pra uma transação dividida
   * contar em cada categoria da sua parte, não na categoria "congelada" da linha original. */
  protected readonly transacoesExpandidas = computed(() => this.divisaoService.expandir(this.transacoes()));

  protected readonly totalPorCategoria = computed(() => {
    const totais = new Map<Categoria, number>();
    for (const transacao of this.transacoesExpandidas()) {
      totais.set(transacao.categoria, (totais.get(transacao.categoria) ?? 0) + transacao.valor);
    }
    return [...totais.entries()].sort((a, b) => b[1] - a[1]);
  });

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
    calcularProgressoOrcamento(this.gastoMesAtual(), this.orcamentoMensal(), this.mesOrcamento, this.hojeOrcamento),
  );

  /** Mesmo cálculo, mas pro mês selecionado no resumo de impressão -- mês passado não mostra "por
   * dia" (a função pura já cobre isso: só o mês corrente de verdade tem "dias restantes"). */
  protected readonly progressoOrcamentoMesResumo = computed(() => {
    const mes = this.mesResumoEfetivo() ?? formatarMes(this.hojeOrcamento);
    return calcularProgressoOrcamento(calcularGasto(this.transacoesDoMesResumo()), this.orcamentoMensal(), mes, this.hojeOrcamento);
  });

  /** Categoria de onde mais saiu dinheiro, com o total gasto (positivo) e quantas transações. Receita
   * não concorre: "a maior é Salário" não diz nada sobre os gastos. null quando nada saiu. */
  protected readonly maiorGasto = computed(() => {
    const gastos = [...gastoPorCategoria(this.transacoesExpandidas())].map(([categoria, gasto]) => ({ categoria, ...gasto }));
    const maior = gastos.reduce((atual, item) => (item.valor > atual.valor ? item : atual), { categoria: '', valor: 0, quantidade: 0 });
    return maior.valor > 0 ? maior : null;
  });

  /** Categorias ordenadas por valor absoluto (maior primeiro), com percentual do total e largura da barra (0-100, relativa à maior categoria). */
  protected readonly categoriasOrdenadas = computed(() => {
    const totais = this.totalPorCategoria();
    const somaAbsoluta = totais.reduce((soma, [, valor]) => soma + Math.abs(valor), 0);
    const maiorAbsoluto = totais.reduce((maior, [, valor]) => Math.max(maior, Math.abs(valor)), 0);
    return [...totais]
      .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))
      .map(([categoria, valor]) => ({
        categoria,
        valor,
        percentual: somaAbsoluta > 0 ? (Math.abs(valor) / somaAbsoluta) * 100 : 0,
        largura: maiorAbsoluto > 0 ? (Math.abs(valor) / maiorAbsoluto) * 100 : 0,
      }));
  });

  /** Total e quantidade por etiqueta, de TODAS as transações (mesmo recorte do gráfico "Por
   * categoria", não do filtro da tela) -- uma transação com 2 etiquetas entra na soma das duas.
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

  /** Meses (aaaa-mm) presentes nas transações importadas, para o filtro de mês. */
  protected readonly mesesDisponiveis = computed(() => {
    const meses = new Set(this.transacoes().map((transacao) => transacao.data.slice(0, 7)));
    return [...meses].sort();
  });

  /** Nomes de categoria oferecidos nas checkboxes do filtro: ativas, exceto "Outros" -- "só sem
   * categoria" é o atalho dedicado para ela (ver `filtroSemCategoria`), não faz sentido escolhê-la
   * das duas formas ao mesmo tempo. */
  protected readonly categoriasParaFiltro = computed(() =>
    this.categorias()
      .filter((categoria) => !categoria.arquivada && categoria.nome !== this.categoriesService.nomeDaPadrao('Outros'))
      .map((categoria) => categoria.nome),
  );

  /** Etiquetas usadas em ao menos uma transação, ordenadas (sem acento/maiúscula na ordenação) --
   * alimenta a sugestão ao digitar (datalist) e as opções do filtro por etiqueta. */
  protected readonly etiquetasConhecidas = computed(() => {
    const todas = new Set<string>();
    for (const transacao of this.transacoes()) {
      for (const etiqueta of transacao.etiquetas ?? []) {
        todas.add(etiqueta);
      }
    }
    return [...todas].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  });

  /** Transações após busca por descrição (ignora acentos e maiúsculas/minúsculas) + filtro de
   * categoria (várias, ou "só sem categoria") + faixa de valor + filtro de mês (o "recorte" da busca). */
  protected readonly transacoesFiltradas = computed(() => {
    const busca = normalizarTextoBusca(this.buscaDescricao());
    const etiquetasSelecionadas = this.filtroEtiquetas();
    const valorMin = this.filtroValorMin();
    const valorMax = this.filtroValorMax();
    const mes = this.filtroMes();
    return this.transacoes().filter((transacao) => {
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
  protected readonly totalFiltrado = computed(() =>
    this.transacoesFiltradasExpandidas().reduce((soma, transacao) => soma + transacao.valor, 0),
  );

  /** Há algum filtro (busca, categoria, sem categoria, valor ou mês) diferente do padrão — controla
   * se o botão "Limpar filtros" aparece. */
  protected readonly existemFiltrosAtivos = computed(
    () =>
      this.buscaDescricao().trim() !== '' ||
      this.filtroCategorias().size > 0 ||
      this.filtroSemCategoria() ||
      this.filtroEtiquetas().size > 0 ||
      this.filtroValorMin() !== null ||
      this.filtroValorMax() !== null ||
      this.filtroMes() !== 'todos',
  );

  /** Índice da linha com foco (tabindex roving) na tabela de transações; clampado ao recorte
   * filtrado atual, pra nunca apontar pra uma linha que o filtro já escondeu. */
  private readonly indiceLinhaFocadaBruto = signal(0);
  protected readonly indiceLinhaFocada = computed(() => {
    const total = this.transacoesFiltradas().length;
    if (total === 0) return 0;
    return Math.min(this.indiceLinhaFocadaBruto(), total - 1);
  });

  /** Mês escolhido se ainda estiver entre os disponíveis; senão o mais recente (ou null, sem transações). */
  protected readonly mesResumoEfetivo = computed(() => {
    const meses = this.mesesDisponiveis();
    const escolhido = this.mesResumo();
    if (escolhido && meses.includes(escolhido)) {
      return escolhido;
    }
    return meses.length > 0 ? meses[meses.length - 1] : null;
  });

  /** Transações do mês do resumo de impressão (todas, não o recorte dos filtros da tela principal) --
   * expandidas pelas partes de cada divisão, como `transacoesExpandidas`. */
  protected readonly transacoesDoMesResumo = computed(() => {
    const mes = this.mesResumoEfetivo();
    if (!mes) {
      return [];
    }
    return this.transacoesExpandidas().filter((transacao) => transacao.data.slice(0, 7) === mes);
  });

  protected readonly totalMesResumo = computed(() =>
    this.transacoesDoMesResumo().reduce((soma, transacao) => soma + transacao.valor, 0),
  );

  /** Agrupa transações por categoria: total, quantidade, percentual do total absoluto do grupo e largura da
   * barra (0-100, relativa à maior categoria do grupo) -- maior valor absoluto primeiro. */
  private agruparPorCategoria(
    transacoes: Transacao[],
  ): Array<{ categoria: Categoria; valor: number; quantidade: number; percentual: number; largura: number }> {
    const totais = new Map<Categoria, { valor: number; quantidade: number }>();
    for (const transacao of transacoes) {
      const atual = totais.get(transacao.categoria) ?? { valor: 0, quantidade: 0 };
      totais.set(transacao.categoria, { valor: atual.valor + transacao.valor, quantidade: atual.quantidade + 1 });
    }
    const somaAbsoluta = [...totais.values()].reduce((soma, item) => soma + Math.abs(item.valor), 0);
    const maiorAbsoluto = [...totais.values()].reduce((maior, item) => Math.max(maior, Math.abs(item.valor)), 0);
    return [...totais.entries()]
      .sort((a, b) => Math.abs(b[1].valor) - Math.abs(a[1].valor))
      .map(([categoria, { valor, quantidade }]) => ({
        categoria,
        valor,
        quantidade,
        percentual: somaAbsoluta > 0 ? (Math.abs(valor) / somaAbsoluta) * 100 : 0,
        largura: maiorAbsoluto > 0 ? (Math.abs(valor) / maiorAbsoluto) * 100 : 0,
      }));
  }

  /** Total, quantidade e percentual por categoria do mês do resumo de impressão (ordenado por valor absoluto, maior primeiro). */
  protected readonly categoriasMesResumo = computed(() => this.agruparPorCategoria(this.transacoesDoMesResumo()));

  /** Progresso de meta por categoria do mês do resumo de impressão -- mesmo cálculo do painel da tela
   * principal (`resumoCategoriasRecorte`), mas sobre as categorias do mês impresso em vez do recorte
   * filtrado. Categoria sem meta definida entra com `meta: null` / estado `'sem-meta'`. */
  protected readonly metasMesResumo = computed(() => this.compararComMetas(this.categoriasMesResumo(), this.transacoesDoMesResumo()));

  /** Junta a cada categoria a meta dela e o quanto `doMes` já gastou. É a mesma conta do orçamento e do
   * maior gasto (`gastoPorCategoria`): receita não conta e estorno abate. */
  private compararComMetas<T extends { categoria: Categoria }>(itens: T[], doMes: Transacao[]) {
    const gastos = gastoPorCategoria(doMes);
    return itens.map((item) => {
      const meta = this.metasService.obter(item.categoria);
      const valorMesMeta = gastos.get(item.categoria)?.valor ?? 0;
      const progresso = calcularProgressoMeta(valorMesMeta, meta);
      return {
        ...item,
        meta,
        valorMesMeta,
        estadoMeta: progresso.estado,
        percentualMeta: progresso.percentual,
        larguraMeta: progresso.largura,
      };
    });
  }

  /** Há ao menos uma categoria com meta definida no mês do resumo -- controla se a seção "Metas do
   * mês" aparece na folha de impressão (card: metas aparecem "quando existirem", não sempre). */
  protected readonly temMetasMesResumo = computed(() => this.metasMesResumo().some((item) => item.meta !== null));

  /** Texto alternativo das barras por categoria da folha de impressão, para leitores de tela (role="img" + aria-label). */
  protected readonly descricaoBarrasMesResumo = computed(() => {
    const itens = this.categoriasMesResumo();
    if (itens.length === 0) {
      return 'Gráfico de barras por categoria: nenhuma transação neste mês.';
    }
    const partes = itens.map(
      (item) => `${item.categoria}: ${formatarReais(item.valor)} (${formatarPercentual(item.percentual)} por cento do mês)`,
    );
    return `Gráfico de barras por categoria, do maior para o menor. ${partes.join('. ')}.`;
  });

  /** Mês (aaaa-mm) imediatamente anterior ao mês do resumo, por calendário (não pelo `mesesDisponiveis`) —
   * null quando não há mês de resumo selecionado (nenhuma transação importada). */
  protected readonly mesAnteriorResumo = computed(() => {
    const mes = this.mesResumoEfetivo();
    if (!mes) {
      return null;
    }
    const [ano, mesNumero] = mes.split('-').map(Number);
    const dataAnterior = new Date(Date.UTC(ano, mesNumero - 2, 1));
    return `${dataAnterior.getUTCFullYear()}-${String(dataAnterior.getUTCMonth() + 1).padStart(2, '0')}`;
  });

  /** Transações do mês anterior ao do resumo -- null quando não há nenhuma transação importada
   * para esse mês (sem dado pra comparar, não apenas "zero"). */
  protected readonly transacoesDoMesAnteriorResumo = computed(() => {
    const mesAnterior = this.mesAnteriorResumo();
    if (!mesAnterior) {
      return null;
    }
    const transacoesDoMes = this.transacoesExpandidas().filter((transacao) => transacao.data.slice(0, 7) === mesAnterior);
    return transacoesDoMes.length > 0 ? transacoesDoMes : null;
  });

  /** Comparação por categoria do mês do resumo contra o mês anterior: null quando o mês anterior não
   * tem nenhuma transação importada (sem dado pra comparar -- a tela mostra uma explicação em vez de
   * números). Quando o mês anterior tem dado, cada categoria do mês atual ganha a diferença de
   * magnitude (|valor atual| - |valor anterior|, não o valor com sinal -- "subiu"/"caiu" descreve o
   * tamanho do movimento na categoria, não se ficou mais positivo ou mais negativo) em valor e em %;
   * categoria sem transação no mês anterior (nova, ou anterior zerado) vira 'nova' em vez de % infinito.
   * Categoria que sumiu neste mês simplesmente não aparece (a lista parte de `categoriasMesResumo`, que
   * só tem categorias com transação no mês atual). */
  protected readonly comparativoCategoriasMesResumo = computed((): ComparativoCategoria[] | null => {
    const transacoesAnterior = this.transacoesDoMesAnteriorResumo();
    if (!transacoesAnterior) {
      return null;
    }
    const totaisAnterior = this.agruparPorCategoria(transacoesAnterior);
    const mapaAnterior = new Map(totaisAnterior.map((item) => [item.categoria, item.valor]));
    return this.categoriasMesResumo().map(({ categoria, valor }) => {
      const valorAnterior = mapaAnterior.get(categoria) ?? 0;
      const magnitudeAtual = Math.abs(valor);
      const magnitudeAnterior = Math.abs(valorAnterior);
      const nova = magnitudeAnterior === 0;
      const diferencaValor = magnitudeAtual - magnitudeAnterior;
      const diferencaPercentual = nova ? null : (diferencaValor / magnitudeAnterior) * 100;
      const sinal: SinalComparativo = diferencaValor > 0 ? 'subiu' : diferencaValor < 0 ? 'caiu' : 'estavel';
      return { categoria, valor, valorAnterior, diferencaValor, diferencaPercentual, nova, sinal };
    });
  });

  /** As 3 categorias que mais subiram em relação ao mês anterior (maior diferença positiva), para destaque. */
  protected readonly maioresAltasComparativo = computed(() =>
    (this.comparativoCategoriasMesResumo() ?? [])
      .filter((item) => item.sinal === 'subiu')
      .sort((a, b) => b.diferencaValor - a.diferencaValor)
      .slice(0, 3),
  );

  /** As 3 categorias que mais caíram em relação ao mês anterior (maior diferença negativa), para destaque. */
  protected readonly maioresQuedasComparativo = computed(() =>
    (this.comparativoCategoriasMesResumo() ?? [])
      .filter((item) => item.sinal === 'caiu')
      .sort((a, b) => a.diferencaValor - b.diferencaValor)
      .slice(0, 3),
  );

  /** `transacoesFiltradas` expandida pelas partes de cada divisão -- base dos cálculos abaixo da
   * tabela (resumo por categoria e download do resumo mensal), que precisam contar cada parte na
   * sua própria categoria em vez da transação original inteira. Com filtro de categoria, ficam só
   * as partes das categorias escolhidas. */
  protected readonly transacoesFiltradasExpandidas = computed(() =>
    this.divisaoService
      .expandir(this.transacoesFiltradas())
      .filter((transacao) => this.passaNoFiltroCategoria(transacao.categoria)),
  );

  /** Total, quantidade e percentual por categoria do recorte filtrado na tela principal (busca + categoria + mês) —
   * exibido abaixo da tabela de transações; recalcula sozinho a cada correção de categoria ou desfazer, por
   * derivar de `transacoesFiltradas`, que por sua vez deriva do signal `transacoes`. Cada item já traz a meta
   * da categoria (se houver) e o progresso contra ela do gasto de um mês só (`mesMeta`): a meta é mensal, então
   * com todos os meses na tela a soma deles não serve para comparar. */
  protected readonly resumoCategoriasRecorte = computed(() => {
    const doMes = this.transacoesFiltradasExpandidas().filter((transacao) => transacao.data.slice(0, 7) === this.mesMeta());
    return this.compararComMetas(this.agruparPorCategoria(this.transacoesFiltradasExpandidas()), doMes);
  });

  /** Mês (aaaa-mm) comparado com as metas: o do filtro ou, com todos os meses, o mais recente importado. */
  protected readonly mesMeta = computed(() =>
    this.filtroMes() !== 'todos' ? this.filtroMes() : (this.mesesDisponiveis().at(-1) ?? ''),
  );

  /** Texto alternativo das barras do resumo por categoria do recorte, para leitores de tela (role="img" + aria-label). */
  protected readonly descricaoResumoCategoriasRecorte = computed(() => {
    const itens = this.resumoCategoriasRecorte();
    const rotuloRecorte = this.filtroMes() !== 'todos' ? this.rotuloMes(this.filtroMes()) : 'todos os meses';
    if (itens.length === 0) {
      return `Gráfico de barras por categoria (${rotuloRecorte}): nenhuma transação neste recorte.`;
    }
    const partes = itens.map(
      (item) => `${item.categoria}: ${formatarReais(item.valor)} (${formatarPercentual(item.percentual)} por cento do recorte)`,
    );
    return `Gráfico de barras por categoria (${rotuloRecorte}), do maior para o menor. ${partes.join('. ')}.`;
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

  /** As 8 maiores despesas (valor negativo) do mês do resumo, da mais cara pra menos cara. */
  protected readonly maioresGastosMesResumo = computed(() =>
    [...this.transacoesDoMesResumo()]
      .filter((transacao) => transacao.valor < 0)
      .sort((a, b) => a.valor - b.valor)
      .slice(0, 8),
  );

  /** Categoria escolhida na seção "Últimos meses" (null = série do total geral, todas as categorias). */
  protected readonly categoriaEvolucaoSelecionada = signal<Categoria | null>(null);

  /** Nomes a oferecer no seletor da seção "Últimos meses" -- só categorias ativas (mesmo padrão do filtro principal). */
  protected readonly categoriasEvolucaoMeses = computed(() =>
    this.categoriesService.categoriasAtivas().map((categoria) => categoria.nome),
  );

  /** `quantidade` meses (aaaa-mm) consecutivos por calendário terminando em `mesFinal`, do mais antigo pro mais recente. */
  private mesesConsecutivosAte(mesFinal: string, quantidade: number): string[] {
    const [ano, mesNumero] = mesFinal.split('-').map(Number);
    const meses: string[] = [];
    for (let i = quantidade - 1; i >= 0; i--) {
      const data = new Date(Date.UTC(ano, mesNumero - 1 - i, 1));
      meses.push(`${data.getUTCFullYear()}-${String(data.getUTCMonth() + 1).padStart(2, '0')}`);
    }
    return meses;
  }

  /** Quantos meses de calendário existem entre `mesA` e `mesB` (inclusive), B depois de A. */
  private diferencaEmMeses(mesA: string, mesB: string): number {
    const [anoA, mesNumeroA] = mesA.split('-').map(Number);
    const [anoB, mesNumeroB] = mesB.split('-').map(Number);
    return (anoB - anoA) * 12 + (mesNumeroB - mesNumeroA) + 1;
  }

  /** Janela de até 6 meses (calendário, consecutivos) terminando no mês mais recente com transação
   * importada -- [] quando não há nenhuma transação. "Até 6" (card: "para até 6 meses com dados"):
   * nunca volta antes do primeiro mês com transação importada, só preenche lacunas DENTRO do
   * intervalo que já tem histórico (ex.: jan e mar com dado, fev sem nenhuma transação vira
   * lacuna) -- não around 5 meses de lacuna antes do começo do histórico, quando só há 1 mês. */
  protected readonly mesesJanelaEvolucao = computed(() => {
    const meses = this.mesesDisponiveis();
    if (meses.length === 0) {
      return [];
    }
    const primeiro = meses[0];
    const ultimo = meses[meses.length - 1];
    const quantidade = Math.min(6, this.diferencaEmMeses(primeiro, ultimo));
    return this.mesesConsecutivosAte(ultimo, quantidade);
  });

  /** Transações agrupadas por mês (aaaa-mm) -- base para a série do total e da categoria escolhida
   * na evolução dos últimos meses. */
  private readonly transacoesPorMesEvolucao = computed(() => {
    const mapa = new Map<string, Transacao[]>();
    for (const transacao of this.transacoesExpandidas()) {
      const mes = transacao.data.slice(0, 7);
      const lista = mapa.get(mes);
      if (lista) {
        lista.push(transacao);
      } else {
        mapa.set(mes, [transacao]);
      }
    }
    return mapa;
  });

  /** Série (total geral ou, se escolhida, de uma categoria) para os meses de `mesesJanelaEvolucao`,
   * com a altura da barra (0-100, relativa ao maior valor absoluto não-lacuna da janela). Mês sem
   * NENHUMA transação importada vira lacuna (`valor: null`); mês com transação mas zero na série
   * escolhida é um zero de verdade, não lacuna. */
  protected readonly itensEvolucaoMeses = computed((): ItemEvolucaoMes[] => {
    const categoria = this.categoriaEvolucaoSelecionada();
    const mapa = this.transacoesPorMesEvolucao();
    const brutos = this.mesesJanelaEvolucao().map((mes) => {
      const transacoesDoMes = mapa.get(mes);
      if (!transacoesDoMes || transacoesDoMes.length === 0) {
        return { mes, valor: null as number | null };
      }
      const valor = categoria
        ? transacoesDoMes.filter((transacao) => transacao.categoria === categoria).reduce((soma, transacao) => soma + transacao.valor, 0)
        : transacoesDoMes.reduce((soma, transacao) => soma + transacao.valor, 0);
      return { mes, valor };
    });
    const maiorAbsoluto = brutos.reduce(
      (maior, item) => (item.valor === null ? maior : Math.max(maior, Math.abs(item.valor))),
      0,
    );
    return brutos.map((item) => ({
      mes: item.mes,
      rotuloMes: this.rotuloMes(item.mes),
      valor: item.valor,
      altura: item.valor === null || maiorAbsoluto === 0 ? 0 : (Math.abs(item.valor) / maiorAbsoluto) * 100,
    }));
  });

  /** Média dos meses com dado da série exibida (ignora lacunas) -- 0 quando a janela não tem nenhum mês com dado. */
  protected readonly mediaEvolucaoMeses = computed(() => {
    const comDado = this.itensEvolucaoMeses().filter((item): item is ItemEvolucaoMes & { valor: number } => item.valor !== null);
    if (comDado.length === 0) {
      return 0;
    }
    return comDado.reduce((soma, item) => soma + item.valor, 0) / comDado.length;
  });

  /** Mês de maior valor (não o de maior magnitude) da série exibida, ignorando lacunas -- null se a janela não tem nenhum mês com dado. */
  protected readonly mesMaisAltoEvolucaoMeses = computed((): MesValorEvolucao | null => {
    const comDado = this.itensEvolucaoMeses().filter((item): item is ItemEvolucaoMes & { valor: number } => item.valor !== null);
    if (comDado.length === 0) {
      return null;
    }
    const maior = comDado.reduce((maior, atual) => (atual.valor > maior.valor ? atual : maior));
    return { mes: maior.mes, rotuloMes: maior.rotuloMes, valor: maior.valor };
  });

  /** Texto alternativo do gráfico da evolução dos últimos meses, para leitores de tela (role="img" + aria-label). */
  protected readonly descricaoEvolucaoMeses = computed(() => {
    const rotuloSerie = this.categoriaEvolucaoSelecionada() ?? 'total (todas as categorias)';
    const itens = this.itensEvolucaoMeses();
    if (itens.length === 0) {
      return `Evolução dos últimos meses (${rotuloSerie}): nenhuma transação importada.`;
    }
    const partes = itens.map((item) =>
      item.valor === null ? `${item.rotuloMes}: sem dados` : `${item.rotuloMes}: ${formatarReais(item.valor)}`,
    );
    return `Evolução dos últimos meses (${rotuloSerie}), do mais antigo pro mais recente. ${partes.join('. ')}.`;
  });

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
      ultimoMesRotulo: this.rotuloMes(item.ultimoMes),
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
    this.anuncio.set(`"${item.nome}" marcada como não recorrente.`);
  }

  /** Texto alternativo do gráfico de barras, para leitores de tela (role="img" + aria-label). */
  protected readonly descricaoGraficoCategorias = computed(() => {
    const itens = this.categoriasOrdenadas();
    if (itens.length === 0) {
      return 'Gráfico de barras por categoria: nenhuma transação importada.';
    }
    const partes = itens.map(
      (item) => `${item.categoria}: ${formatarReais(item.valor)} (${formatarPercentual(item.percentual)} por cento do total)`,
    );
    return `Gráfico de barras por categoria, do maior para o menor. ${partes.join('. ')}.`;
  });

  async onArquivoSelecionado(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const arquivo = input.files?.[0];
    if (!arquivo) {
      return;
    }
    this.carregando.set(true);
    try {
      const buffer = await arquivo.arrayBuffer();
      const conteudo = this.csvParser.decodificarConteudo(buffer);
      if (pareceOfx(conteudo)) {
        this.prepararImportacaoOfx(conteudo);
      } else {
        this.prepararImportacao(conteudo);
      }
    } catch {
      this.erro.set(
        'Não foi possível ler o arquivo selecionado. Verifique se é um arquivo de texto (.csv) e tente novamente.',
      );
    } finally {
      input.value = '';
      this.carregando.set(false);
    }
  }

  /** Busca `public/dados-exemplo.csv` e importa direto, sem exigir download manual (estado vazio). */
  async carregarExemplo(): Promise<void> {
    this.carregando.set(true);
    this.erro.set(null);
    try {
      const resposta = await fetch('dados-exemplo.csv');
      if (!resposta.ok) {
        throw new Error(`fetch falhou com status ${resposta.status}`);
      }
      const conteudo = await resposta.text();
      this.importarCsv(conteudo);
    } catch {
      this.erro.set(
        'Não foi possível carregar o CSV de exemplo automaticamente. Use o link "Baixar CSV de exemplo" acima e importe o arquivo baixado.',
      );
    } finally {
      this.carregando.set(false);
    }
  }

  /** Detecta o formato do CSV e monta a prévia de conferência, sem importar ainda. */
  prepararImportacao(conteudo: string): void {
    const formato = this.csvParser.detectarFormato(conteudo);
    if (!formato) {
      const faltando = this.csvParser.diagnosticarColunasFaltando(conteudo);
      this.erro.set(
        `Não foi possível reconhecer as colunas do CSV. Faltou encontrar: ${faltando.join(', ')}. ` +
          'O cabeçalho precisa ter data, descrição e valor (ou débito e crédito separados).',
      );
      this.previaImportacao.set(null);
      return;
    }
    const { linhas: amostra, ignoradas } = this.csvParser.ler(conteudo);
    if (amostra.length === 0) {
      this.erro.set(`CSV sem linhas de dados válidas para importar. ${resumirIgnoradas(ignoradas)}`.trim());
      this.previaImportacao.set(null);
      return;
    }
    this.erro.set(null);
    const situacoes = this.duplicatasService.classificar(this.transacoes(), amostra);
    this.modoImportacaoRepetidas.set('pular');
    this.pularParecidas.set(this.duplicatasService.pareceMesmoExtrato(this.transacoes(), amostra, situacoes));
    this.previaImportacao.set({
      conteudo,
      formato,
      versaoOfx: null,
      amostra: amostra.slice(0, 5),
      totalLinhas: amostra.length,
      ...contarSituacoes(situacoes),
      ignoradas,
    });
    this.anuncio.set(resumirIgnoradas(ignoradas));
  }

  /** Mesmo papel de `prepararImportacao`, mas para um arquivo OFX (1.x SGML ou 2.x XML) em vez de
   * CSV: detecta a versão, extrai as transações e monta a mesma prévia de conferência. */
  prepararImportacaoOfx(conteudo: string): void {
    const { linhas, ignoradas } = this.ofxParser.ler(conteudo);
    if (linhas.length === 0) {
      this.erro.set(
        ('Não foi possível encontrar transações no arquivo OFX. Verifique se é um extrato OFX válido ' +
          `(versão 1.x ou 2.x) e se não está truncado. ${resumirIgnoradas(ignoradas)}`).trim(),
      );
      this.previaImportacao.set(null);
      return;
    }
    this.erro.set(null);
    const situacoes = this.duplicatasService.classificar(this.transacoes(), linhas);
    this.modoImportacaoRepetidas.set('pular');
    this.pularParecidas.set(this.duplicatasService.pareceMesmoExtrato(this.transacoes(), linhas, situacoes));
    this.previaImportacao.set({
      conteudo,
      formato: null,
      versaoOfx: this.ofxParser.detectarVersao(conteudo),
      amostra: linhas.slice(0, 5),
      totalLinhas: linhas.length,
      ...contarSituacoes(situacoes),
      ignoradas,
    });
    this.anuncio.set(resumirIgnoradas(ignoradas));
  }

  /** Confirma a prévia de conferência e efetivamente importa as transações, respeitando a
   * escolha de pular (padrão) ou importar mesmo assim as linhas repetidas. */
  confirmarImportacao(): void {
    const previa = this.previaImportacao();
    if (!previa) {
      return;
    }
    const pularRepetidas = this.modoImportacaoRepetidas() === 'pular';
    if (previa.formato) {
      this.importarCsv(previa.conteudo, pularRepetidas, this.pularParecidas());
    } else {
      this.importarOfx(previa.conteudo, pularRepetidas, this.pularParecidas());
    }
    this.previaImportacao.set(null);
  }

  cancelarImportacao(): void {
    this.anuncio.set('');
    this.previaImportacao.set(null);
    this.erro.set(null);
  }

  atualizarModoImportacaoRepetidas(modo: 'pular' | 'todas'): void {
    this.modoImportacaoRepetidas.set(modo);
  }

  /** Tira do arquivo o que a prévia mandou pular. */
  private linhasAImportar<T extends LinhaImportavel>(linhas: T[], pularRepetidas: boolean, pularParecidas: boolean): T[] {
    const situacoes = this.duplicatasService.classificar(this.transacoes(), linhas);
    return linhas.filter(
      (_, indice) => !(pularRepetidas && situacoes[indice] === 'repetida') && !(pularParecidas && situacoes[indice] === 'parecida'),
    );
  }

  rotuloCampo(campo: CampoCsv): string {
    return ROTULOS_CAMPO[campo];
  }

  /** Importa as transações do CSV, somando-as às já existentes (um extrato de novembro seguido
   * de um extrato 15/11-15/12 não apaga o primeiro). `pularRepetidas` (padrão true) descarta as
   * linhas que já estão na lista (mesma data, valor e descrição normalizada) antes de somar --
   * uma reimportação do mesmo período não dobra o resumo mensal. */
  importarCsv(conteudo: string, pularRepetidas = true, pularParecidas = false): void {
    const linhas = this.csvParser.parse(conteudo);
    if (linhas.length === 0) {
      this.erro.set(
        'CSV vazio ou sem linhas válidas. Verifique se a primeira linha é o cabeçalho e as demais seguem o formato data,descricao,valor — por exemplo: 2026-01-05,Mercado,-45.90.',
      );
      return;
    }
    this.erro.set(null);
    const existentes = this.transacoes();
    const novas: Transacao[] = this.linhasAImportar(linhas, pularRepetidas, pularParecidas).map((linha, indice) => ({
      id: `${Date.now()}-${indice}-${Math.random().toString(36).slice(2, 8)}`,
      data: linha.data,
      descricao: linha.descricao,
      valor: linha.valor,
      identificadorOriginal: linha.identificadorOriginal,
      categoria: this.rulesService.sugerir(linha.descricao) ?? this.categorizer.sugerir(linha.descricao),
      categoriaCorrigida: false,
    }));
    const lista = [...existentes, ...novas];
    this.transacoes.set(lista);
    this.persistence.salvarTransacoes(lista);
    this.limparFiltros();
  }

  /** Mesmo papel de `importarCsv` (acumula sem substituir, mesma escolha de pular/importar
   * repetidas), mas pra um arquivo OFX. Guarda o identificador (FITID) em cada transação nova --
   * é ele que detecta a repetição numa reimportação mesmo que a descrição mude levemente. */
  importarOfx(conteudo: string, pularRepetidas = true, pularParecidas = false): void {
    const linhas = this.ofxParser.parse(conteudo);
    if (linhas.length === 0) {
      this.erro.set('Arquivo OFX sem transações válidas para importar.');
      return;
    }
    this.erro.set(null);
    const existentes = this.transacoes();
    const novas: Transacao[] = this.linhasAImportar(linhas, pularRepetidas, pularParecidas).map((linha, indice) => ({
      id: `${Date.now()}-${indice}-${Math.random().toString(36).slice(2, 8)}`,
      data: linha.data,
      descricao: linha.descricao,
      valor: linha.valor,
      identificador: linha.identificador || undefined,
      categoria: this.rulesService.sugerir(linha.descricao) ?? this.categorizer.sugerir(linha.descricao),
      categoriaCorrigida: false,
    }));
    const lista = [...existentes, ...novas];
    this.transacoes.set(lista);
    this.persistence.salvarTransacoes(lista);
    this.limparFiltros();
  }

  /** Confirma a importação em lote (vários arquivos CSV/OFX de uma vez -- ver
   * `ImportarLoteComponent`, que já leu, classificou e deduplicou cada arquivo, inclusive entre
   * arquivos do mesmo lote). Só compara de novo com o que entrou na lista enquanto o lote esperava
   * a confirmação. Soma tudo numa ÚNICA atualização (uma gravação, não uma por arquivo) -- mesma categorização automática do
   * `importarCsv`/`importarOfx`. */
  confirmarLoteImportacao(linhas: LinhaLoteNova[]): void {
    if (linhas.length === 0) {
      return;
    }
    this.persistence.sincronizarTudo();
    const existentes = this.transacoes();
    const conferidas = linhas[0].conferidaCom;
    const entraramDepois = conferidas ? existentes.filter((transacao) => !conferidas.has(transacao.id)) : [];
    const repetidas = this.duplicatasService.detectarRepetidas(entraramDepois, linhas);
    const linhasAImportar = linhas.filter((_, indice) => !repetidas[indice]);
    const puladas = linhas.length - linhasAImportar.length;
    if (puladas > 0) {
      this.anuncio.set(`${puladas} transação(ões) do lote não entraram de novo: já tinham sido importadas enquanto ele esperava a confirmação.`);
    }
    if (linhasAImportar.length === 0) {
      return;
    }
    const novas: Transacao[] = linhasAImportar.map((linha, indice) => ({
      id: `${Date.now()}-${indice}-${Math.random().toString(36).slice(2, 8)}`,
      data: linha.data,
      descricao: linha.descricao,
      valor: linha.valor,
      identificador: linha.identificador || undefined,
      identificadorOriginal: linha.identificadorOriginal,
      categoria: this.rulesService.sugerir(linha.descricao) ?? this.categorizer.sugerir(linha.descricao),
      categoriaCorrigida: false,
    }));
    const lista = [...existentes, ...novas];
    this.transacoes.set(lista);
    this.persistence.salvarTransacoes(lista);
    this.limparFiltros();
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

  /** Volta busca e filtros ao estado inicial (chamado após importar um CSV novo, que substitui a lista). */
  limparFiltros(): void {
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

  /** Nome da linha da tabela para o leitor de tela. */
  protected descricaoLinha(transacao: Transacao): string {
    return `${formatarData(transacao.data)} — ${transacao.descricao}, ${formatarReais(transacao.valor)}, categoria ${transacao.categoria}`;
  }

  /** "2026-01" -> "01/2026", para o rótulo do filtro de mês. */
  rotuloMes(mes: string): string {
    const [ano, mesNumero] = mes.split('-');
    return `${mesNumero}/${ano}`;
  }

  atualizarMeta(categoria: Categoria, valorTexto: string): void {
    this.metasService.definirPeloTexto(categoria, valorTexto);
  }

  /** Texto do sinal da comparação com o mês anterior, lido pelo leitor de tela e mostrado na tela
   * (requisito: sinal indicado por texto, não só cor/seta). */
  rotuloSinalComparativo(sinal: SinalComparativo): string {
    return sinal === 'subiu' ? 'subiu' : sinal === 'caiu' ? 'caiu' : 'estável';
  }

  /** Seta decorativa (aria-hidden no template) que acompanha o texto do sinal. */
  setaSinalComparativo(sinal: SinalComparativo): string {
    return sinal === 'subiu' ? '▲' : sinal === 'caiu' ? '▼' : '●';
  }

  // `change` do md-outlined-select dispara 2x no navegador real pra 1 escolha; o guard no
  // topo do método trata a 2a chamada (um no-op) sem empilhar uma correção duplicada.
  corrigirCategoria(id: string, categoria: Categoria): void {
    const transacao = this.transacoes().find((item) => item.id === id);
    if (!transacao) {
      return;
    }
    if (transacao.categoria === categoria && transacao.categoriaCorrigida) {
      return;
    }
    const transacoesAntes = this.transacoes();
    const regrasAntes = this.rulesService.regras();
    this.transacoes.update((lista) =>
      lista.map((item) => (item.id === id ? { ...item, categoria, categoriaCorrigida: true } : item)),
    );
    this.persistence.salvarTransacoes(this.transacoes());
    const regraAprendida = this.rulesService.aprender(transacao.descricao, categoria);
    const reverter = this.prepararReversao(transacoesAntes);
    const reverterRegras = this.rulesService.prepararReversao(regrasAntes, this.categoriesService.prepararTradutor());
    this.undoService.empilhar({
      tipo: 'correcao',
      descricao: `Correção de categoria de "${transacao.descricao}"`,
      restaurar: () => {
        this.reverterTransacoes(reverter);
        reverterRegras();
      },
    });
    const extra = this.prepararOfertaRegra(regraAprendida, transacao.descricao, categoria);
    this.anuncio.set(`Categoria de "${transacao.descricao}" corrigida para ${categoria}.${extra}`);
  }

  /** Decide se vale oferecer generalizar a regra recém-aprendida (padrão = descrição inteira) para
   * um trecho sem número de documento/data, e monta o texto a anexar no anúncio de leitor de tela.
   * Não oferece se não há o que generalizar (trecho igual à descrição) nem se o usuário já recusou
   * este mesmo trecho nesta sessão, nem se não sobra nenhuma transação pra reclassificar com ele. */
  private prepararOfertaRegra(
    regraAprendida: RegraCategorizacao | null,
    descricao: string,
    categoria: Categoria,
  ): string {
    this.ofertaRegra.set(null);
    if (!regraAprendida) {
      return '';
    }
    const trecho = this.sugestaoRegra.sugerirTrecho(descricao);
    const trechoNormalizado = trecho.trim().toLowerCase();
    if (trechoNormalizado === descricao.trim().toLowerCase() || this.trechosRecusados.has(trechoNormalizado)) {
      return '';
    }
    const quantidade = this.sugestaoRegra.contarTransacoesParaReclassificar(this.transacoes(), trecho, categoria);
    if (quantidade === 0) {
      return '';
    }
    this.ofertaRegra.set({ regraId: regraAprendida.id, trecho, categoria, quantidade });
    const plural = quantidade === 1 ? 'transação' : 'transações';
    return ` Aplicar a todas com "${trecho}"? (${quantidade} ${plural}). Use o botão "Criar regra" ou "Agora não".`;
  }

  /** Abre o painel "Dividir" da linha (ação da tabela). */
  abrirDivisao(id: string): void {
    this.transacaoEmDivisaoId.set(id);
  }

  fecharDivisao(): void {
    this.transacaoEmDivisaoId.set(null);
  }

  /** Aplica a divisão confirmada no painel (`app-dividir-transacao` já validou; revalida aqui como
   * defesa em profundidade, igual o restante do app não confia cegamente em eventos de filhos).
   * Regras aprendidas NÃO são criadas a partir de transação dividida (card) -- ao contrário de
   * `corrigirCategoria`, não chama `rulesService.aprender` nem oferece generalizar regra. */
  confirmarDivisao(id: string, partes: ParteTransacao[]): void {
    const emCentavosExatos = partes.map((parte) => ({ ...parte, valor: arredondarCentavos(parte.valor) }));
    const transacao = this.transacoes().find((item) => item.id === id);
    if (!transacao) {
      return;
    }
    const resultado = this.divisaoService.validar(
      transacao.valor,
      emCentavosExatos.map((parte) => ({ categoria: parte.categoria, valor: parte.valor })),
    );
    if (!resultado.ok) {
      this.erro.set(resultado.erro);
      return;
    }
    this.erro.set(null);
    const transacoesAntes = this.transacoes();
    this.transacoes.update((lista) => lista.map((item) => (item.id === id ? { ...item, partes: emCentavosExatos } : item)));
    this.persistence.salvarTransacoes(this.transacoes());
    this.fecharDivisao();
    const reverter = this.prepararReversao(transacoesAntes);
    this.undoService.empilhar({
      tipo: 'divisao',
      descricao: `Divisão de "${transacao.descricao}"`,
      restaurar: () => {
        this.reverterTransacoes(reverter);
      },
    });
    this.anuncio.set(`"${transacao.descricao}" dividida em ${partes.length} partes.`);
  }

  /** "Desfazer divisão" da própria linha -- botão dedicado na tabela, além do Ctrl+Z geral (que
   * também funciona, via o mesmo `undoService.empilhar` de `confirmarDivisao`): não depende da
   * pilha de desfazer ainda ter esta divisão no topo. */
  reverterDivisao(id: string): void {
    const transacao = this.transacoes().find((item) => item.id === id);
    if (!transacao?.partes) {
      return;
    }
    const transacoesAntes = this.transacoes();
    this.transacoes.update((lista) => lista.map((item) => (item.id === id ? { ...item, partes: undefined } : item)));
    this.persistence.salvarTransacoes(this.transacoes());
    const reverter = this.prepararReversao(transacoesAntes);
    this.undoService.empilhar({
      tipo: 'divisao',
      descricao: `Divisão de "${transacao.descricao}"`,
      restaurar: () => {
        this.reverterTransacoes(reverter);
      },
    });
    this.anuncio.set(`Divisão de "${transacao.descricao}" desfeita.`);
  }

  /** Aceita a oferta: generaliza a regra recém-aprendida para o trecho (sem número de documento ou
   * data) e reclassifica na hora as transações que casam e ainda não estão na categoria da regra.
   * Desfazível pelo mesmo mecanismo de desfazer (botão/Ctrl+Z) das demais edições de regra. */
  protected aceitarOfertaRegra(): void {
    const oferta = this.ofertaRegra();
    if (!oferta) {
      return;
    }
    const regrasAntes = this.rulesService.regras();
    const transacoesAntes = this.transacoes();
    this.rulesService.atualizarPadrao(oferta.regraId, oferta.trecho);
    const trechoNormalizado = oferta.trecho.toLowerCase();
    const lista = this.transacoes().map((transacao) =>
      transacao.categoria !== oferta.categoria && transacao.descricao.toLowerCase().includes(trechoNormalizado)
        ? { ...transacao, categoria: oferta.categoria }
        : transacao,
    );
    this.transacoes.set(lista);
    this.persistence.salvarTransacoes(lista);
    this.ofertaRegra.set(null);
    const plural = oferta.quantidade === 1 ? 'transação reclassificada' : 'transações reclassificadas';
    this.anuncio.set(`Regra "${oferta.trecho}" criada. ${oferta.quantidade} ${plural}.`);
    const reverter = this.prepararReversao(transacoesAntes);
    const reverterRegras = this.rulesService.prepararReversao(regrasAntes, this.categoriesService.prepararTradutor());
    this.undoService.empilhar({
      tipo: 'regra',
      descricao: `Criar regra "${oferta.trecho}"`,
      restaurar: () => {
        reverterRegras();
        this.reverterTransacoes(reverter);
      },
    });
  }

  /** Recusa a oferta: fecha o aviso sem criar a regra generalizada e não insiste de novo nesta
   * sessão para o mesmo trecho (a regra exata já aprendida pela correção continua valendo). */
  protected recusarOfertaRegra(): void {
    const oferta = this.ofertaRegra();
    if (!oferta) {
      return;
    }
    this.trechosRecusados.add(oferta.trecho.toLowerCase());
    this.ofertaRegra.set(null);
  }

  /** Limpa espaços nas pontas e colapsa espaços internos repetidos -- mesma normalização leve de
   * texto usado como etiqueta (não impede acento/maiúscula, só espaço redundante). */
  private normalizarEtiqueta(texto: string): string {
    return texto.trim().replace(/\s+/g, ' ');
  }

  /** Adiciona uma etiqueta à transação (ignora se vazia ou já aplicada, sem diferenciar
   * maiúscula/minúscula). Desfazível (Ctrl+Z). */
  adicionarEtiqueta(id: string, textoBruto: string): void {
    const etiqueta = this.normalizarEtiqueta(textoBruto);
    if (!etiqueta) {
      return;
    }
    const transacao = this.transacoes().find((item) => item.id === id);
    if (!transacao) {
      return;
    }
    const atuais = transacao.etiquetas ?? [];
    if (atuais.some((item) => item.toLowerCase() === etiqueta.toLowerCase())) {
      return;
    }
    const transacoesAntes = this.transacoes();
    this.transacoes.update((lista) =>
      lista.map((item) => (item.id === id ? { ...item, etiquetas: [...atuais, etiqueta] } : item)),
    );
    this.persistence.salvarTransacoes(this.transacoes());
    this.anuncio.set(`Etiqueta "${etiqueta}" adicionada a "${transacao.descricao}".`);
    const reverter = this.prepararReversao(transacoesAntes);
    this.undoService.empilhar({
      tipo: 'etiqueta',
      descricao: `Adicionar etiqueta "${etiqueta}"`,
      restaurar: () => {
        this.reverterTransacoes(reverter);
      },
    });
  }

  /** Remove uma etiqueta só desta transação. Desfazível (Ctrl+Z). */
  removerEtiquetaDaTransacao(id: string, etiqueta: string): void {
    const transacao = this.transacoes().find((item) => item.id === id);
    if (!transacao) {
      return;
    }
    const transacoesAntes = this.transacoes();
    this.transacoes.update((lista) =>
      lista.map((item) => (item.id === id ? { ...item, etiquetas: (item.etiquetas ?? []).filter((e) => e !== etiqueta) } : item)),
    );
    this.persistence.salvarTransacoes(this.transacoes());
    this.anuncio.set(`Etiqueta "${etiqueta}" removida de "${transacao.descricao}".`);
    const reverter = this.prepararReversao(transacoesAntes);
    this.undoService.empilhar({
      tipo: 'etiqueta',
      descricao: `Remover etiqueta "${etiqueta}"`,
      restaurar: () => {
        this.reverterTransacoes(reverter);
      },
    });
  }

  /** Renomeia uma etiqueta em TODAS as transações que a usam de uma vez (bloco "Por etiqueta" no
   * resumo). Se a transação já tiver a etiqueta nova também (ex.: juntando duas etiquetas em
   * uma), não duplica. Desfazível (Ctrl+Z). */
  renomearEtiquetaGlobal(evento: RenomearEtiquetaEvento): void {
    const nova = this.normalizarEtiqueta(evento.nova);
    if (!nova || nova.toLowerCase() === evento.antiga.toLowerCase()) {
      return;
    }
    const transacoesAntes = this.transacoes();
    this.transacoes.update((lista) =>
      lista.map((item) => {
        const atuais = item.etiquetas ?? [];
        if (!atuais.some((e) => e.toLowerCase() === evento.antiga.toLowerCase())) {
          return item;
        }
        const semAntiga = atuais.filter((e) => e.toLowerCase() !== evento.antiga.toLowerCase());
        const jaTemNova = semAntiga.some((e) => e.toLowerCase() === nova.toLowerCase());
        return { ...item, etiquetas: jaTemNova ? semAntiga : [...semAntiga, nova] };
      }),
    );
    this.persistence.salvarTransacoes(this.transacoes());
    this.filtroEtiquetas.update((atual) => {
      if (!atual.has(evento.antiga)) {
        return atual;
      }
      const novo = new Set(atual);
      novo.delete(evento.antiga);
      novo.add(nova);
      return novo;
    });
    this.anuncio.set(`Etiqueta "${evento.antiga}" renomeada para "${nova}" em todas as transações.`);
    const reverter = this.prepararReversao(transacoesAntes);
    this.undoService.empilhar({
      tipo: 'etiqueta',
      descricao: `Renomear etiqueta "${evento.antiga}"`,
      restaurar: () => {
        this.reverterTransacoes(reverter);
      },
    });
  }

  /** Remove uma etiqueta de TODAS as transações que a usam de uma vez. Desfazível (Ctrl+Z). */
  removerEtiquetaGlobal(etiqueta: string): void {
    const transacoesAntes = this.transacoes();
    this.transacoes.update((lista) =>
      lista.map((item) =>
        (item.etiquetas ?? []).includes(etiqueta) ? { ...item, etiquetas: (item.etiquetas ?? []).filter((e) => e !== etiqueta) } : item,
      ),
    );
    this.persistence.salvarTransacoes(this.transacoes());
    this.filtroEtiquetas.update((atual) => {
      if (!atual.has(etiqueta)) {
        return atual;
      }
      const novo = new Set(atual);
      novo.delete(etiqueta);
      return novo;
    });
    this.anuncio.set(`Etiqueta "${etiqueta}" removida de todas as transações.`);
    const reverter = this.prepararReversao(transacoesAntes);
    this.undoService.empilhar({
      tipo: 'etiqueta',
      descricao: `Remover etiqueta "${etiqueta}" de todas as transações`,
      restaurar: () => {
        this.reverterTransacoes(reverter);
      },
    });
  }

  /** Atualiza (ou apaga, se vazia) a nota curta de uma transação, limitada a 280 caracteres. Desfazível (Ctrl+Z). */
  atualizarNota(id: string, notaBruta: string): void {
    const nota = notaBruta.trim().slice(0, 280);
    const transacao = this.transacoes().find((item) => item.id === id);
    if (!transacao) {
      return;
    }
    if ((transacao.nota ?? '') === nota) {
      return;
    }
    const transacoesAntes = this.transacoes();
    this.transacoes.update((lista) => lista.map((item) => (item.id === id ? { ...item, nota: nota || undefined } : item)));
    this.persistence.salvarTransacoes(this.transacoes());
    this.anuncio.set(nota ? `Nota de "${transacao.descricao}" atualizada.` : `Nota de "${transacao.descricao}" removida.`);
    const reverter = this.prepararReversao(transacoesAntes);
    this.undoService.empilhar({
      tipo: 'nota',
      descricao: `Editar nota de "${transacao.descricao}"`,
      restaurar: () => {
        this.reverterTransacoes(reverter);
      },
    });
  }

  /** Ativado pelo link "Pular para as transações" (1ª parada de Tab da página): foca direto a
   * linha atualmente ativa da tabela (tabindex roving — ver aoTeclaNaLinha), ou, se o filtro não
   * encontrou nenhuma, a mensagem de estado vazio do filtro -- nunca deixa o link não fazer nada. */
  protected pularParaTransacoes(): void {
    const linhaAtiva = document.querySelector<HTMLElement>('.tabela-transacoes tbody tr[tabindex="0"]');
    if (linhaAtiva) {
      linhaAtiva.focus();
      return;
    }
    document.querySelector<HTMLElement>('[data-testid="estado-vazio-filtro"]')?.focus();
  }

  /** Navegação por teclado na linha de transação focada (tabindex roving — só a linha ativa está
   * no tab order; as demais ficam em tabindex="-1"): ↑/↓ move o foco pra linha vizinha sem precisar
   * de Tab, Enter abre o seletor de categoria daquela linha pra trocar. O Ctrl/Cmd+Z de desfazer
   * continua funcionando com uma linha focada — este handler não bloqueia a propagação do evento
   * pro listener global em `onAtalhoTeclado`. */
  protected aoTeclaNaLinha(event: KeyboardEvent, indice: number): void {
    const linhaAtual = event.currentTarget as HTMLTableRowElement;

    // A tecla tem de ter sido pressionada com a PRÓPRIA linha focada, não um descendente (o
    // seletor de categoria aberto por Enter, por exemplo): keydown de dentro do seletor também
    // borbulha até aqui (a linha é ancestral dele no DOM), e sem este guard o ArrowDown que o
    // menu do seletor usa pra navegar entre opções seria "roubado" pra mover de linha também.
    if (event.target !== linhaAtual) {
      return;
    }

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      const vizinha = (
        event.key === 'ArrowDown' ? linhaAtual.nextElementSibling : linhaAtual.previousElementSibling
      ) as HTMLElement | null;
      if (!vizinha) {
        return;
      }
      event.preventDefault();
      linhaAtual.tabIndex = -1;
      vizinha.tabIndex = 0;
      vizinha.focus();
      this.indiceLinhaFocadaBruto.set(indice + (event.key === 'ArrowDown' ? 1 : -1));
      return;
    }

    if (event.key === 'Enter') {
      event.preventDefault();
      const seletor = linhaAtual.querySelector<HTMLElement>('md-outlined-select');
      seletor?.focus();
      seletor?.click();
    }
  }

  /** Reversão do que a ação que acabou de rodar mudou nas transações desde `antes`. */
  private prepararReversao(antes: Transacao[]): (atual: Transacao[]) => Transacao[] {
    return prepararReversao(antes, this.transacoes(), this.categoriesService.prepararTradutor());
  }

  /** Aplica uma reversão sobre a lista atual (nunca devolve a lista antiga inteira) e grava. */
  private reverterTransacoes(reverter: (atual: Transacao[]) => Transacao[]): void {
    this.transacoes.update(reverter);
    this.persistence.salvarTransacoes(this.transacoes());
  }

  /** Desfaz a última correção de categoria ou edição de regra (pilha em memória). Chamado pelo botão e pelo atalho Ctrl/Cmd+Z. */
  desfazerUltimaAcao(): void {
    this.persistence.sincronizarTudo();
    const dados = () => [this.transacoes(), this.regras(), this.categorias(), this.metas()];
    const antes = dados();
    const acao = this.undoService.desfazer();
    if (!acao) {
      return;
    }
    this.anuncio.set(
      iguais(antes, dados())
        ? `${acao.descricao}: nada a desfazer, o que essa ação fez já tinha mudado depois.`
        : `${acao.descricao} desfeito.`,
    );
  }

  /** Alterna entre tema claro e escuro; a escolha fica fixa e persiste (deixa de seguir o sistema). */
  alternarTema(): void {
    this.temaService.alternar();
  }

  /** Recarrega a página pra servir a versão nova que o service worker já baixou em segundo plano. */
  recarregarParaAtualizar(): void {
    this.atualizacaoService.recarregar();
  }

  @HostListener('document:keydown', ['$event'])
  protected onAtalhoTeclado(event: KeyboardEvent): void {
    const alvo = event.target as HTMLElement | null;
    const emCampoEditavel = alvo?.tagName === 'INPUT' || alvo?.tagName === 'TEXTAREA' || alvo?.tagName === 'SELECT';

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
    this.transacoes.set(plano.transacoes);
    this.persistence.salvarTransacoes(plano.transacoes);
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
    const trechoParecidas =
      resumo.transacoesParecidas > 0
        ? ` ${resumo.transacoesParecidas} parecida(s) com as da lista ${plano.pularParecidas ? 'foram puladas' : 'entraram também'}.`
        : '';
    this.anuncio.set(
      plano.modo === 'juntar'
        ? `Cópia restaurada: ${resumo.transacoesNovas} transação(ões), ${resumo.regrasNovas} regra(s), ${resumo.categoriasNovas} categoria(s) e ${resumo.metasNovas} meta(s) nova(s) adicionada(s), sem duplicar o que já existia.${trechoParecidas}`
        : `Cópia restaurada substituindo tudo: ${resumo.totalTransacoesArquivo} transação(ões), ${resumo.totalRegrasArquivo} regra(s), ${resumo.totalCategoriasArquivo} categoria(s) e ${resumo.totalMetasArquivo} meta(s).`,
    );
  }

  /** Nomes a oferecer no seletor de categoria de uma linha: ativas + a categoria atual, mesmo arquivada. */
  opcoesCategoria(categoriaAtual: string): string[] {
    return this.categoriesService.opcoesParaSelecao(categoriaAtual);
  }

  criarCategoria(nome: string): void {
    const nova = this.categoriesService.criar(nome);
    if (!nova) {
      this.erro.set('Nome de categoria inválido ou já existente.');
      return;
    }
    this.erro.set(null);
    this.anuncio.set(`Categoria "${nova.nome}" criada.`);
  }

  /** Renomeia uma categoria e propaga o nome novo pras transações e regras que já usavam o nome antigo (histórico acompanha o renomear). */
  renomearCategoria(id: string, novoNome: string): void {
    const idsNaEpoca = new Set(this.categoriesService.categorias().map((categoria) => categoria.id));
    const nomeAnterior = this.categoriesService.renomear(id, novoNome);
    if (!nomeAnterior) {
      return;
    }
    this.propagarRenomeacao(nomeAnterior, novoNome.trim());
    this.erro.set(null);
    this.anuncio.set(`Categoria "${nomeAnterior}" renomeada para "${novoNome.trim()}".`);
    this.undoService.empilhar({
      tipo: 'categoria',
      descricao: `Renomear categoria "${nomeAnterior}"`,
      restaurar: () => {
        if (this.categoriesService.desfazerRenomeacao(id, novoNome.trim(), nomeAnterior, idsNaEpoca)) {
          this.propagarRenomeacao(novoNome.trim(), nomeAnterior);
        }
      },
    });
  }

  /** Tudo que guarda a categoria pelo nome (transação, parte, regra, meta e filtro) passa a usar o
   * novo, inclusive o que entrou na lista por outra aba. */
  private propagarRenomeacao(nomeAnterior: Categoria, nomeNovo: Categoria): void {
    this.transacoes.update((lista) =>
      trocarCategorias('transacoes', lista, (categoria) => (categoria === nomeAnterior ? nomeNovo : categoria)),
    );
    this.persistence.salvarTransacoes(this.transacoes());
    this.rulesService.renomearCategoriaEmRegras(nomeAnterior, nomeNovo);
    this.metasService.renomearCategoria(nomeAnterior, nomeNovo);
    this.trocarCategoriaNosFiltros(nomeAnterior, nomeNovo);
  }

  /** Filtro da tabela, série de "Últimos meses" e oferta de regra guardam a categoria pelo nome: acompanham a renomeação. */
  private trocarCategoriaNosFiltros(de: Categoria, para: Categoria): void {
    if (this.filtroCategorias().has(de)) {
      this.filtroCategorias.update((atual) => new Set([...atual].map((nome) => (nome === de ? para : nome))));
    }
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
      this.erro.set('Não é possível arquivar: precisa sobrar ao menos uma categoria ativa.');
      return;
    }
    this.erro.set(null);
    this.anuncio.set(`Categoria "${categoria?.nome ?? id}" arquivada.`);
    this.undoService.empilhar({
      tipo: 'categoria',
      descricao: `Arquivar categoria "${categoria?.nome ?? id}"`,
      restaurar: () => this.categoriesService.desarquivar(id),
    });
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

  /** Remove a regra após confirmação, reclassifica as transações que ela governava e empilha o desfazer. */
  confirmarRemoverRegra(id: string): void {
    const regrasAntes = this.rulesService.regras();
    const transacoesAntes = this.transacoes();
    const regraAlvo = regrasAntes.find((regra) => regra.id === id);
    this.confirmandoRemoverRegraId.set(null);
    if (!regraAlvo) {
      return;
    }
    this.rulesService.remover(id);
    this.reclassificarTransacoesAfetadas(regraAlvo.padrao, regraAlvo.categoria);
    this.anuncio.set(`Regra "${regraAlvo.padrao}" removida.`);
    const reverter = this.prepararReversao(transacoesAntes);
    const reverterRegras = this.rulesService.prepararReversao(regrasAntes, this.categoriesService.prepararTradutor());
    this.undoService.empilhar({
      tipo: 'regra',
      descricao: `Remoção da regra "${regraAlvo.padrao}"`,
      restaurar: () => {
        reverterRegras();
        this.reverterTransacoes(reverter);
      },
    });
  }

  atualizarPadraoRegra(id: string, padrao: string): void {
    const regrasAntes = this.rulesService.regras();
    const transacoesAntes = this.transacoes();
    const regraAnterior = regrasAntes.find((regra) => regra.id === id);
    this.rulesService.atualizarPadrao(id, padrao);
    if (regraAnterior && this.rulesService.regras() !== regrasAntes) {
      this.reclassificarTransacoesAfetadas(regraAnterior.padrao, regraAnterior.categoria);
    }
    this.empilharEdicaoDeRegra(id, regrasAntes, transacoesAntes);
  }

  atualizarCategoriaRegra(id: string, categoria: Categoria): void {
    const regrasAntes = this.rulesService.regras();
    const transacoesAntes = this.transacoes();
    const regraAnterior = regrasAntes.find((regra) => regra.id === id);
    this.rulesService.atualizarCategoria(id, categoria);
    if (regraAnterior && this.rulesService.regras() !== regrasAntes) {
      this.reclassificarTransacoesAfetadas(regraAnterior.padrao, regraAnterior.categoria);
    }
    this.empilharEdicaoDeRegra(id, regrasAntes, transacoesAntes);
  }

  /** Recalcula a categoria das transações que a regra (no seu padrão e categoria ANTERIORES à edição)
   * governava — ou seja, as que ainda batem no texto antigo e continuam com a categoria antiga. Uma
   * transação corrigida manualmente pra uma categoria diferente da regra não é tocada; ela já venceu
   * a regra antes e continua vencendo. */
  private reclassificarTransacoesAfetadas(padraoAnterior: string, categoriaAnterior: Categoria): void {
    let mudou = false;
    const lista = this.transacoes().map((transacao) => {
      if (transacao.categoria !== categoriaAnterior) {
        return transacao;
      }
      if (!regraVale(padraoAnterior, transacao.descricao)) {
        return transacao;
      }
      const novaCategoria = this.rulesService.sugerir(transacao.descricao) ?? this.categorizer.sugerir(transacao.descricao);
      if (novaCategoria === transacao.categoria) {
        return transacao;
      }
      mudou = true;
      return { ...transacao, categoria: novaCategoria };
    });
    if (!mudou) {
      return;
    }
    this.transacoes.set(lista);
    this.persistence.salvarTransacoes(lista);
  }

  /** Empilha a ação de desfazer para uma edição de regra, só se a edição de fato mudou algo (ignora tentativas inválidas, como padrão vazio). */
  private empilharEdicaoDeRegra(id: string, regrasAntes: RegraCategorizacao[], transacoesAntes: Transacao[]): void {
    if (this.rulesService.regras() === regrasAntes) {
      return;
    }
    const regraAnterior = regrasAntes.find((regra) => regra.id === id);
    const reverter = this.prepararReversao(transacoesAntes);
    const reverterRegras = this.rulesService.prepararReversao(regrasAntes, this.categoriesService.prepararTradutor());
    this.undoService.empilhar({
      tipo: 'regra',
      descricao: `Edição da regra "${regraAnterior?.padrao ?? id}"`,
      restaurar: () => {
        reverterRegras();
        this.reverterTransacoes(reverter);
      },
    });
    this.anuncio.set(`Regra "${regraAnterior?.padrao ?? id}" atualizada.`);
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
        this.erroRegras.set(resultado.erro ?? 'Arquivo de regras inválido.');
        return;
      }
      this.previaCarregarRegras.set(resultado.regras);
      this.previaCarregarMetas = resultado.metas;
    } catch {
      this.erroRegras.set('Não foi possível ler o arquivo selecionado.');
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
    this.anuncio.set(`${novasRegras.length} regra(s) carregada(s) do arquivo, substituindo ${regrasAntes.length} regra(s) anterior(es).`);
    this.undoService.empilhar({
      tipo: 'regra',
      descricao: 'Carregar regras de arquivo',
      restaurar: () => {
        reverterRegras();
        reverterMetas();
      },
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
    this.anuncio.set(
      this.existemFiltrosAtivos()
        ? `Exportando ${recorte.length} de ${this.transacoes().length} transações (só o recorte filtrado).`
        : `Exportando todas as ${recorte.length} transações.`,
    );
  }

  /** Baixa o resumo (mês;categoria;total;quantidade) do recorte visível na tela (mesmo recorte do "Exportar CSV"). */
  baixarResumoMensal(): void {
    const conteudo = this.exportService.gerarCsvResumoMensal(this.resumoMensalPorCategoria());
    this.exportService.baixarCsv(conteudo, this.exportService.nomeArquivoResumoMensal());
  }

  /** Abre a página de resumo mensal para impressão, começando no mês mais recente disponível. */
  abrirResumoImpressao(): void {
    this.mesResumo.set(null);
    this.modoResumoImpressao.set(true);
  }

  fecharResumoImpressao(): void {
    this.modoResumoImpressao.set(false);
  }

  atualizarMesResumo(mes: string): void {
    this.mesResumo.set(mes);
  }

  imprimirResumo(): void {
    window.print();
  }
}
