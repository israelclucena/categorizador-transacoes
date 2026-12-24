import { Component, input, output } from '@angular/core';
import { t } from '../idioma/idioma';
import { ButtonComponent } from 'ng-m3';

/** O que dá para levar da lista de transações: CSV, resumo em arquivo e folha para imprimir. */
@Component({
  selector: 'app-acoes-transacoes',
  imports: [ButtonComponent],
  templateUrl: './acoes-transacoes.html',
  styleUrl: './acoes-transacoes.css',
})
export class AcoesTransacoesComponent {
  protected readonly t = t;
  /** Há busca, categoria, valor ou mês ativo: avisa que "Exportar CSV" baixa só o recorte. */
  readonly filtrosAtivos = input<boolean>(false);

  readonly exportarCsv = output<void>();
  readonly baixarResumoMensal = output<void>();
  readonly abrirResumoImpressao = output<void>();
}
