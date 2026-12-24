import { Component, CUSTOM_ELEMENTS_SCHEMA, input, output } from '@angular/core';
import { t } from '../idioma/idioma';
import { ButtonComponent, SelectComponent } from 'ng-m3';
import { ReaisPipe } from '../formato/formato';
import { NomeCategoriaPipe } from '../nome-categoria/nome-categoria';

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
  imports: [ButtonComponent, NomeCategoriaPipe, ReaisPipe, SelectComponent],
  templateUrl: './evolucao-meses.html',
  styleUrl: './evolucao-meses.css',
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
})
export class EvolucaoMesesComponent {
  protected readonly t = t;
  readonly itens = input.required<ItemEvolucaoMes[]>();
  readonly categorias = input.required<string[]>();
  readonly categoriaSelecionada = input.required<string | null>();
  readonly media = input.required<number>();
  readonly mesMaisAlto = input.required<MesValorEvolucao | null>();
  readonly descricaoAcessivel = input.required<string>();

  readonly mudarCategoria = output<string>();
  readonly abrirAno = output<void>();
}
