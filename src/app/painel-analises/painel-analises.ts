import { Component, input, output } from '@angular/core';
import { EvolucaoMesesComponent, ItemEvolucaoMes, MesValorEvolucao } from '../evolucao-meses/evolucao-meses';
import { ItemRecorrenteView, RecorrentesComponent } from '../recorrentes/recorrentes';
import { ItemTotalEtiqueta, RenomearEtiquetaEvento, TotalPorEtiquetaComponent } from '../total-por-etiqueta/total-por-etiqueta';

/** Leituras sobre tudo o que foi importado, abaixo do resumo por categoria: últimos meses, cobranças que se
 * repetem e por etiqueta. */
@Component({
  selector: 'app-painel-analises',
  imports: [EvolucaoMesesComponent, RecorrentesComponent, TotalPorEtiquetaComponent],
  templateUrl: './painel-analises.html',
  styleUrl: './painel-analises.css',
})
export class PainelAnalisesComponent {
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
  readonly abrirAno = output<void>();
  readonly dispensarRecorrente = output<ItemRecorrenteView>();
  readonly renomearEtiqueta = output<RenomearEtiquetaEvento>();
  readonly removerEtiqueta = output<string>();
}
