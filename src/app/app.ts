import { DecimalPipe } from '@angular/common';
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
import {
  ButtonComponent,
  CardComponent,
  ChipComponent,
  ListComponent,
  ListItemComponent,
  SelectComponent,
} from '@israelclucena/core';
import { CATEGORIAS, Categoria, Transacao } from './models/transaction';
import { RegraCategorizacao } from './models/rule';
import { AjudaService } from './services/ajuda.service';
import { CategorizerService } from './services/categorizer.service';
import { CategoriesService } from './services/categories.service';
import { CampoCsv, CsvParserService, FormatoDetectado, LinhaCsv } from './services/csv-parser.service';
import { ExportService } from './services/export.service';
import { PersistenceService } from './services/persistence.service';
import { RulesService } from './services/rules.service';
import { TemaService } from './services/tema.service';
import { UndoService } from './services/undo.service';

const ROTULOS_CAMPO: Record<CampoCsv, string> = {
  data: 'Data',
  descricao: 'Descrição',
  valor: 'Valor',
  debito: 'Débito',
  credito: 'Crédito',
};

export interface PreviaImportacao {
  conteudo: string;
  formato: FormatoDetectado;
  amostra: LinhaCsv[];
  totalLinhas: number;
}

@Component({
  selector: 'app-root',
  imports: [DecimalPipe, ButtonComponent, CardComponent, ChipComponent, ListComponent, ListItemComponent, SelectComponent],
  templateUrl: './app.html',
  styleUrl: './app.css',
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
})
export class App {
  private readonly csvParser = inject(CsvParserService);
  private readonly categorizer = inject(CategorizerService);
  private readonly rulesService = inject(RulesService);
  private readonly categoriesService = inject(CategoriesService);
  private readonly exportService = inject(ExportService);
  private readonly persistence = inject(PersistenceService);
  private readonly undoService = inject(UndoService);
  private readonly temaService = inject(TemaService);
  private readonly ajudaService = inject(AjudaService);

  protected readonly regras = this.rulesService.regras;
  protected readonly categorias = this.categoriesService.categorias;
  protected readonly podeDesfazer = this.undoService.podeDesfazer;
  protected readonly tema = this.temaService.tema;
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

  @HostBinding('class.tema-escuro')
  protected get temaEscuro(): boolean {
    return this.tema() === 'escuro';
  }
  protected readonly transacoes = signal<Transacao[]>(this.persistence.carregarTransacoes());
  protected readonly erro = signal<string | null>(null);
  protected readonly confirmandoApagarTudo = signal(false);
  /** Id da regra com a confirmação inline de remoção aberta na lista "Regras aprendidas" (null = nenhuma). */
  protected readonly confirmandoRemoverRegraId = signal<string | null>(null);
  /** "Apagar tudo" só faz sentido (e só aparece) quando há algo que ele de fato muda: transações, regras
   * aprendidas, ou categorias já diferentes do padrão semeado (criada, renomeada ou arquivada). */
  protected readonly existeAlgoParaApagar = computed(
    () =>
      this.transacoes().length > 0 ||
      this.regras().length > 0 ||
      this.categorias().length !== CATEGORIAS.length ||
      this.categorias().some((categoria) => categoria.arquivada || !CATEGORIAS.includes(categoria.nome as (typeof CATEGORIAS)[number])),
  );
  /** Mensagem lida pelo leitor de tela (região aria-live) ao corrigir uma categoria. */
  protected readonly anuncio = signal('');
  protected readonly previaImportacao = signal<PreviaImportacao | null>(null);
  protected readonly carregando = signal(false);

  protected readonly buscaDescricao = signal('');
  protected readonly filtroCategoria = signal<Categoria | 'todas'>('todas');
  protected readonly filtroMes = signal<string>('todos');

  /** Alterna entre a tela principal e a página de resumo mensal para impressão. */
  protected readonly modoResumoImpressao = signal(false);
  /** Mês escolhido na página de impressão; null = segue `mesResumoEfetivo` (o mês mais recente). */
  protected readonly mesResumo = signal<string | null>(null);

  protected readonly totalPorCategoria = computed(() => {
    const totais = new Map<Categoria, number>();
    for (const transacao of this.transacoes()) {
      totais.set(transacao.categoria, (totais.get(transacao.categoria) ?? 0) + transacao.valor);
    }
    return [...totais.entries()].sort((a, b) => b[1] - a[1]);
  });

  protected readonly totalGeral = computed(() =>
    this.transacoes().reduce((soma, transacao) => soma + transacao.valor, 0),
  );

  protected readonly maiorCategoria = computed(() => {
    const totais = this.totalPorCategoria();
    if (totais.length === 0) {
      return null;
    }
    return [...totais].sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))[0];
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

  /** Meses (aaaa-mm) presentes nas transações importadas, para o filtro de mês. */
  protected readonly mesesDisponiveis = computed(() => {
    const meses = new Set(this.transacoes().map((transacao) => transacao.data.slice(0, 7)));
    return [...meses].sort();
  });

  /** Transações após busca por descrição + filtro de categoria + filtro de mês (o "recorte" da busca). */
  protected readonly transacoesFiltradas = computed(() => {
    const busca = this.buscaDescricao().trim().toLowerCase();
    const categoria = this.filtroCategoria();
    const mes = this.filtroMes();
    return this.transacoes().filter((transacao) => {
      if (busca && !transacao.descricao.toLowerCase().includes(busca)) {
        return false;
      }
      if (categoria !== 'todas' && transacao.categoria !== categoria) {
        return false;
      }
      if (mes !== 'todos' && transacao.data.slice(0, 7) !== mes) {
        return false;
      }
      return true;
    });
  });

  /** Soma dos valores do recorte filtrado (não do total geral importado). */
  protected readonly totalFiltrado = computed(() =>
    this.transacoesFiltradas().reduce((soma, transacao) => soma + transacao.valor, 0),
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

  /** Transações do mês do resumo de impressão (todas, não o recorte dos filtros da tela principal). */
  protected readonly transacoesDoMesResumo = computed(() => {
    const mes = this.mesResumoEfetivo();
    if (!mes) {
      return [];
    }
    return this.transacoes().filter((transacao) => transacao.data.slice(0, 7) === mes);
  });

  protected readonly totalMesResumo = computed(() =>
    this.transacoesDoMesResumo().reduce((soma, transacao) => soma + transacao.valor, 0),
  );

  /** Agrupa transações por categoria: total, quantidade e percentual do total absoluto do grupo (maior valor absoluto primeiro). */
  private agruparPorCategoria(
    transacoes: Transacao[],
  ): Array<{ categoria: Categoria; valor: number; quantidade: number; percentual: number }> {
    const totais = new Map<Categoria, { valor: number; quantidade: number }>();
    for (const transacao of transacoes) {
      const atual = totais.get(transacao.categoria) ?? { valor: 0, quantidade: 0 };
      totais.set(transacao.categoria, { valor: atual.valor + transacao.valor, quantidade: atual.quantidade + 1 });
    }
    const somaAbsoluta = [...totais.values()].reduce((soma, item) => soma + Math.abs(item.valor), 0);
    return [...totais.entries()]
      .sort((a, b) => Math.abs(b[1].valor) - Math.abs(a[1].valor))
      .map(([categoria, { valor, quantidade }]) => ({
        categoria,
        valor,
        quantidade,
        percentual: somaAbsoluta > 0 ? (Math.abs(valor) / somaAbsoluta) * 100 : 0,
      }));
  }

  /** Total, quantidade e percentual por categoria do mês do resumo de impressão (ordenado por valor absoluto, maior primeiro). */
  protected readonly categoriasMesResumo = computed(() => this.agruparPorCategoria(this.transacoesDoMesResumo()));

  /** Total, quantidade e percentual por categoria do recorte filtrado na tela principal (busca + categoria + mês) —
   * exibido abaixo da tabela de transações; recalcula sozinho a cada correção de categoria ou desfazer, por
   * derivar de `transacoesFiltradas`, que por sua vez deriva do signal `transacoes`. */
  protected readonly resumoCategoriasRecorte = computed(() => this.agruparPorCategoria(this.transacoesFiltradas()));

  /** As 8 maiores despesas (valor negativo) do mês do resumo, da mais cara pra menos cara. */
  protected readonly maioresGastosMesResumo = computed(() =>
    [...this.transacoesDoMesResumo()]
      .filter((transacao) => transacao.valor < 0)
      .sort((a, b) => a.valor - b.valor)
      .slice(0, 8),
  );

  /** Texto alternativo do gráfico de barras, para leitores de tela (role="img" + aria-label). */
  protected readonly descricaoGraficoCategorias = computed(() => {
    const itens = this.categoriasOrdenadas();
    if (itens.length === 0) {
      return 'Gráfico de barras por categoria: nenhuma transação importada.';
    }
    const partes = itens.map(
      (item) => `${item.categoria}: ${item.valor.toFixed(2)}, ${item.percentual.toFixed(1)} por cento do total`,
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
      const conteudo = await arquivo.text();
      this.prepararImportacao(conteudo);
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
      this.erro.set(
        'Não foi possível reconhecer as colunas do CSV. O cabeçalho precisa ter data, descrição e valor (ou débito e crédito separados).',
      );
      this.previaImportacao.set(null);
      return;
    }
    const amostra = this.csvParser.parse(conteudo);
    if (amostra.length === 0) {
      this.erro.set('CSV sem linhas de dados válidas para importar.');
      this.previaImportacao.set(null);
      return;
    }
    this.erro.set(null);
    this.previaImportacao.set({
      conteudo,
      formato,
      amostra: amostra.slice(0, 5),
      totalLinhas: amostra.length,
    });
  }

  /** Confirma a prévia de conferência e efetivamente importa as transações. */
  confirmarImportacao(): void {
    const previa = this.previaImportacao();
    if (!previa) {
      return;
    }
    this.importarCsv(previa.conteudo);
    this.previaImportacao.set(null);
  }

  cancelarImportacao(): void {
    this.previaImportacao.set(null);
    this.erro.set(null);
  }

  rotuloCampo(campo: CampoCsv): string {
    return ROTULOS_CAMPO[campo];
  }

  importarCsv(conteudo: string): void {
    const linhas = this.csvParser.parse(conteudo);
    if (linhas.length === 0) {
      this.erro.set(
        'CSV vazio ou sem linhas válidas. Verifique se a primeira linha é o cabeçalho e as demais seguem o formato data,descricao,valor — por exemplo: 2026-01-05,Mercado,-45.90.',
      );
      return;
    }
    this.erro.set(null);
    const novas: Transacao[] = linhas.map((linha, indice) => ({
      id: `${Date.now()}-${indice}`,
      data: linha.data,
      descricao: linha.descricao,
      valor: linha.valor,
      categoria: this.rulesService.sugerir(linha.descricao) ?? this.categorizer.sugerir(linha.descricao),
      categoriaCorrigida: false,
    }));
    this.transacoes.set(novas);
    this.persistence.salvarTransacoes(novas);
    this.limparFiltros();
  }

  atualizarBusca(valor: string): void {
    this.buscaDescricao.set(valor);
  }

  atualizarFiltroCategoria(valor: Categoria | 'todas'): void {
    this.filtroCategoria.set(valor);
  }

  atualizarFiltroMes(valor: string): void {
    this.filtroMes.set(valor);
  }

  /** Volta busca e filtros ao estado inicial (chamado após importar um CSV novo, que substitui a lista). */
  limparFiltros(): void {
    this.buscaDescricao.set('');
    this.filtroCategoria.set('todas');
    this.filtroMes.set('todos');
  }

  /** "2026-01" -> "01/2026", para o rótulo do filtro de mês. */
  rotuloMes(mes: string): string {
    const [ano, mesNumero] = mes.split('-');
    return `${mesNumero}/${ano}`;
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
    const categoriaAnterior = transacao.categoria;
    const corrigidaAnterior = transacao.categoriaCorrigida;
    const regrasAntes = this.rulesService.regras();
    this.transacoes.update((lista) =>
      lista.map((item) => (item.id === id ? { ...item, categoria, categoriaCorrigida: true } : item)),
    );
    this.persistence.salvarTransacoes(this.transacoes());
    this.rulesService.aprender(transacao.descricao, categoria);
    this.anuncio.set(`Categoria de "${transacao.descricao}" corrigida para ${categoria}.`);
    this.undoService.empilhar({
      tipo: 'correcao',
      descricao: `Correção de categoria de "${transacao.descricao}"`,
      restaurar: () => {
        this.transacoes.update((lista) =>
          lista.map((item) =>
            item.id === id
              ? { ...item, categoria: categoriaAnterior, categoriaCorrigida: corrigidaAnterior }
              : item,
          ),
        );
        this.persistence.salvarTransacoes(this.transacoes());
        this.rulesService.restaurarRegras(regrasAntes);
      },
    });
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

  /** Desfaz a última correção de categoria ou edição de regra (pilha em memória). Chamado pelo botão e pelo atalho Ctrl/Cmd+Z. */
  desfazerUltimaAcao(): void {
    const acao = this.undoService.desfazer();
    if (!acao) {
      return;
    }
    this.anuncio.set(`${acao.descricao} desfeito.`);
  }

  /** Alterna entre tema claro e escuro; a escolha fica fixa e persiste (deixa de seguir o sistema). */
  alternarTema(): void {
    this.temaService.alternar();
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

  /** Apaga transações, regras, categorias personalizadas e tudo que está persistido localmente. */
  apagarTudo(): void {
    this.transacoes.set([]);
    this.rulesService.limpar();
    this.categoriesService.restaurarPadrao();
    this.erro.set(null);
    this.confirmandoApagarTudo.set(false);
    this.persistence.apagarTudo();
    this.limparFiltros();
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
    const categoriasAntes = this.categoriesService.categorias();
    const nomeAnterior = this.categoriesService.renomear(id, novoNome);
    if (!nomeAnterior) {
      return;
    }
    const nomeNovo = novoNome.trim();
    const transacoesAntes = this.transacoes();
    const regrasAntes = this.rulesService.regras();
    this.transacoes.update((lista) =>
      lista.map((item) => (item.categoria === nomeAnterior ? { ...item, categoria: nomeNovo } : item)),
    );
    this.persistence.salvarTransacoes(this.transacoes());
    this.rulesService.renomearCategoriaEmRegras(nomeAnterior, nomeNovo);
    this.erro.set(null);
    this.anuncio.set(`Categoria "${nomeAnterior}" renomeada para "${nomeNovo}".`);
    this.undoService.empilhar({
      tipo: 'categoria',
      descricao: `Renomear categoria "${nomeAnterior}"`,
      restaurar: () => {
        this.categoriesService.restaurarCategorias(categoriasAntes);
        this.transacoes.set(transacoesAntes);
        this.persistence.salvarTransacoes(transacoesAntes);
        this.rulesService.restaurarRegras(regrasAntes);
      },
    });
  }

  /** Arquiva uma categoria: some das opções de novas escolhas, mas transações e regras que já a usam mantêm o histórico intacto. */
  arquivarCategoria(id: string): void {
    const categoria = this.categoriesService.categorias().find((item) => item.id === id);
    const categoriasAntes = this.categoriesService.categorias();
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
      restaurar: () => this.categoriesService.restaurarCategorias(categoriasAntes),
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
    this.undoService.empilhar({
      tipo: 'regra',
      descricao: `Remoção da regra "${regraAlvo.padrao}"`,
      restaurar: () => {
        this.rulesService.restaurarRegras(regrasAntes);
        this.transacoes.set(transacoesAntes);
        this.persistence.salvarTransacoes(transacoesAntes);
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
    const padraoNormalizado = padraoAnterior.toLowerCase();
    let mudou = false;
    const lista = this.transacoes().map((transacao) => {
      if (transacao.categoria !== categoriaAnterior) {
        return transacao;
      }
      if (!transacao.descricao.toLowerCase().includes(padraoNormalizado)) {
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
    this.undoService.empilhar({
      tipo: 'regra',
      descricao: `Edição da regra "${regraAnterior?.padrao ?? id}"`,
      restaurar: () => {
        this.rulesService.restaurarRegras(regrasAntes);
        this.transacoes.set(transacoesAntes);
        this.persistence.salvarTransacoes(transacoesAntes);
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

  exportarCsv(): void {
    const conteudo = this.exportService.gerarCsv(this.transacoes());
    this.exportService.baixarCsv(conteudo, 'transacoes-categorizadas.csv');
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
