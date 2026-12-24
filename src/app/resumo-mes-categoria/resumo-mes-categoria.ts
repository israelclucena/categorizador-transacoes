import { Component, inject, input, signal } from '@angular/core';
import { t } from '../idioma/idioma';
import { Categoria } from '../models/transaction';
import { EstadoMeta, ICONES_ESTADO_META, MetasService } from '../services/metas.service';
import { NomeCategoriaPipe } from '../nome-categoria/nome-categoria';
import { CategoriesService } from '../services/categories.service';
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
  imports: [NomeCategoriaPipe, PercentualPipe, ReaisPipe],
  templateUrl: './resumo-mes-categoria.html',
  styleUrl: './resumo-mes-categoria.css',
})
export class ResumoMesCategoriaComponent {
  protected readonly t = t;
  private readonly metasService = inject(MetasService);
  private readonly categoriesService = inject(CategoriesService);

  readonly titulo = input.required<string>();
  readonly itens = input.required<ItemResumoCategoriaRecorte[]>();
  /** Categorias do mês com a meta de cada uma; não acompanha busca, valor, etiqueta nem categoria. */
  readonly metas = input.required<ItemMetaCategoria[]>();
  readonly descricao = input.required<string>();
  /** Rótulo do mês comparado com as metas ("03/2026" ou "Mar 2026"). */
  readonly mesMeta = input.required<string>();

  iconeEstadoMeta(estado: EstadoMeta): string {
    return ICONES_ESTADO_META[estado];
  }

  /** Texto alternativo da barra de progresso da meta de uma categoria, pra leitor de tela (role="img"). */
  descricaoProgressoMeta(item: ItemMetaCategoria): string {
    const categoria = this.categoriesService.rotulo(item.categoria);
    if (item.meta === null || item.percentualMeta === null) {
      return t().metas.barraSemMeta(categoria);
    }
    return t().metas.barra(
      categoria,
      formatarReais(item.valorMesMeta),
      this.mesMeta(),
      formatarReais(item.meta),
      formatarPercentual(item.percentualMeta),
      t().metas.estados[item.estadoMeta],
    );
  }

  /** Por que o último texto digitado numa meta não foi aceito. */
  protected readonly avisoMeta = signal<{ categoria: Categoria; texto: () => string } | null>(null);

  protected readonly paraCampo = formatarParaCampo;

  /** Reescreve o campo com o que ficou salvo, mesmo quando o valor não mudou ("400" -> "400,00"). */
  protected aoMudarCampo(categoria: Categoria, campo: HTMLInputElement): void {
    const texto = this.metasService.definirPeloTexto(categoria, campo.value, () => this.categoriesService.rotulo(categoria));
    this.avisoMeta.set(texto === null ? null : { categoria, texto });
    campo.value = formatarParaCampo(this.metasService.obter(categoria));
  }
}
