import { Component, CUSTOM_ELEMENTS_SCHEMA, computed, inject, input, output } from '@angular/core';
import { idioma, t } from '../idioma/idioma';
import { TEXTOS_IMPRESSAO } from '../idioma/textos-impressao';
import { ButtonComponent, SelectComponent } from 'ng-m3';
import { Categoria, Transacao } from '../models/transaction';
import type { ComparativoCategoria } from '../services/resumo-do-mes.service';
import { EstadoMeta, ICONES_ESTADO_META } from '../services/metas.service';
import { NomeCategoriaPipe } from '../nome-categoria/nome-categoria';
import { CategoriesService } from '../services/categories.service';
import { ProgressoOrcamento } from '../services/orcamento.service';
import { OrcamentoMesComponent } from '../orcamento-mes/orcamento-mes';
import { DataPipe, PercentualPipe, ReaisPipe, formatarPercentual, formatarReais, rotuloMes } from '../formato/formato';

export interface ItemCategoriaMesResumo {
  categoria: Categoria;
  valor: number;
  quantidade: number;
  percentual: number;
  largura: number;
}

export interface ItemMetaMesResumo extends ItemCategoriaMesResumo {
  meta: number | null;
  /** Quanto a categoria gastou no mês, sempre positivo. */
  valorMesMeta: number;
  estadoMeta: EstadoMeta;
  percentualMeta: number | null;
  larguraMeta: number;
}

@Component({
  selector: 'app-resumo-impressao',
  imports: [DataPipe, NomeCategoriaPipe, PercentualPipe, ReaisPipe, ButtonComponent, SelectComponent, OrcamentoMesComponent],
  templateUrl: './resumo-impressao.html',
  styleUrl: './resumo-impressao.css',
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
})
export class ResumoImpressaoComponent {
  protected readonly t = computed(() => ({ ...t(), impressao: TEXTOS_IMPRESSAO[idioma()] }));
  private readonly categoriesService = inject(CategoriesService);

  readonly progressoOrcamentoMesResumo = input.required<ProgressoOrcamento>();
  readonly mesesDisponiveis = input.required<string[]>();
  readonly mesResumoEfetivo = input.required<string | null>();
  readonly totalMesResumo = input.required<number>();
  readonly categoriasMesResumo = input.required<ItemCategoriaMesResumo[]>();
  readonly mesAnteriorResumo = input.required<string | null>();
  readonly comparativoCategoriasMesResumo = input.required<ComparativoCategoria[] | null>();
  readonly maioresAltasComparativo = input.required<ComparativoCategoria[]>();
  readonly maioresQuedasComparativo = input.required<ComparativoCategoria[]>();
  readonly temMetasMesResumo = input.required<boolean>();
  readonly metasMesResumo = input.required<ItemMetaMesResumo[]>();
  readonly maioresGastosMesResumo = input.required<Transacao[]>();

  readonly fechar = output<void>();
  readonly mudarMes = output<string>();
  readonly imprimir = output<void>();

  protected readonly rotuloMes = rotuloMes;

  protected readonly abs = Math.abs;

  /** Texto alternativo das barras por categoria, para leitores de tela (role="img" + aria-label). */
  protected readonly descricaoBarrasMesResumo = computed(() => {
    const textos = this.t().impressao;
    const partes = this.categoriasMesResumo().map((item) =>
      textos.graficoItem(this.categoriesService.rotulo(item.categoria), formatarReais(item.valor), formatarPercentual(item.percentual)),
    );
    return partes.length === 0 ? textos.graficoVazio : textos.grafico(partes.join('. '));
  });

  iconeEstadoMeta(estado: EstadoMeta): string {
    return ICONES_ESTADO_META[estado];
  }

  /** Texto alternativo da barra de progresso da meta de uma categoria, pra leitor de tela (role="img"). */
  descricaoProgressoMeta(item: ItemMetaMesResumo): string {
    const categoria = this.categoriesService.rotulo(item.categoria);
    if (item.meta === null || item.percentualMeta === null) {
      return t().metas.barraSemMeta(categoria);
    }
    return t().metas.barra(
      categoria,
      formatarReais(item.valorMesMeta),
      null,
      formatarReais(item.meta),
      formatarPercentual(item.percentualMeta),
      t().metas.estados[item.estadoMeta],
    );
  }

  /** Seta decorativa (aria-hidden no template) que acompanha o texto do sinal. */
  setaSinalComparativo(sinal: ComparativoCategoria['sinal']): string {
    return sinal === 'subiu' ? '▲' : sinal === 'caiu' ? '▼' : '●';
  }
}
