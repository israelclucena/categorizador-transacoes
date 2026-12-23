import { DecimalPipe } from '@angular/common';
import { Component, input, output } from '@angular/core';
import { ButtonComponent, CheckboxComponent } from 'ng-m3';
import { Categoria } from '../models/transaction';

/** Evento de um clique numa checkbox de categoria: qual categoria e o novo estado (marcada ou não). */
export interface AlternarCategoriaEvento {
  categoria: Categoria;
  selecionada: boolean;
}

/**
 * Painel de busca e filtro das transações importadas: texto da descrição (ignora acentos e
 * maiúsculas/minúsculas), várias categorias ao mesmo tempo, atalho "só sem categoria" e faixa de
 * valor (mínimo/máximo). Não guarda estado -- recebe os valores atuais por input e emite a
 * intenção de mudança por output, como `app-painel-resumo`; quem decide e persiste o filtro é o
 * `App` (mesmo padrão já usado para busca/categoria/mês antes deste componente existir).
 */
@Component({
  selector: 'app-filtro-transacoes',
  imports: [DecimalPipe, ButtonComponent, CheckboxComponent],
  templateUrl: './filtro-transacoes.html',
  styleUrl: './filtro-transacoes.css',
})
export class FiltroTransacoesComponent {
  readonly busca = input.required<string>();
  readonly categoriasDisponiveis = input.required<Categoria[]>();
  readonly categoriasSelecionadas = input.required<ReadonlySet<Categoria>>();
  readonly somenteSemCategoria = input.required<boolean>();
  readonly valorMinTexto = input.required<string>();
  readonly valorMaxTexto = input.required<string>();
  readonly contagem = input.required<number>();
  readonly total = input.required<number>();
  readonly temFiltrosAtivos = input.required<boolean>();

  readonly buscaChange = output<string>();
  readonly categoriaToggle = output<AlternarCategoriaEvento>();
  readonly somenteSemCategoriaChange = output<boolean>();
  readonly valorMinChange = output<string>();
  readonly valorMaxChange = output<string>();
  readonly limpar = output<void>();

  estaSelecionada(categoria: Categoria): boolean {
    return this.categoriasSelecionadas().has(categoria);
  }
}
