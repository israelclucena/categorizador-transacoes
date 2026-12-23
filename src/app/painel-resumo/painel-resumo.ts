import { DecimalPipe } from '@angular/common';
import { Component, input, output } from '@angular/core';
import { ButtonComponent, CardComponent } from 'ng-m3';
import { Categoria } from '../models/transaction';
import { EvolucaoMesesComponent, ItemEvolucaoMes, MesValorEvolucao } from '../evolucao-meses/evolucao-meses';
import { ItemRecorrenteView, RecorrentesComponent } from '../recorrentes/recorrentes';

export interface ItemCategoriaOrdenada {
  categoria: Categoria;
  valor: number;
  percentual: number;
  largura: number;
}

@Component({
  selector: 'app-painel-resumo',
  imports: [DecimalPipe, ButtonComponent, CardComponent, EvolucaoMesesComponent, RecorrentesComponent],
  templateUrl: './painel-resumo.html',
  styleUrl: './painel-resumo.css',
})
export class PainelResumoComponent {
  readonly totalGeral = input.required<number>();
  readonly maiorCategoria = input.required<[Categoria, number] | null>();
  readonly totalTransacoes = input.required<number>();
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
  /** Há busca/categoria/valor/mês ativo -- mostra o aviso de que "Exportar CSV" baixa só o recorte filtrado. */
  readonly filtrosAtivos = input<boolean>(false);

  readonly exportarCsv = output<void>();
  readonly baixarResumoMensal = output<void>();
  readonly abrirResumoImpressao = output<void>();
  readonly mudarCategoriaEvolucaoMeses = output<string>();
  readonly dispensarRecorrente = output<ItemRecorrenteView>();
}
