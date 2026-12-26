import { Component, computed, inject, input, linkedSignal, output, signal } from '@angular/core';
import { formatarDataLonga } from '../formato/formato';
import { idioma, mensagem, t } from '../idioma/idioma';
import { TEXTOS_DATAS } from '../idioma/textos-datas';
import { ButtonComponent } from 'ng-m3';
import { AvisoParecidasComponent } from '../aviso-parecidas/aviso-parecidas';
import { Transacao } from '../models/transaction';
import { LinhasIgnoradasComponent } from '../linhas-ignoradas/linhas-ignoradas';
import { CsvParserService, LinhaIgnorada } from '../services/csv-parser.service';
import { DatasLidas } from '../services/csv-valores';
import { ArquivoLote, ImportarLoteService, ItemLoteProcessado, LIMITE_ARQUIVOS_LOTE, LinhaLoteNova } from '../services/importar-lote.service';

export interface ItemFilaLote {
  nomeArquivo: string;
  status: 'processando' | 'concluido' | 'erro';
  novas: number;
  repetidas: number;
  parecidas: number;
  erro: string | null;
  ignoradas: LinhaIgnorada[];
  datas: DatasLidas | null;
}

/**
 * Importa vários arquivos (CSV e OFX misturados, até `LIMITE_ARQUIVOS_LOTE`) de uma vez: escolher
 * pelo seletor ou arrastar e soltar. Cada arquivo é lido e classificado na hora (fila com o
 * andamento), um arquivo com erro não impede os outros, e só há UMA confirmação no fim com o
 * total -- nada é somado à lista até essa confirmação, então cancelar a qualquer momento (mesmo
 * no meio do processamento) não deixa a importação pela metade. Dumb component -- não persiste
 * nada: recebe as transações atuais por input (só pra detectar repetidas) e emite em `confirmar` o que
 * leu, com a situação de cada linha; quem categoriza, soma à lista e persiste é o `App`, mesmo padrão
 * de `app-backup-dados`.
 */
@Component({
  selector: 'app-importar-lote',
  imports: [AvisoParecidasComponent, ButtonComponent, LinhasIgnoradasComponent],
  templateUrl: './importar-lote.html',
  styleUrl: './importar-lote.css',
})
export class ImportarLoteComponent {
  protected readonly t = t;
  private readonly csvParser = inject(CsvParserService);
  private readonly importarLoteService = inject(ImportarLoteService);

  readonly transacoesExistentes = input.required<Transacao[]>();
  readonly confirmar = output<LinhaLoteNova[]>();

  protected readonly limite = LIMITE_ARQUIVOS_LOTE;
  protected readonly fila = signal<ItemFilaLote[]>([]);
  protected readonly processando = signal(false);
  protected readonly arquivosIgnorados = signal(0);
  protected readonly arrastando = signal(false);
  protected readonly anuncio = mensagem('');

  /** Aberto enquanto a pessoa ainda não importou nada; depois dá lugar ao resumo e à tabela, e só
   * quem precisa abre. Nunca se fecha com algo pendente dentro. */
  protected readonly aberto = linkedSignal<boolean, boolean>({
    source: () => this.transacoesExistentes().length === 0 || this.fila().length > 0,
    computation: (precisaAbrir) => precisaAbrir,
  });

  /** Arquivos já comparados com a lista, esperando a confirmação. */
  readonly pendente = computed(() => this.fila().length > 0);
  protected readonly finalizado = computed(() => this.fila().length > 0 && !this.processando());
  /** Começa ligada só quando todo arquivo com parecidas é, ao que tudo indica, um extrato já importado e
   * baixado de novo -- o mesmo começo da prévia de um arquivo só. */
  protected readonly pularParecidas = signal(false);
  protected readonly totalNovas = computed(() => this.fila().reduce((soma, item) => soma + this.queEntram(item), 0));
  protected readonly totalRepetidas = computed(() => this.fila().reduce((soma, item) => soma + item.repetidas, 0));
  protected readonly totalParecidas = computed(() => this.fila().reduce((soma, item) => soma + item.parecidas, 0));
  protected readonly totalIgnoradas = computed(() => this.fila().reduce((soma, item) => soma + item.ignoradas.length, 0));
  protected readonly totalErros = computed(() => this.fila().filter((item) => item.status === 'erro').length);

  /** O que os arquivos já lidos trazem de novo. */
  private acumulado: LinhaLoteNova[] = [];
  private arquivos: ArquivoLote[] = [];
  private cancelado = false;

  async onArquivosSelecionados(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const arquivos = Array.from(input.files ?? []);
    input.value = '';
    if (arquivos.length === 0) {
      return;
    }
    await this.processarArquivos(arquivos);
  }

  onDragOver(event: DragEvent): void {
    event.preventDefault();
    this.arrastando.set(true);
  }

  onDragLeave(): void {
    this.arrastando.set(false);
  }

  async onDrop(event: DragEvent): Promise<void> {
    event.preventDefault();
    this.arrastando.set(false);
    const arquivos = Array.from(event.dataTransfer?.files ?? []);
    if (arquivos.length === 0) {
      return;
    }
    await this.processarArquivos(arquivos);
  }

  /** Confirma o lote processado: emite numa ÚNICA vez as linhas de todos os arquivos que concluíram e volta ao
   * estado inicial. As repetidas vão junto, marcadas (também as parecidas que a pessoa mandou pular): o
   * histórico registra até o arquivo que não trouxe nada de novo. */
  confirmarLote(): void {
    const lidas = this.arquivos.flatMap(({ linhas }) => linhas);
    if (this.pularParecidas()) {
      lidas.filter(({ situacao }) => situacao === 'parecida').forEach((linha) => (linha.situacao = 'repetida'));
    }
    this.confirmar.emit(lidas);
    this.resetar();
  }

  /** Cancela a qualquer momento -- durante o processamento (interrompe os arquivos restantes) ou
   * depois, na tela de resumo. Em ambos os casos nada foi emitido ainda, então nada entra na
   * lista: cancelar nunca deixa uma importação pela metade. */
  cancelarLote(): void {
    this.cancelado = true;
    this.resetar();
  }

  private async processarArquivos(lista: File[]): Promise<void> {
    this.cancelado = false;
    this.acumulado = [];
    this.arquivos = [];
    this.pularParecidas.set(false);
    let arquivos = lista;
    if (arquivos.length > this.limite) {
      this.arquivosIgnorados.set(arquivos.length - this.limite);
      arquivos = arquivos.slice(0, this.limite);
    } else {
      this.arquivosIgnorados.set(0);
    }

    this.fila.set(
      arquivos.map((arquivo) => ({ nomeArquivo: arquivo.name, status: 'processando', novas: 0, repetidas: 0, parecidas: 0, erro: null, ignoradas: [], datas: null })),
    );
    this.processando.set(true);
    let soMesmoExtrato = true;
    const existentes = this.transacoesExistentes();

    for (let indice = 0; indice < arquivos.length; indice++) {
      if (this.cancelado) {
        return;
      }
      const arquivo = arquivos[indice];
      let resultado: ItemLoteProcessado;
      try {
        const buffer = await arquivo.arrayBuffer();
        const conteudo = this.csvParser.decodificarConteudo(buffer);
        resultado = this.importarLoteService.processarArquivo(arquivo.name, conteudo, existentes, this.acumulado);
      } catch {
        resultado = this.importarLoteService.itemComErro(arquivo.name, () => t().lote.arquivoIlegivel);
      }
      if (this.cancelado) {
        return;
      }
      this.acumulado.push(...resultado.linhasNovas);
      this.arquivos.push(...(resultado.arquivo ? [resultado.arquivo] : []));
      soMesmoExtrato &&= resultado.parecidas === 0 || resultado.mesmoExtrato;
      this.fila.update((atual) =>
        atual.map((item, i) =>
          i === indice
            ? resultado
            : item,
        ),
      );
      this.anuncio.set(() =>
        t().lote.anuncioArquivo(
          indice + 1,
          arquivos.length,
          arquivo.name,
          resultado.status === 'erro'
            ? t().lote.anuncioErro(resultado.erro ?? '')
            : `${t().lote.item(resultado.novas - resultado.parecidas, resultado.repetidas)}${this.trechoParecidas(resultado.parecidas)}${this.trechoIgnoradas(resultado.ignoradas.length)}`,
        ),
      );
    }

    this.pularParecidas.set(this.totalParecidas() > 0 && soMesmoExtrato);
    this.processando.set(false);
    const [novas, repetidas, erros] = [this.totalNovas(), this.totalRepetidas(), this.totalErros()];
    const [parecidas, ignoradas, destino] = [this.totalParecidas(), this.totalIgnoradas(), this.destinoDasParecidas()];
    this.anuncio.set(() =>
      t().lote.concluido(novas, repetidas, erros, this.trechoParecidas(parecidas, destino) + this.trechoIgnoradas(ignoradas)),
    );
  }

  /** Quantas linhas do arquivo vão para a lista, conforme a escolha sobre as parecidas. */
  protected queEntram(item: ItemFilaLote): number {
    return this.pularParecidas() ? item.novas - item.parecidas : item.novas;
  }

  /** O que acontece com as parecidas só se sabe no fim, quando a pessoa pode escolher. */
  private destinoDasParecidas(): 'puladas' | 'mantidas' | null {
    return !this.finalizado() ? null : this.pularParecidas() ? 'puladas' : 'mantidas';
  }

  protected trechoParecidas(quantidade: number, destino = this.destinoDasParecidas()): string {
    return quantidade === 0 ? '' : t().lote.parecidas(quantidade, destino);
  }

  protected trechoIgnoradas(quantidade: number): string {
    return quantidade > 0 ? t().lote.ignoradas(quantidade) : '';
  }

  /** Só avisa quando a ordem de dia e mês foi suposta ou é a menos comum. */
  protected avisoDasDatas({ datas }: ItemFilaLote): string | null {
    if (!datas?.de || !datas.ate || (datas.certeza === 'provada' && datas.ordem === 'dia-mes')) {
      return null;
    }
    const textos = TEXTOS_DATAS[idioma()];
    return textos.noLote(textos.ordens[datas.ordem], formatarDataLonga(datas.de), formatarDataLonga(datas.ate));
  }

  private resetar(): void {
    this.fila.set([]);
    this.processando.set(false);
    this.acumulado = [];
    this.arquivos = [];
    this.arquivosIgnorados.set(0);
    this.anuncio.set(null);
  }
}
