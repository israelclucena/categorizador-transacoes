import { Injectable } from '@angular/core';
import { Categoria } from '../models/transaction';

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
  sugerir(descricao: string): Categoria {
    const texto = descricao.toLowerCase();
    for (const regra of REGRAS) {
      if (regra.palavras.some((palavra) => texto.includes(palavra))) {
        return regra.categoria;
      }
    }
    return 'Outros';
  }
}
