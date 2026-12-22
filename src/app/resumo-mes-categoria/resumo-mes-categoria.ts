import { DecimalPipe } from '@angular/common';
import { Component, inject, input } from '@angular/core';
import { Categoria } from '../models/transaction';
import { EstadoMeta, MetasService, ROTULOS_ESTADO_META } from '../services/metas.service';

export interface ItemResumoCategoriaRecorte {
  categoria: Categoria;
  valor: number;
  quantidade: number;
  percentual: number;
  largura: number;
  meta: number | null;
  estadoMeta: EstadoMeta;
  percentualMeta: number | null;
  larguraMeta: number;
}

@Component({
  selector: 'app-resumo-mes-categoria',
  imports: [DecimalPipe],
  templateUrl: './resumo-mes-categoria.html',
  styleUrl: './resumo-mes-categoria.css',
})
export class ResumoMesCategoriaComponent {
  private readonly metasService = inject(MetasService);

  readonly titulo = input.required<string>();
  readonly itens = input.required<ItemResumoCategoriaRecorte[]>();
  readonly descricao = input.required<string>();

  rotuloEstadoMeta(estado: EstadoMeta): string {
    return ROTULOS_ESTADO_META[estado].texto;
  }

  iconeEstadoMeta(estado: EstadoMeta): string {
    return ROTULOS_ESTADO_META[estado].icone;
  }

  /** Texto alternativo da barra de progresso da meta de uma categoria, pra leitor de tela (role="img"). */
  descricaoProgressoMeta(item: ItemResumoCategoriaRecorte): string {
    if (item.meta === null || item.percentualMeta === null) {
      return `${item.categoria}: sem meta definida.`;
    }
    return (
      `${item.categoria}: gastou ${Math.abs(item.valor).toFixed(2)} de uma meta de ${item.meta.toFixed(2)}` +
      ` (${item.percentualMeta.toFixed(1)} por cento). ${this.rotuloEstadoMeta(item.estadoMeta)}.`
    );
  }

  /** Define (ou remove, se o texto não for um número > 0) a meta mensal da categoria a partir do campo na tela. */
  atualizarMeta(categoria: Categoria, valorTexto: string): void {
    const texto = valorTexto.trim();
    if (!texto) {
      this.metasService.remover(categoria);
      return;
    }
    const valor = Number(texto);
    if (!Number.isFinite(valor) || valor <= 0) {
      this.metasService.remover(categoria);
      return;
    }
    this.metasService.definir(categoria, valor);
  }
}
