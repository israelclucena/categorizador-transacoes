import { Injectable, inject } from '@angular/core';
import { Categoria } from '../models/transaction';
import { CategoriesService } from './categories.service';
import { categoriaPelasPalavras } from './palavras-padrao';

@Injectable({ providedIn: 'root' })
export class CategorizerService {
  private readonly categoriesService = inject(CategoriesService);

  /** Categoria padrão que combina com a descrição, com o nome que ela tiver hoje. */
  sugerir(descricao: string): Categoria {
    return this.categoriesService.nomeDaPadrao(categoriaPelasPalavras(descricao) ?? 'Outros');
  }
}
