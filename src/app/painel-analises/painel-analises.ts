import { Component, input, output } from '@angular/core';
import { EvolucaoMesesComponent, ItemEvolucaoMes, MesValorEvolucao } from '../evolucao-meses/evolucao-meses';
import { PercentualPipe, ReaisPipe } from '../formato/formato';
import { Categoria } from '../models/transaction';
import { ItemRecorrenteView, RecorrentesComponent } from '../recorrentes/recorrentes';
import { ItemTotalEtiqueta, RenomearEtiquetaEvento, TotalPorEtiquetaComponent } from '../total-por-etiqueta/total-por-etiqueta';

export interface ItemCategoriaOrdenada {
  categoria: Categoria;
  valor: number;
  percentual: number;
  largura: number;
}

/** Leituras sobre tudo o que foi importado, abaixo da tabela: por categoria, por etiqueta, últimos
 * meses e cobranças que se repetem. */
@Component({
  selector: 'app-painel-analises',
  imports: [PercentualPipe, ReaisPipe, EvolucaoMesesComponent, RecorrentesComponent, TotalPorEtiquetaComponent],
  templateUrl: './painel-analises.html',
  styleUrl: './painel-analises.css',
})
export class PainelAnalisesComponent {
  readonly categoriasOrdenadas = input.required<ItemCategoriaOrdenada[]>();
  readonly descricaoGraficoCategorias = input.required<string>();
  readonly itensEvolucaoMeses = input.required<ItemEvolucaoMes[]>();
  readonly categoriasEvolucaoMeses = input.required<string[]>();
  readonly categoriaEvolucaoSelecionada = input.required<string | null>();
  readonly mediaEvolucaoMeses = input.required<number>();
  readonly mesMaisAltoEvolucaoMeses = input.required<MesValorEvolucao | null>();
  readonly descricaoEvolucaoMeses = input.required<string>();
  readonly itensRecorrentes = input.required<ItemRecorrenteView[]>();
  readonly totalMensalRecorrentes = input.required<number>();
  readonly total12MesesRecorrentes = input.required<number>();
  readonly totalPorEtiqueta = input.required<ItemTotalEtiqueta[]>();

  readonly mudarCategoriaEvolucaoMeses = output<string>();
  readonly dispensarRecorrente = output<ItemRecorrenteView>();
  readonly renomearEtiqueta = output<RenomearEtiquetaEvento>();
  readonly removerEtiqueta = output<string>();
}
