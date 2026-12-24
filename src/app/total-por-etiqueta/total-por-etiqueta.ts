import { Component, input, output } from '@angular/core';
import { t } from '../idioma/idioma';
import { ButtonComponent } from 'ng-m3';
import { ReaisPipe } from '../formato/formato';

export interface ItemTotalEtiqueta {
  etiqueta: string;
  valor: number;
  quantidade: number;
}

/** Evento de renomear uma etiqueta em todas as transações que a usam. */
export interface RenomearEtiquetaEvento {
  antiga: string;
  nova: string;
}

/** Bloco recolhido "Por etiqueta" no resumo: total e quantidade de transações por etiqueta
 * (uma transação com 2 etiquetas entra na soma das duas), com ações de renomear ou remover a
 * etiqueta em todas as transações de uma vez. Só aparece quando há ao menos uma etiqueta usada
 * (ver `itens` em app.ts) -- sem estado vazio dedicado, mesmo padrão de `app-recorrentes`. */
@Component({
  selector: 'app-total-por-etiqueta',
  imports: [ReaisPipe, ButtonComponent],
  templateUrl: './total-por-etiqueta.html',
  styleUrl: './total-por-etiqueta.css',
})
export class TotalPorEtiquetaComponent {
  protected readonly t = t;
  readonly itens = input.required<ItemTotalEtiqueta[]>();

  readonly renomear = output<RenomearEtiquetaEvento>();
  readonly remover = output<string>();

  aoRenomear(etiquetaAntiga: string, campo: EventTarget | null): void {
    const valor = (campo as HTMLInputElement | null)?.value ?? '';
    if (!valor.trim() || valor.trim() === etiquetaAntiga) {
      return;
    }
    this.renomear.emit({ antiga: etiquetaAntiga, nova: valor });
  }
}
