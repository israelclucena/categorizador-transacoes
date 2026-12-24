import { Component, computed, input, output } from '@angular/core';
import { t } from '../idioma/idioma';

/**
 * Aviso das transações que podem ser repetidas, sem certeza (ver `DuplicatasService`), com a escolha de
 * pulá-las. É o mesmo na importação de um arquivo, na de vários e na restauração de uma cópia.
 */
@Component({
  selector: 'app-aviso-parecidas',
  templateUrl: './aviso-parecidas.html',
  styleUrl: './aviso-parecidas.css',
})
export class AvisoParecidasComponent {
  protected readonly t = t;
  readonly total = input.required<number>();
  readonly pular = input.required<boolean>();
  /** Diferencia os avisos quando há mais de um aberto na página. */
  readonly onde = input<'arquivo' | 'lote' | 'copia'>('arquivo');
  readonly pularMudou = output<boolean>();

  protected readonly sufixo = computed(() => (this.onde() === 'arquivo' ? '' : `-${this.onde()}`));
  protected readonly explicacao = computed(() =>
    this.onde() === 'copia' ? t().parecidas.explicacaoCopia : t().parecidas.explicacaoArquivo,
  );
}
