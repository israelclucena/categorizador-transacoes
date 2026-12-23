import { Component, computed, input, output } from '@angular/core';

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
  readonly total = input.required<number>();
  readonly pular = input.required<boolean>();
  /** Diferencia os avisos quando há mais de um aberto na página. */
  readonly onde = input<'arquivo' | 'lote' | 'copia'>('arquivo');
  readonly pularMudou = output<boolean>();

  protected readonly sufixo = computed(() => (this.onde() === 'arquivo' ? '' : `-${this.onde()}`));
  protected readonly explicacao = computed(() =>
    this.onde() === 'copia'
      ? 'Deixe ligado se a cópia tiver o mesmo extrato que já está aqui; desligue se forem compras diferentes.'
      : 'Deixe ligado se for o mesmo extrato baixado de novo; desligue se forem compras diferentes.',
  );
}
