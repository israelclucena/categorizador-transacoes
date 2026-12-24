import { Component, computed, input } from '@angular/core';
import { t } from '../idioma/idioma';
import { LinhaIgnorada } from '../services/csv-parser.service';

/** Acima disto a lista mostra só as primeiras e diz quantas faltam. */
const LIMITE_LISTADAS = 100;
/** Até esta quantidade a lista já aparece aberta. */
const LIMITE_ABERTA = 5;

/** Aviso das linhas de um arquivo que não viraram transação, com o número da linha e o motivo.
 * Não mostra nada quando não há nenhuma. */
@Component({
  selector: 'app-linhas-ignoradas',
  template: `
    @if (ignoradas().length > 0) {
      <details class="aviso-ignoradas" [open]="aberta()" data-testid="aviso-linhas-ignoradas">
        <summary>
          <strong>{{ ignoradas().length }}</strong>
          {{ t().ignoradas.titulo(ignoradas().length) }}
        </summary>
        <ul>
          @for (ignorada of listadas(); track $index) {
            <li data-testid="linha-ignorada">{{ t().ignoradas.linha(ignorada.linha, ignorada.motivo) }}</li>
          }
          @if (ignoradas().length > listadas().length) {
            <li>{{ t().ignoradas.eMais(ignoradas().length - listadas().length) }}</li>
          }
        </ul>
      </details>
    }
  `,
  styles: `
    .aviso-ignoradas {
      margin-top: 1rem;
      padding: 0.75rem 1rem;
      border: 1px solid var(--md-sys-color-error);
      border-radius: var(--md-sys-shape-corner-medium);
      font-size: 0.9rem;
    }

    summary {
      cursor: pointer;
    }

    ul {
      margin: 0.5rem 0 0;
      padding-left: 1.25rem;
    }

    li {
      overflow-wrap: anywhere;
    }
  `,
})
export class LinhasIgnoradasComponent {
  protected readonly t = t;
  readonly ignoradas = input.required<LinhaIgnorada[]>();

  protected readonly listadas = computed(() => this.ignoradas().slice(0, LIMITE_LISTADAS));
  protected readonly aberta = computed(() => this.ignoradas().length <= LIMITE_ABERTA);
}
