import { Injectable, inject } from '@angular/core';
import { Categoria } from '../models/transaction';
import { CategoriesService } from './categories.service';

const REGRAS: Array<{ categoria: Categoria; palavras: string[] }> = [
  { categoria: 'Transporte', palavras: ['uber', '99app', 'posto', 'combustivel', 'combustível', 'metro', 'metrô', 'onibus', 'ônibus'] },
  { categoria: 'Alimentação', palavras: ['mercado', 'restaurante', 'ifood', 'padaria', 'lanchonete', 'supermercado'] },
  { categoria: 'Moradia', palavras: ['aluguel', 'condominio', 'condomínio', 'energia', 'água', 'agua', 'internet'] },
  { categoria: 'Lazer', palavras: ['cinema', 'netflix', 'spotify', 'ingresso', 'show', 'streaming'] },
  { categoria: 'Saúde', palavras: ['farmacia', 'farmácia', 'hospital', 'clinica', 'clínica', 'plano de saude', 'plano de saúde'] },
  { categoria: 'Salário', palavras: ['salario', 'salário', 'pagamento folha', 'provento'] },
];

@Injectable({ providedIn: 'root' })
export class CategorizerService {
  private readonly categoriesService = inject(CategoriesService);

  /** Categoria padrão que combina com a descrição, com o nome que ela tiver hoje. */
  sugerir(descricao: string): Categoria {
    const texto = descricao.toLowerCase();
    for (const regra of REGRAS) {
      if (regra.palavras.some((palavra) => texto.includes(palavra))) {
        return this.categoriesService.nomeDaPadrao(regra.categoria);
      }
    }
    return this.categoriesService.nomeDaPadrao('Outros');
  }
}
