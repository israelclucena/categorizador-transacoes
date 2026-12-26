import { Injectable, Injector, afterNextRender, computed, inject, signal } from '@angular/core';
import { t } from '../idioma/idioma';
import { Importacao } from '../models/importacao';
import { Categoria, Transacao } from '../models/transaction';
import { CategoriesService } from './categories.service';
import { CategorizerService } from './categorizer.service';
import { CorrecoesService } from './correcoes.service';
import { CsvParserService, FormatoDetectado, LinhaIgnorada } from './csv-parser.service';
import { DatasLidas, OrdemDaData } from './csv-valores';
import { ORCAMENTO_DO_EXEMPLO, ehArquivoDeExemplo, exemploParaHoje } from './dados-exemplo';
import { DesfazerService } from './desfazer.service';
import { contarSituacoes, DuplicatasService, LinhaImportavel, SituacaoLinha } from './duplicatas.service';
import { ExportService } from './export.service';
import { FiltrosService } from './filtros.service';
import { ImportacoesService, ItemHistorico, comAlteracoesDe, foiAlterada, marcarTambemEm, montarHistorico } from './importacoes.service';
import { ArquivoLote, LinhaLoteNova } from './importar-lote.service';
import { juntar } from './juntar';
import { resumirIgnoradas } from './linhas-ignoradas';
import { MensagensService } from './mensagens.service';
import { trocarCategorias } from './nomes-categoria';
import { OfxParserService, VersaoOfx, pareceOfx } from './ofx-parser.service';
import { OrcamentoService } from './orcamento.service';
import { PersistenceService } from './persistence.service';
import { RulesService } from './rules.service';
import { TransacoesService } from './transacoes.service';

export interface PreviaImportacao {
  conteudo: string;
  nomeArquivo: string;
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
  /** Como as datas foram lidas; null quando não deixam dúvida (OFX e aaaa-mm-dd). */
  datas: DatasLidas | null;
}

/** Do arquivo escolhido à lista: lê, mostra a conferência, soma o que é novo e desfaz uma importação. */
@Injectable()
export class ImportarExtratoService {
  private readonly categoriesService = inject(CategoriesService);
  private readonly categorizer = inject(CategorizerService);
  private readonly correcoes = inject(CorrecoesService);
  private readonly csvParser = inject(CsvParserService);
  private readonly desfazerService = inject(DesfazerService);
  private readonly duplicatasService = inject(DuplicatasService);
  private readonly exportService = inject(ExportService);
  private readonly filtros = inject(FiltrosService);
  private readonly importacoesService = inject(ImportacoesService);
  private readonly injector = inject(Injector);
  private readonly mensagens = inject(MensagensService);
  private readonly ofxParser = inject(OfxParserService);
  private readonly orcamentoService = inject(OrcamentoService);
  private readonly persistence = inject(PersistenceService);
  private readonly rulesService = inject(RulesService);
  private readonly transacoes = inject(TransacoesService);

  readonly previaImportacao = signal<PreviaImportacao | null>(null);
  readonly carregando = signal(false);
  /** Escolha na prévia de importação quando há transações repetidas: pular (padrão) ou importar todas mesmo assim. */
  readonly modoImportacaoRepetidas = signal<'pular' | 'todas'>('pular');
  /** Escolha na prévia para as parecidas. Começa ligada só quando o arquivo parece ser o mesmo extrato
   * baixado de novo (ver `DuplicatasService.pareceMesmoExtrato`). */
  readonly pularParecidas = signal(false);
  readonly historico = computed(() => montarHistorico(this.importacoesService.importacoes(), this.transacoes.lista()));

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
        this.prepararImportacaoOfx(conteudo, arquivo.name);
      } else {
        this.prepararImportacao(conteudo, arquivo.name);
      }
    } catch {
      this.mensagens.erro.set(() => t().importacao.arquivoIlegivel);
    } finally {
      input.value = '';
      this.carregando.set(false);
    }
  }

  /** Importa direto o extrato de exemplo do idioma da tela, com as datas trazidas para hoje, e define um
   * orçamento se ainda não houver um: o primeiro clique já mostra o app inteiro funcionando. */
  async carregarExemplo(): Promise<void> {
    this.carregando.set(true);
    this.mensagens.erro.set(null);
    const nomeArquivo = t().vazio.arquivoExemplo;
    try {
      this.importarCsv(await this.lerExemplo(nomeArquivo), true, false, nomeArquivo);
      if (this.orcamentoService.orcamento() === null) {
        this.orcamentoService.definir(ORCAMENTO_DO_EXEMPLO);
      }
    } catch {
      this.mensagens.erro.set(() => t().importacao.exemploNaoCarregou);
    } finally {
      this.carregando.set(false);
    }
  }

  /** O link leva ao arquivo do site, com as datas de quando ele foi escrito; daqui sai o mesmo extrato com as
   * datas de hoje. */
  async baixarExemplo(evento: Event): Promise<void> {
    evento.preventDefault();
    const nomeArquivo = t().vazio.arquivoExemplo;
    try {
      this.exportService.baixarCsv(await this.lerExemplo(nomeArquivo), nomeArquivo);
    } catch {
      this.mensagens.erro.set(() => t().comum.naoFoiPossivelLer);
    }
  }

  private async lerExemplo(nomeArquivo: string): Promise<string> {
    const resposta = await fetch(nomeArquivo);
    if (!resposta.ok) {
      throw new Error(`fetch falhou com status ${resposta.status}`);
    }
    return exemploParaHoje(await resposta.text());
  }

  /** Detecta o formato do CSV e monta a prévia de conferência, sem importar ainda. `ordem`: a escolhida na
   * prévia para as datas; a prévia fica aberta mesmo se nenhuma data existir assim, para dar para voltar. */
  prepararImportacao(conteudo: string, nomeArquivo = '', ordem?: OrdemDaData): void {
    const formato = this.csvParser.detectarFormato(conteudo);
    if (!formato) {
      this.mensagens.erro.set(() => {
        const faltando = this.csvParser.diagnosticarColunasFaltando(conteudo);
        return `${t().importacao.colunasNaoReconhecidas(faltando)} ${t().importacao.cabecalhoPrecisa}`;
      });
      this.previaImportacao.set(null);
      return;
    }
    const { linhas: amostra, ignoradas, datas } = this.csvParser.ler(conteudo, ordem);
    if (amostra.length === 0 && !ordem) {
      this.mensagens.erro.set(() => `${t().importacao.csvSemLinhas} ${resumirIgnoradas(ignoradas)}`.trim());
      this.previaImportacao.set(null);
      return;
    }
    this.mensagens.erro.set(null);
    this.abrirPrevia({ conteudo, nomeArquivo, formato, versaoOfx: null, ignoradas, datas }, amostra);
  }

  /** A pessoa trocou, na prévia, a ordem de dia e mês. */
  trocarOrdemDasDatas(ordem: OrdemDaData): void {
    const previa = this.previaImportacao();
    if (previa?.formato) {
      this.prepararImportacao(previa.conteudo, previa.nomeArquivo, ordem);
    }
  }

  /** Mesmo papel de `prepararImportacao`, mas para um arquivo OFX (1.x SGML ou 2.x XML) em vez de
   * CSV: detecta a versão, extrai as transações e monta a mesma prévia de conferência. */
  prepararImportacaoOfx(conteudo: string, nomeArquivo = ''): void {
    const { linhas, ignoradas } = this.ofxParser.ler(conteudo);
    if (linhas.length === 0) {
      this.mensagens.erro.set(() => `${t().importacao.ofxSemTransacoes} ${resumirIgnoradas(ignoradas)}`.trim());
      this.previaImportacao.set(null);
      return;
    }
    this.mensagens.erro.set(null);
    this.abrirPrevia({ conteudo, nomeArquivo, formato: null, versaoOfx: this.ofxParser.detectarVersao(conteudo), ignoradas, datas: null }, linhas);
  }

  private abrirPrevia(
    arquivo: Pick<PreviaImportacao, 'conteudo' | 'nomeArquivo' | 'formato' | 'versaoOfx' | 'ignoradas' | 'datas'>,
    linhas: LinhaImportavel[],
  ): void {
    const existentes = this.transacoes.lista();
    const situacoes = this.duplicatasService.classificar(existentes, linhas);
    this.modoImportacaoRepetidas.set('pular');
    this.pularParecidas.set(this.duplicatasService.pareceMesmoExtrato(existentes, linhas, situacoes));
    this.previaImportacao.set({ ...arquivo, amostra: linhas.slice(0, 5), totalLinhas: linhas.length, ...contarSituacoes(situacoes) });
    this.mensagens.anuncio.set(() => resumirIgnoradas(arquivo.ignoradas));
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
      this.importarCsv(previa.conteudo, pularRepetidas, this.pularParecidas(), previa.nomeArquivo, previa.datas?.ordem);
    } else {
      this.importarOfx(previa.conteudo, pularRepetidas, this.pularParecidas(), previa.nomeArquivo);
    }
    this.previaImportacao.set(null);
  }

  cancelarImportacao(): void {
    this.mensagens.anuncio.set(null);
    this.previaImportacao.set(null);
    this.mensagens.erro.set(null);
  }

  atualizarModoImportacaoRepetidas(modo: 'pular' | 'todas'): void {
    this.modoImportacaoRepetidas.set(modo);
  }

  /** Importa as transações do CSV, somando-as às já existentes (um extrato de novembro seguido
   * de um extrato 15/11-15/12 não apaga o primeiro). `pularRepetidas` (padrão true) descarta as
   * linhas que já estão na lista (mesma data, valor e descrição normalizada) antes de somar --
   * uma reimportação do mesmo período não dobra o resumo mensal. */
  importarCsv(conteudo: string, pularRepetidas = true, pularParecidas = false, nomeArquivo = '', ordem?: OrdemDaData): void {
    const linhas = this.csvParser.parse(conteudo, ordem);
    if (linhas.length === 0) {
      this.mensagens.erro.set(() => t().importacao.csvVazio);
      return;
    }
    this.mensagens.erro.set(null);
    this.adicionarImportadas(
      [{ nome: nomeArquivo, linhas }],
      (situacao) => (situacao === 'repetida' && pularRepetidas) || (situacao === 'parecida' && pularParecidas),
    );
  }

  /** Mesmo papel de `importarCsv` (acumula sem substituir, mesma escolha de pular/importar
   * repetidas), mas pra um arquivo OFX. Guarda o identificador (FITID) em cada transação nova --
   * é ele que detecta a repetição numa reimportação mesmo que a descrição mude levemente. */
  importarOfx(conteudo: string, pularRepetidas = true, pularParecidas = false, nomeArquivo = ''): void {
    const linhas = this.ofxParser.parse(conteudo);
    if (linhas.length === 0) {
      this.mensagens.erro.set(() => t().importacao.ofxVazio);
      return;
    }
    this.mensagens.erro.set(null);
    this.adicionarImportadas(
      [{ nome: nomeArquivo, linhas }],
      (situacao) => (situacao === 'repetida' && pularRepetidas) || (situacao === 'parecida' && pularParecidas),
    );
  }

  /** Confirma a importação em lote (vários arquivos CSV/OFX de uma vez -- ver
   * `ImportarLoteComponent`, que já leu e classificou cada arquivo). A lista pode ter mudado enquanto o lote
   * esperava, então cada arquivo é comparado de novo por inteiro: o que entrou por outra aba não dobra, e o
   * que saiu volta a contar como novo. Soma tudo numa ÚNICA atualização (uma gravação, não uma por arquivo),
   * com a mesma categorização automática do `importarCsv`/`importarOfx`. */
  confirmarLoteImportacao(linhas: LinhaLoteNova[]): void {
    if (linhas.length === 0) {
      return;
    }
    const semArquivo: ArquivoLote = { nome: '', linhas: linhas.filter(({ arquivo }) => !arquivo) };
    const arquivos = [...new Set(linhas.map(({ arquivo }) => arquivo ?? semArquivo))];
    const entraram = this.adicionarImportadas(
      arquivos,
      (situacao, linha: LinhaLoteNova) => situacao === 'repetida' || (situacao === 'parecida' && linha.situacao === 'repetida'),
    );
    const puladas = linhas.filter((linha) => linha.situacao !== 'repetida' && !entraram.has(linha)).length;
    if (puladas > 0) {
      this.mensagens.anuncio.set(() => t().importacao.lotePuladas(puladas));
    }
  }

  /** Soma à lista, já categorizado, o que cada arquivo traz de novo, e registra todos no histórico. A
   * transação que um arquivo trazia repetida guarda que também estava nele. Devolve as linhas que entraram. */
  private adicionarImportadas<T extends LinhaImportavel>(
    arquivos: { nome: string; linhas: T[] }[],
    pular: (situacao: SituacaoLinha, linha: T) => boolean,
  ): Set<T> {
    this.persistence.sincronizarTudo();
    const agora = new Date();
    const criarId = (indice: number) => `${agora.getTime()}-${indice}-${Math.random().toString(36).slice(2, 8)}`;
    const importacoes: Importacao[] = [];
    const entraram = new Set<T>();
    let lista = this.transacoes.lista();
    for (const { nome, linhas } of arquivos) {
      const importacao = criarId(importacoes.length);
      const pares = this.duplicatasService.parear(lista, linhas);
      const pulou = linhas.map((linha, indice) => pular(pares[indice].situacao, linha));
      const novas = linhas.filter((_, indice) => !pulou[indice]);
      const jaEstavam = new Set(pares.filter((_, indice) => pulou[indice]).flatMap(({ existentes }) => existentes));
      importacoes.push({ id: importacao, momento: agora.toISOString(), arquivo: nome, puladas: linhas.length - novas.length });
      lista = [
        ...lista.map((transacao) => (jaEstavam.has(transacao) ? marcarTambemEm(transacao, [importacao]) : transacao)),
        ...novas.map((linha, indice) => ({
          id: criarId(entraram.size + indice),
          data: linha.data,
          descricao: linha.descricao,
          valor: linha.valor,
          identificador: linha.identificador || undefined,
          identificadorOriginal: linha.identificadorOriginal,
          categoria: this.rulesService.sugerir(linha.descricao) ?? this.categorizer.sugerir(linha.descricao),
          categoriaCorrigida: false,
          importacao,
        })),
      ];
      novas.forEach((linha) => entraram.add(linha));
    }
    this.importacoesService.registrar(importacoes);
    this.transacoes.gravar(lista);
    this.filtros.limpar();
    return entraram;
  }

  /** Tira da lista só as transações que vieram desta importação. `pedida` é o que a tela mostrava no clique:
   * se outra aba alterou outras transações desde então, não desfaz, avisa, e a pergunta passa a mostrar o que
   * há agora. Ctrl+Z traz tudo de volta, com as correções. `bloqueado`: há um arquivo aberto,
   * já comparado com a lista. */
  desfazer(pedida: ItemHistorico, bloqueado: boolean): void {
    this.persistence.sincronizarTudo();
    const antes = this.transacoes.lista();
    const atual = this.historico().itens.find(({ id }) => id === pedida.id);
    if (bloqueado || !atual) {
      return;
    }
    if (atual.idsAlteradas.some((id) => !pedida.idsAlteradas.includes(id)) || (atual.puladasDepois && !pedida.puladasDepois)) {
      this.mensagens.anuncio.set(() => t().historico.mudou);
      return;
    }
    const removidas = antes.filter((transacao) => transacao.importacao === pedida.id);
    const depois = antes.filter((transacao) => transacao.importacao !== pedida.id);
    this.transacoes.gravar(depois);
    const devolverRegistro = this.importacoesService.remover(pedida.id);
    this.correcoes.ofertaRegra.set(null);
    this.filtros.soltarSemDados();
    this.persistence.salvarFiltroMes(this.filtros.filtroMes());

    const nome = () => pedida.arquivo || t().historico.semNome;
    this.mensagens.anuncio.set(() => t().historico.desfeita(nome(), removidas.length));
    const nomeAtual = this.categoriesService.prepararTradutor();
    // O orçamento que veio com o exemplo sai com ele, a não ser que a pessoa o tenha mudado.
    const comOrcamento = ehArquivoDeExemplo(pedida.arquivo) && this.orcamentoService.orcamento() === ORCAMENTO_DO_EXEMPLO;
    if (comOrcamento) {
      this.orcamentoService.remover();
    }
    this.desfazerService.empilhar(
      'importacao',
      () => t().desfazer.desfazerImportacao(nome()),
      () => {
        this.devolver(antes, depois, removidas, nomeAtual, devolverRegistro);
        if (comOrcamento && this.orcamentoService.orcamento() === null) {
          this.orcamentoService.definir(ORCAMENTO_DO_EXEMPLO);
        }
      },
    );
    afterNextRender(
      {
        read: () =>
          ['app-historico-importacoes summary', '[data-testid="input-csv"]']
            .map((seletor) => document.querySelector<HTMLElement>(seletor))
            .find((elemento) => elemento)
            ?.focus(),
      },
      { injector: this.injector },
    );
  }

  /** Devolve as transações de uma importação desfeita ao lugar onde estavam. A que outro arquivo trouxe de
   * novo nesse meio-tempo não volta em dobro: continua sendo dele, com o que a pessoa tinha alterado nela. */
  private devolver(
    antes: Transacao[],
    depois: Transacao[],
    removidas: Transacao[],
    nomeAtual: (nome: Categoria) => Categoria,
    devolverRegistro: (puladas: number) => void,
  ): void {
    const conhecidas = new Set(antes.map(({ id }) => id));
    const entraramDepois = this.transacoes.lista().filter(({ id }) => !conhecidas.has(id));
    const pares = this.duplicatasService.parear(entraramDepois, removidas);
    const situacoes = pares.map(({ situacao }) => situacao);
    // Uma compra sozinha, igual a uma de um arquivo com mais coisas, pode ser de outro banco.
    const umaSoEmComum = removidas.length === 1 && entraramDepois.length > 1;
    const mesmoExtrato = !umaSoEmComum && this.duplicatasService.pareceMesmoExtrato(entraramDepois, removidas, situacoes);
    const parDe = new Map(
      removidas.flatMap(({ id }, indice) =>
        mesmoExtrato || situacoes[indice] === 'repetida' ? [[id, pares[indice].existentes] as const] : [],
      ),
    );
    const voltaOArquivo = removidas.length === 0 || parDe.size < removidas.length;
    if (voltaOArquivo) {
      devolverRegistro(parDe.size);
    }

    const hoje = (lista: Transacao[]) => trocarCategorias('transacoes', lista, nomeAtual);
    const substituidas = new Set<string>();
    const tambemEm = new Map<string, string[]>();
    const devolvidas = hoje(antes).flatMap((velha) => {
      const novas = parDe.get(velha.id);
      if (!novas) {
        return [velha];
      }
      const arquivos = [...(velha.tambemEm ?? []), ...(voltaOArquivo && velha.importacao ? [velha.importacao] : [])];
      if (novas.length === 1 && foiAlterada(velha)) {
        substituidas.add(novas[0].id);
        return [marcarTambemEm(comAlteracoesDe(velha, novas[0]), arquivos)];
      }
      novas.forEach(({ id }) => tambemEm.set(id, arquivos));
      return [];
    });
    this.transacoes.alterar((atual) =>
      juntar(
        hoje(depois),
        devolvidas,
        atual.filter(({ id }) => !substituidas.has(id)).map((item) => marcarTambemEm(item, tambemEm.get(item.id) ?? [])),
      ),
    );
  }
}
