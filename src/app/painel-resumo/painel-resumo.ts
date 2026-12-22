import { DecimalPipe } from '@angular/common';
import { Component, input, output } from '@angular/core';
import { ButtonComponent, CardComponent } from 'ng-m3';
import { Categoria } from '../models/transaction';

export interface ItemCategoriaOrdenada {
  categoria: Categoria;
  valor: number;
  percentual: number;
  largura: number;
}

@Component({
  selector: 'app-painel-resumo',
  imports: [DecimalPipe, ButtonComponent, CardComponent],
  templateUrl: './painel-resumo.html',
  styleUrl: './painel-resumo.css',
})
export class PainelResumoComponent {
  readonly totalGeral = input.required<number>();
  readonly maiorCategoria = input.required<[Categoria, number] | null>();
  readonly totalTransacoes = input.required<number>();
  readonly categoriasOrdenadas = input.required<ItemCategoriaOrdenada[]>();
  readonly descricaoGraficoCategorias = input.required<string>();

  readonly exportarCsv = output<void>();
  readonly baixarResumoMensal = output<void>();
  readonly abrirResumoImpressao = output<void>();
}
