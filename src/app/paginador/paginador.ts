import { Component, ElementRef, Injector, afterNextRender, computed, inject, input, output } from '@angular/core';
import { IconButtonComponent } from 'ng-m3';
import { formatarInteiro } from '../formato/formato';
import { t } from '../idioma/idioma';

/** Botões de página da tabela de transações, com a contagem "1–50 de 5.000" lida a cada troca. */
@Component({
  selector: 'app-paginador',
  imports: [IconButtonComponent],
  templateUrl: './paginador.html',
  styleUrl: './paginador.css',
})
export class PaginadorComponent {
  protected readonly t = t;
  private readonly elemento: HTMLElement = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);

  readonly pagina = input.required<number>();
  readonly totalPaginas = input.required<number>();
  /** Posição da primeira transação da página, a partir de zero. */
  readonly inicio = input.required<number>();
  readonly quantidade = input.required<number>();
  readonly total = input.required<number>();
  readonly mudar = output<number>();

  protected readonly faixa = computed(() => {
    const [de, ate, total] = [this.inicio() + 1, this.inicio() + this.quantidade(), this.total()].map(formatarInteiro);
    return t().paginas.faixa(de, ate, total);
  });

  protected readonly botoes = computed(() => {
    const [pagina, ultima, textos] = [this.pagina(), this.totalPaginas(), t().paginas];
    return [
      { id: 'primeira', icone: '«', nome: textos.primeira, destino: 1, fim: pagina === 1 },
      { id: 'anterior', icone: '‹', nome: textos.anterior, destino: pagina - 1, fim: pagina === 1 },
      { id: 'proxima', icone: '›', nome: textos.proxima, destino: pagina + 1, fim: pagina === ultima },
      { id: 'ultima', icone: '»', nome: textos.ultima, destino: ultima, fim: pagina === ultima },
    ];
  });

  /** Chegar à primeira ou à última página desliga o botão que tinha o foco; ele passa para o vizinho que
   * continua valendo, em vez de se perder. */
  protected irPara(destino: number): void {
    this.mudar.emit(destino);
    afterNextRender(
      async () => {
        const focavel = destino === 1 ? 'proxima' : destino === this.totalPaginas() ? 'anterior' : null;
        const botao = this.elemento.querySelector<HTMLElement & { updateComplete?: Promise<unknown> }>(
          `[data-testid="pagina-${focavel}"] .iu-icon-btn`,
        );
        // O Material só religa o botão no próximo desenho dele; antes disso ele não aceita foco.
        await botao?.updateComplete;
        botao?.focus();
      },
      { injector: this.injector },
    );
  }
}
