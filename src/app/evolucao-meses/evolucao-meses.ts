import { DecimalPipe } from '@angular/common';
import { Component, CUSTOM_ELEMENTS_SCHEMA, input, output } from '@angular/core';
import { SelectComponent } from 'ng-m3';

export interface ItemEvolucaoMes {
  mes: string;
  rotuloMes: string;
  valor: number | null;
  altura: number;
}

export interface MesValorEvolucao {
  mes: string;
  rotuloMes: string;
  valor: number;
}

@Component({
  selector: 'app-evolucao-meses',
  imports: [DecimalPipe, SelectComponent],
  templateUrl: './evolucao-meses.html',
  styleUrl: './evolucao-meses.css',
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
})
export class EvolucaoMesesComponent {
  readonly itens = input.required<ItemEvolucaoMes[]>();
  readonly categorias = input.required<string[]>();
  readonly categoriaSelecionada = input.required<string | null>();
  readonly media = input.required<number>();
  readonly mesMaisAlto = input.required<MesValorEvolucao | null>();
  readonly descricaoAcessivel = input.required<string>();

  readonly mudarCategoria = output<string>();
}
