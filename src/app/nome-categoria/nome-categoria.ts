import { Pipe, PipeTransform, inject } from '@angular/core';
import { CategoriesService } from '../services/categories.service';

/** Categoria do jeito que aparece na tela (ver `CategoriesService.rotulo`). Impuro porque o nome mostrado
 * muda com o idioma e com a lista de categorias, sem o nome guardado mudar. */
@Pipe({ name: 'nomeCategoria', pure: false })
export class NomeCategoriaPipe implements PipeTransform {
  private readonly categorias = inject(CategoriesService);

  transform(nome: string): string {
    return this.categorias.rotulo(nome);
  }
}
