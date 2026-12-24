import { Component, input, output } from '@angular/core';
import { t } from '../idioma/idioma';
import { ButtonComponent } from 'ng-m3';
import { PercentualPipe, ReaisPipe } from '../formato/formato';

export interface ItemRecorrenteView {
  chave: string;
  nome: string;
  valorMedio: number;
  ultimoMesRotulo: string;
  mesesSeguidos: number;
  subiuMaisDe10: boolean;
  /** Variação percentual do último mês vs. o anterior; null quando a cadeia tem só 1 mês. */
  percentualVariacao: number | null;
}

/** Bloco "Todo mês": cobranças recorrentes (assinaturas) detectadas entre os meses importados.
 * Só aparece quando há ao menos um item (ver `itens` em app.ts) -- sem estado vazio dedicado, a
 * ausência da seção já comunica "nada detectado ainda". */
@Component({
  selector: 'app-recorrentes',
  imports: [PercentualPipe, ReaisPipe, ButtonComponent],
  templateUrl: './recorrentes.html',
  styleUrl: './recorrentes.css',
})
export class RecorrentesComponent {
  protected readonly t = t;
  readonly itens = input.required<ItemRecorrenteView[]>();
  readonly totalMensal = input.required<number>();
  readonly total12Meses = input.required<number>();

  readonly dispensar = output<ItemRecorrenteView>();
}
