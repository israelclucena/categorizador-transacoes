import { Component, CUSTOM_ELEMENTS_SCHEMA, input, output } from '@angular/core';
import { ButtonComponent, SelectComponent } from 'ng-m3';
import { Categoria, Transacao } from '../models/transaction';
import type { ComparativoCategoria } from '../app';
import { EstadoMeta, ROTULOS_ESTADO_META } from '../services/metas.service';
import { ProgressoOrcamento } from '../services/orcamento.service';
import { OrcamentoMesComponent } from '../orcamento-mes/orcamento-mes';
import { DataBrPipe, PercentualPipe, ReaisPipe, formatarPercentual, formatarReais } from '../formato/formato';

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
  imports: [DataBrPipe, PercentualPipe, ReaisPipe, ButtonComponent, SelectComponent, OrcamentoMesComponent],
  templateUrl: './resumo-impressao.html',
  styleUrl: './resumo-impressao.css',
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
})
export class ResumoImpressaoComponent {
  readonly progressoOrcamentoMesResumo = input.required<ProgressoOrcamento>();
  readonly mesesDisponiveis = input.required<string[]>();
  readonly mesResumoEfetivo = input.required<string | null>();
  readonly totalMesResumo = input.required<number>();
  readonly categoriasMesResumo = input.required<ItemCategoriaMesResumo[]>();
  readonly descricaoBarrasMesResumo = input.required<string>();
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

  /** "2026-01" -> "01/2026", para o rótulo do mês. */
  rotuloMes(mes: string): string {
    const [ano, mesNumero] = mes.split('-');
    return `${mesNumero}/${ano}`;
  }

  protected readonly abs = Math.abs;

  rotuloEstadoMeta(estado: EstadoMeta): string {
    return ROTULOS_ESTADO_META[estado].texto;
  }

  iconeEstadoMeta(estado: EstadoMeta): string {
    return ROTULOS_ESTADO_META[estado].icone;
  }

  /** Texto alternativo da barra de progresso da meta de uma categoria, pra leitor de tela (role="img"). */
  descricaoProgressoMeta(item: ItemMetaMesResumo): string {
    if (item.meta === null || item.percentualMeta === null) {
      return `${item.categoria}: sem meta definida.`;
    }
    return (
      `${item.categoria}: gastou ${formatarReais(item.valorMesMeta)} de uma meta de ${formatarReais(item.meta)}` +
      ` (${formatarPercentual(item.percentualMeta)} por cento). ${this.rotuloEstadoMeta(item.estadoMeta)}.`
    );
  }

  /** Texto do sinal da comparação com o mês anterior, lido pelo leitor de tela e mostrado na tela
   * (requisito: sinal indicado por texto, não só cor/seta). */
  rotuloSinalComparativo(sinal: ComparativoCategoria['sinal']): string {
    return sinal === 'subiu' ? 'subiu' : sinal === 'caiu' ? 'caiu' : 'estável';
  }

  /** Seta decorativa (aria-hidden no template) que acompanha o texto do sinal. */
  setaSinalComparativo(sinal: ComparativoCategoria['sinal']): string {
    return sinal === 'subiu' ? '▲' : sinal === 'caiu' ? '▼' : '●';
  }
}
