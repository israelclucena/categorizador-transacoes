import { Component, computed, inject, input, linkedSignal, output, signal } from '@angular/core';
import { ButtonComponent } from 'ng-m3';
import { AvisoParecidasComponent } from '../aviso-parecidas/aviso-parecidas';
import { Transacao } from '../models/transaction';
import { LinhasIgnoradasComponent } from '../linhas-ignoradas/linhas-ignoradas';
import { CsvParserService, LinhaIgnorada } from '../services/csv-parser.service';
import { ImportarLoteService, ItemLoteProcessado, LIMITE_ARQUIVOS_LOTE, LinhaLoteNova } from '../services/importar-lote.service';

export interface ItemFilaLote {
  nomeArquivo: string;
  status: 'processando' | 'concluido' | 'erro';
  novas: number;
  repetidas: number;
  parecidas: number;
  erro: string | null;
  ignoradas: LinhaIgnorada[];
}

/**
 * Importa vários arquivos (CSV e OFX misturados, até `LIMITE_ARQUIVOS_LOTE`) de uma vez: escolher
 * pelo seletor ou arrastar e soltar. Cada arquivo é lido e classificado na hora (fila com o
 * andamento), um arquivo com erro não impede os outros, e só há UMA confirmação no fim com o
 * total -- nada é somado à lista até essa confirmação, então cancelar a qualquer momento (mesmo
 * no meio do processamento) não deixa a importação pela metade. Dumb component -- não persiste
 * nada: recebe as transações atuais por input (só pra detectar repetidas) e emite as linhas novas
 * já deduplicadas em `confirmar`; quem categoriza, soma à lista e persiste é o `App`, mesmo padrão
 * de `app-backup-dados`.
 */
@Component({
  selector: 'app-importar-lote',
  imports: [AvisoParecidasComponent, ButtonComponent, LinhasIgnoradasComponent],
  templateUrl: './importar-lote.html',
  styleUrl: './importar-lote.css',
})
export class ImportarLoteComponent {
  private readonly csvParser = inject(CsvParserService);
  private readonly importarLoteService = inject(ImportarLoteService);

  readonly transacoesExistentes = input.required<Transacao[]>();
  readonly confirmar = output<LinhaLoteNova[]>();

  protected readonly limite = LIMITE_ARQUIVOS_LOTE;
  protected readonly fila = signal<ItemFilaLote[]>([]);
  protected readonly processando = signal(false);
  protected readonly arquivosIgnorados = signal(0);
  protected readonly arrastando = signal(false);
  protected readonly anuncio = signal('');

  /** Aberto enquanto a pessoa ainda não importou nada; depois dá lugar ao resumo e à tabela, e só
   * quem precisa abre. Nunca se fecha com algo pendente dentro. */
  protected readonly aberto = linkedSignal<boolean, boolean>({
    source: () => this.transacoesExistentes().length === 0 || this.fila().length > 0,
    computation: (precisaAbrir) => precisaAbrir,
  });

  protected readonly finalizado = computed(() => this.fila().length > 0 && !this.processando());
  /** Começa ligada só quando todo arquivo com parecidas é, ao que tudo indica, um extrato já importado e
   * baixado de novo -- o mesmo começo da prévia de um arquivo só. */
  protected readonly pularParecidas = signal(false);
  protected readonly totalNovas = computed(() => this.fila().reduce((soma, item) => soma + this.queEntram(item), 0));
  protected readonly totalRepetidas = computed(() => this.fila().reduce((soma, item) => soma + item.repetidas, 0));
  protected readonly totalParecidas = computed(() => this.fila().reduce((soma, item) => soma + item.parecidas, 0));
  protected readonly totalIgnoradas = computed(() => this.fila().reduce((soma, item) => soma + item.ignoradas.length, 0));
  protected readonly totalErros = computed(() => this.fila().filter((item) => item.status === 'erro').length);

  private acumulado: LinhaLoteNova[] = [];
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

  /** Confirma o lote processado: emite as linhas novas acumuladas (de todos os arquivos que
   * concluíram, já sem as repetidas) numa ÚNICA vez e volta ao estado inicial. */
  confirmarLote(): void {
    this.confirmar.emit(this.acumulado.filter((linha) => !(linha.parecida && this.pularParecidas())));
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
    this.pularParecidas.set(false);
    let arquivos = lista;
    if (arquivos.length > this.limite) {
      this.arquivosIgnorados.set(arquivos.length - this.limite);
      arquivos = arquivos.slice(0, this.limite);
    } else {
      this.arquivosIgnorados.set(0);
    }

    this.fila.set(
      arquivos.map((arquivo) => ({ nomeArquivo: arquivo.name, status: 'processando', novas: 0, repetidas: 0, parecidas: 0, erro: null, ignoradas: [] })),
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
        resultado = { nomeArquivo: arquivo.name, status: 'erro', novas: 0, repetidas: 0, parecidas: 0, mesmoExtrato: false, erro: 'Não foi possível ler o arquivo.', linhasNovas: [], ignoradas: [] };
      }
      if (this.cancelado) {
        return;
      }
      this.acumulado.push(...resultado.linhasNovas);
      soMesmoExtrato &&= resultado.parecidas === 0 || resultado.mesmoExtrato;
      this.fila.update((atual) =>
        atual.map((item, i) =>
          i === indice
            ? { ...item, status: resultado.status, novas: resultado.novas, repetidas: resultado.repetidas, parecidas: resultado.parecidas, erro: resultado.erro, ignoradas: resultado.ignoradas }
            : item,
        ),
      );
      this.anuncio.set(
        `Arquivo ${indice + 1} de ${arquivos.length}, ${arquivo.name}: ${
          resultado.status === 'erro' ? `erro, ${resultado.erro}` : `${resultado.novas - resultado.parecidas} nova(s), ${resultado.repetidas} duplicada(s) ignorada(s)${this.trechoParecidas(resultado.parecidas)}${this.trechoIgnoradas(resultado.ignoradas.length)}`
        }.`,
      );
    }

    this.pularParecidas.set(this.totalParecidas() > 0 && soMesmoExtrato);
    this.processando.set(false);
    this.anuncio.set(
      `Lote concluído: ${this.totalNovas()} nova(s), ${this.totalRepetidas()} duplicada(s) ignorada(s), ${this.totalErros()} arquivo(s) com erro${this.trechoParecidas(this.totalParecidas())}${this.trechoIgnoradas(this.totalIgnoradas())}.`,
    );
  }

  /** Quantas linhas do arquivo vão para a lista, conforme a escolha sobre as parecidas. */
  protected queEntram(item: ItemFilaLote): number {
    return this.pularParecidas() ? item.novas - item.parecidas : item.novas;
  }

  /** O que acontece com as parecidas só se sabe no fim, quando a pessoa pode escolher. */
  protected trechoParecidas(quantidade: number): string {
    if (quantidade === 0) {
      return '';
    }
    const destino = !this.finalizado() ? '' : this.pularParecidas() ? ', pulada(s)' : ', mantida(s): confira';
    return `, ${quantidade} parecida(s) com transações já importadas${destino}`;
  }

  protected trechoIgnoradas(quantidade: number): string {
    return quantidade > 0 ? `, ${quantidade} linha(s) ignorada(s)` : '';
  }

  private resetar(): void {
    this.fila.set([]);
    this.processando.set(false);
    this.acumulado = [];
    this.arquivosIgnorados.set(0);
    this.anuncio.set('');
  }
}
