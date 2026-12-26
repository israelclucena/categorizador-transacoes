import { Injectable, computed, inject, signal } from '@angular/core';
import { Transacao } from '../models/transaction';
import { DivisaoService } from './divisao.service';
import { PersistenceService } from './persistence.service';

/** A lista de transações da tela: o que todo o resto lê, filtra, soma e corrige. */
@Injectable()
export class TransacoesService {
  private readonly persistence = inject(PersistenceService);
  private readonly divisaoService = inject(DivisaoService);

  readonly lista = signal<Transacao[]>(this.persistence.carregarTransacoes());

  /** Transações com `lista` expandidas pelas partes de cada divisão (DivisaoService) --
   * base de todo cálculo agregado (totais, gráfico, evolução por mês), pra uma transação dividida
   * contar em cada categoria da sua parte, não na categoria "congelada" da linha original. */
  readonly expandidas = computed(() => this.divisaoService.expandir(this.lista()));

  /** Meses (aaaa-mm) presentes nas transações importadas, para o filtro de mês. */
  readonly mesesDisponiveis = computed(() => {
    const meses = new Set(this.lista().map((transacao) => transacao.data.slice(0, 7)));
    return [...meses].sort();
  });

  /** Etiquetas usadas em ao menos uma transação, ordenadas (sem acento/maiúscula na ordenação) --
   * alimenta a sugestão ao digitar (datalist) e as opções do filtro por etiqueta. */
  readonly etiquetasConhecidas = computed(() => {
    const todas = new Set<string>();
    for (const transacao of this.lista()) {
      for (const etiqueta of transacao.etiquetas ?? []) {
        todas.add(etiqueta);
      }
    }
    return [...todas].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  });

  /** Põe a lista na tela e grava. */
  gravar(lista: Transacao[]): void {
    this.lista.set(lista);
    this.persistence.salvarTransacoes(lista);
  }

  alterar(mudar: (lista: Transacao[]) => Transacao[]): void {
    this.gravar(mudar(this.lista()));
  }
}
