import { Component, output } from '@angular/core';
import { Idioma, idioma, t } from '../idioma/idioma';

/** Escolha do idioma da tela. O nome de cada idioma fica sempre nele mesmo, para quem abriu o app no
 * idioma errado reconhecer o seu. */
@Component({
  selector: 'app-seletor-idioma',
  templateUrl: './seletor-idioma.html',
  styleUrl: './seletor-idioma.css',
})
export class SeletorIdiomaComponent {
  protected readonly t = t;
  protected readonly atual = idioma;
  protected readonly opcoes: { idioma: Idioma; sigla: string; nome: string; lang: string }[] = [
    { idioma: 'pt', sigla: 'PT', nome: 'Português', lang: 'pt-BR' },
    { idioma: 'en', sigla: 'EN', nome: 'English', lang: 'en' },
  ];

  readonly escolher = output<Idioma>();

  protected aoClicar(novo: Idioma): void {
    if (novo !== this.atual()) {
      this.escolher.emit(novo);
    }
  }
}
