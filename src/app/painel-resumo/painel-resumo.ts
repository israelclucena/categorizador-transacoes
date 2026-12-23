import { Component, input } from '@angular/core';
import { CardComponent } from 'ng-m3';
import { ReaisPipe } from '../formato/formato';
import { Categoria } from '../models/transaction';
import { OrcamentoMesComponent } from '../orcamento-mes/orcamento-mes';
import { ProgressoOrcamento } from '../services/orcamento.service';

export interface MaiorGasto {
  categoria: Categoria;
  /** Total gasto na categoria, positivo. */
  valor: number;
  quantidade: number;
}

/** O que a pessoa quer saber primeiro: saldo, onde mais gastou e quanto ainda pode gastar no mês. */
@Component({
  selector: 'app-painel-resumo',
  imports: [ReaisPipe, CardComponent, OrcamentoMesComponent],
  templateUrl: './painel-resumo.html',
  styleUrl: './painel-resumo.css',
})
export class PainelResumoComponent {
  readonly totalGeral = input.required<number>();
  readonly totalTransacoes = input.required<number>();
  readonly maiorGasto = input.required<MaiorGasto | null>();
  readonly progressoOrcamento = input.required<ProgressoOrcamento>();
  /** Mês ("aaaa-mm") do orçamento. */
  readonly mesOrcamento = input.required<string>();
  readonly temDadosNoMesOrcamento = input.required<boolean>();
  readonly ultimoMesComDados = input.required<string | null>();

  protected contar(quantidade: number): string {
    return `${quantidade} ${quantidade === 1 ? 'transação' : 'transações'}`;
  }
}
