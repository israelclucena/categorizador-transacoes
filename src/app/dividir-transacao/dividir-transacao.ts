import { Component, CUSTOM_ELEMENTS_SCHEMA, ElementRef, afterNextRender, computed, inject, input, output, signal } from '@angular/core';
import { idioma, mensagem, t } from '../idioma/idioma';
import { TEXTOS_DIVISAO } from '../idioma/textos-divisao';
import { ButtonComponent, SelectComponent } from 'ng-m3';
import { ParteTransacao, Transacao } from '../models/transaction';
import { emCentavos } from '../services/centavos';
import { DivisaoService, MAX_PARTES, MIN_PARTES } from '../services/divisao.service';
import { NomeCategoriaPipe } from '../nome-categoria/nome-categoria';
import { ReaisPipe, aoTrocarIdioma, lerDecimal } from '../formato/formato';

interface LinhaDivisao {
  categoria: string;
  valorTexto: string;
}

/**
 * Painel "Dividir transação" (mercado com comida e farmácia na mesma compra): repartir o
 * valor de uma transação em 2 a 5 partes, cada uma com sua categoria. Todas as partes menos a
 * última são editáveis (valor + categoria); a última é sempre "o resto" -- calculado automático
 * pra soma fechar exatamente com o total, sem o usuário precisar acertar os centavos na mão.
 * Dumb component: recebe a transação e as categorias disponíveis por input, só emite as partes já
 * validadas em `confirmar` (quem aplica e persiste é o `App`, mesmo padrão de `app-backup-dados`).
 */
@Component({
  selector: 'app-dividir-transacao',
  imports: [NomeCategoriaPipe, ReaisPipe, ButtonComponent, SelectComponent],
  templateUrl: './dividir-transacao.html',
  styleUrl: './dividir-transacao.css',
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
})
export class DividirTransacaoComponent {
  protected readonly t = t;
  protected readonly textos = computed(() => TEXTOS_DIVISAO[idioma()]);
  private readonly divisaoService = inject(DivisaoService);
  private readonly elementRef: ElementRef<HTMLElement> = inject(ElementRef);

  readonly transacao = input.required<Transacao>();
  readonly categorias = input.required<string[]>();

  readonly confirmar = output<ParteTransacao[]>();
  readonly cancelar = output<void>();

  protected readonly MIN_PARTES = MIN_PARTES;
  protected readonly MAX_PARTES = MAX_PARTES;

  /** Partes editáveis (todas menos a última, que é sempre o resto calculado). Começa com 1 --
   * junto com o resto, fecha o mínimo de 2 partes. */
  protected readonly editaveis = signal<LinhaDivisao[]>([{ categoria: '', valorTexto: '' }]);
  protected readonly categoriaResto = signal('');
  protected readonly erro = mensagem(null);

  protected readonly quantidadePartes = computed(() => this.editaveis().length + 1);
  protected readonly podeAdicionar = computed(() => this.quantidadePartes() < MAX_PARTES);
  protected readonly podeRemover = computed(() => this.quantidadePartes() > MIN_PARTES);

  private readonly somaEditaveisCentavos = computed(() =>
    this.editaveis().reduce((soma, linha) => soma + emCentavos(this.lerParte(linha) ?? 0), 0),
  );

  /** Última parte: o que sobra do valor total depois de somar as partes editáveis -- em centavos
   * pra não herdar erro de ponto flutuante das outras partes. */
  protected readonly resto = computed(() => {
    return (emCentavos(this.transacao().valor) - this.somaEditaveisCentavos()) / 100;
  });

  constructor() {
    aoTrocarIdioma((reescrever) =>
      this.editaveis.update((linhas) => linhas.map((linha) => ({ ...linha, valorTexto: reescrever(linha.valorTexto) }))),
    );
    afterNextRender(() => {
      this.elementRef.nativeElement.querySelector<HTMLElement>('input')?.focus();
    });
  }

  /** Numa despesa, todas as partes são negativas: "100" quer dizer -100, sem precisar do sinal de menos. */
  private lerParte({ valorTexto }: LinhaDivisao): number | null {
    const valor = lerDecimal(valorTexto);
    return valor !== null && this.transacao().valor < 0 ? -Math.abs(valor) : valor;
  }

  protected atualizarValor(indice: number, texto: string): void {
    this.editaveis.update((linhas) => linhas.map((linha, i) => (i === indice ? { ...linha, valorTexto: texto } : linha)));
  }

  protected atualizarCategoria(indice: number, categoria: string): void {
    this.editaveis.update((linhas) => linhas.map((linha, i) => (i === indice ? { ...linha, categoria } : linha)));
  }

  protected atualizarCategoriaResto(categoria: string): void {
    this.categoriaResto.set(categoria);
  }

  protected adicionarParte(): void {
    if (!this.podeAdicionar()) {
      return;
    }
    this.editaveis.update((linhas) => [...linhas, { categoria: '', valorTexto: '' }]);
  }

  protected removerParte(): void {
    if (!this.podeRemover()) {
      return;
    }
    this.editaveis.update((linhas) => linhas.slice(0, -1));
  }

  protected aoConfirmar(): void {
    const editaveis = this.editaveis();
    if (editaveis.some((linha) => this.lerParte(linha) === null)) {
      this.erro.set(() => this.textos().erroValor);
      return;
    }
    const candidatas = [
      ...editaveis.map((linha) => ({ categoria: linha.categoria, valor: this.lerParte(linha)! })),
      { categoria: this.categoriaResto(), valor: this.resto() },
    ];
    const resultado = this.divisaoService.validar(this.transacao().valor, candidatas);
    if (!resultado.ok) {
      this.erro.set(() => resultado.erro ?? '');
      return;
    }
    this.erro.set(null);
    this.confirmar.emit(this.divisaoService.criarPartes(candidatas));
  }

  protected aoCancelar(): void {
    this.cancelar.emit();
  }
}
