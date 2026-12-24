import { Component, ElementRef, output, viewChild } from '@angular/core';
import { t } from '../idioma/idioma';

/**
 * Link "Pular para as transações": 1ª parada de Tab da página inteira, invisível até receber
 * foco (padrão "skip link"). Não navega por URL -- emite `ativar` e quem usa decide pra onde
 * mover o foco (a 1ª linha da tabela, quando existe).
 */
@Component({
  selector: 'app-pular-para-tabela',
  standalone: true,
  templateUrl: './pular-para-tabela.html',
  styleUrl: './pular-para-tabela.css',
})
export class PularParaTabelaComponent {
  protected readonly t = t;
  readonly ativar = output<void>();

  private readonly ancoraEl = viewChild.required<ElementRef<HTMLAnchorElement>>('ancora');

  /** Move o foco de volta pro próprio link -- usado depois de carregar as primeiras transações
   * da sessão, pra dar um ponto de entrada visível em vez de deixar o foco cair em qualquer
   * lugar (ver App.focarAoCarregarPrimeiraVez). */
  focar(): void {
    this.ancoraEl().nativeElement.focus();
  }

  aoAtivar(event: Event): void {
    event.preventDefault();
    this.ativar.emit();
  }
}
