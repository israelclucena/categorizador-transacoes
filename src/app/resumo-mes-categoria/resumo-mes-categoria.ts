import { Component, inject, input, signal } from '@angular/core';
import { Categoria } from '../models/transaction';
import { EstadoMeta, MetasService, ROTULOS_ESTADO_META } from '../services/metas.service';
import { PercentualPipe, ReaisPipe, formatarParaCampo, formatarPercentual, formatarReais } from '../formato/formato';

export interface ItemResumoCategoriaRecorte {
  categoria: Categoria;
  valor: number;
  quantidade: number;
  percentual: number;
  largura: number;
}

export interface ItemMetaCategoria {
  categoria: Categoria;
  meta: number | null;
  /** Quanto a categoria gastou no mês comparado com a meta, sempre positivo. */
  valorMesMeta: number;
  estadoMeta: EstadoMeta;
  percentualMeta: number | null;
  larguraMeta: number;
}

/** Para onde foi o dinheiro, por categoria: barras, a mesma conta em tabela com a quantidade, e as metas. */
@Component({
  selector: 'app-resumo-mes-categoria',
  imports: [PercentualPipe, ReaisPipe],
  templateUrl: './resumo-mes-categoria.html',
  styleUrl: './resumo-mes-categoria.css',
})
export class ResumoMesCategoriaComponent {
  private readonly metasService = inject(MetasService);

  readonly titulo = input.required<string>();
  readonly itens = input.required<ItemResumoCategoriaRecorte[]>();
  /** Categorias do mês com a meta de cada uma; não acompanha busca, valor, etiqueta nem categoria. */
  readonly metas = input.required<ItemMetaCategoria[]>();
  readonly descricao = input.required<string>();
  /** Rótulo do mês comparado com as metas ("03/2026"). */
  readonly mesMeta = input.required<string>();

  rotuloEstadoMeta(estado: EstadoMeta): string {
    return ROTULOS_ESTADO_META[estado].texto;
  }

  iconeEstadoMeta(estado: EstadoMeta): string {
    return ROTULOS_ESTADO_META[estado].icone;
  }

  /** Texto alternativo da barra de progresso da meta de uma categoria, pra leitor de tela (role="img"). */
  descricaoProgressoMeta(item: ItemMetaCategoria): string {
    if (item.meta === null || item.percentualMeta === null) {
      return `${item.categoria}: sem meta definida.`;
    }
    return (
      `${item.categoria}: gastou ${formatarReais(item.valorMesMeta)} em ${this.mesMeta()} de uma meta de ${formatarReais(item.meta)}` +
      ` (${formatarPercentual(item.percentualMeta)} por cento). ${this.rotuloEstadoMeta(item.estadoMeta)}.`
    );
  }

  /** Por que o último texto digitado numa meta não foi aceito. */
  protected readonly avisoMeta = signal<{ categoria: Categoria; texto: string } | null>(null);

  protected readonly paraCampo = formatarParaCampo;

  /** Reescreve o campo com o que ficou salvo, mesmo quando o valor não mudou ("400" -> "400,00"). */
  protected aoMudarCampo(categoria: Categoria, campo: HTMLInputElement): void {
    const texto = this.metasService.definirPeloTexto(categoria, campo.value);
    this.avisoMeta.set(texto === null ? null : { categoria, texto });
    campo.value = formatarParaCampo(this.metasService.obter(categoria));
  }
}
