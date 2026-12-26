import { Injectable } from '@angular/core';
import { mensagem } from '../idioma/idioma';

/** O que a tela diz à pessoa: a faixa de erro e o anúncio lido pelo leitor de tela (região aria-live). */
@Injectable()
export class MensagensService {
  readonly erro = mensagem(null);
  readonly anuncio = mensagem('');
}
