import { Injectable, computed, inject, signal } from '@angular/core';
import { ItemEvolucaoMes, MesValorEvolucao } from '../evolucao-meses/evolucao-meses';
import { formatarReais, rotuloMes } from '../formato/formato';
import { t } from '../idioma/idioma';
import { Categoria, Transacao } from '../models/transaction';
import { CategoriesService } from './categories.service';
import { TransacoesService } from './transacoes.service';

/** As contas da seção "Últimos meses". */
@Injectable()
export class EvolucaoMesesService {
  private readonly categoriesService = inject(CategoriesService);
  private readonly transacoes = inject(TransacoesService);

  /** Categoria escolhida na seção "Últimos meses" (null = série do total geral, todas as categorias). */
  readonly categoriaEvolucaoSelecionada = signal<Categoria | null>(null);

  /** Nomes a oferecer no seletor da seção "Últimos meses" -- só categorias ativas (mesmo padrão do filtro principal). */
  readonly categoriasEvolucaoMeses = computed(() =>
    this.categoriesService.categoriasAtivas().map((categoria) => categoria.nome),
  );

  /** `quantidade` meses (aaaa-mm) consecutivos por calendário terminando em `mesFinal`, do mais antigo pro mais recente. */
  private mesesConsecutivosAte(mesFinal: string, quantidade: number): string[] {
    const [ano, mesNumero] = mesFinal.split('-').map(Number);
    const meses: string[] = [];
    for (let i = quantidade - 1; i >= 0; i--) {
      const data = new Date(Date.UTC(ano, mesNumero - 1 - i, 1));
      meses.push(`${data.getUTCFullYear()}-${String(data.getUTCMonth() + 1).padStart(2, '0')}`);
    }
    return meses;
  }

  /** Quantos meses de calendário existem entre `mesA` e `mesB` (inclusive), B depois de A. */
  private diferencaEmMeses(mesA: string, mesB: string): number {
    const [anoA, mesNumeroA] = mesA.split('-').map(Number);
    const [anoB, mesNumeroB] = mesB.split('-').map(Number);
    return (anoB - anoA) * 12 + (mesNumeroB - mesNumeroA) + 1;
  }

  /** Janela de até 6 meses (calendário, consecutivos) terminando no mês mais recente com transação
   * importada -- [] quando não há nenhuma transação. "Até 6" (critério: "para até 6 meses com dados"):
   * nunca volta antes do primeiro mês com transação importada, só preenche lacunas DENTRO do
   * intervalo que já tem histórico (ex.: jan e mar com dado, fev sem nenhuma transação vira
   * lacuna) -- não 5 meses de lacuna antes do começo do histórico, quando só há 1 mês. */
  readonly mesesJanelaEvolucao = computed(() => {
    const meses = this.transacoes.mesesDisponiveis();
    if (meses.length === 0) {
      return [];
    }
    const primeiro = meses[0];
    const ultimo = meses[meses.length - 1];
    const quantidade = Math.min(6, this.diferencaEmMeses(primeiro, ultimo));
    return this.mesesConsecutivosAte(ultimo, quantidade);
  });

  /** Transações agrupadas por mês (aaaa-mm) -- base para a série do total e da categoria escolhida
   * na evolução dos últimos meses. */
  private readonly transacoesPorMesEvolucao = computed(() => {
    const mapa = new Map<string, Transacao[]>();
    for (const transacao of this.transacoes.expandidas()) {
      const mes = transacao.data.slice(0, 7);
      const lista = mapa.get(mes);
      if (lista) {
        lista.push(transacao);
      } else {
        mapa.set(mes, [transacao]);
      }
    }
    return mapa;
  });

  /** Série (total geral ou, se escolhida, de uma categoria) para os meses de `mesesJanelaEvolucao`,
   * com a altura da barra (0-100, relativa ao maior valor absoluto não-lacuna da janela). Mês sem
   * NENHUMA transação importada vira lacuna (`valor: null`); mês com transação mas zero na série
   * escolhida é um zero de verdade, não lacuna. */
  readonly itensEvolucaoMeses = computed((): ItemEvolucaoMes[] => {
    const categoria = this.categoriaEvolucaoSelecionada();
    const mapa = this.transacoesPorMesEvolucao();
    const brutos = this.mesesJanelaEvolucao().map((mes) => {
      const transacoesDoMes = mapa.get(mes);
      if (!transacoesDoMes || transacoesDoMes.length === 0) {
        return { mes, valor: null as number | null };
      }
      const valor = categoria
        ? transacoesDoMes.filter((transacao) => transacao.categoria === categoria).reduce((soma, transacao) => soma + transacao.valor, 0)
        : transacoesDoMes.reduce((soma, transacao) => soma + transacao.valor, 0);
      return { mes, valor };
    });
    const maiorAbsoluto = brutos.reduce(
      (maior, item) => (item.valor === null ? maior : Math.max(maior, Math.abs(item.valor))),
      0,
    );
    return brutos.map((item) => ({
      mes: item.mes,
      rotuloMes: rotuloMes(item.mes),
      valor: item.valor,
      altura: item.valor === null || maiorAbsoluto === 0 ? 0 : (Math.abs(item.valor) / maiorAbsoluto) * 100,
    }));
  });

  /** Média dos meses com dado da série exibida (ignora lacunas) -- 0 quando a janela não tem nenhum mês com dado. */
  readonly mediaEvolucaoMeses = computed(() => {
    const comDado = this.itensEvolucaoMeses().filter((item): item is ItemEvolucaoMes & { valor: number } => item.valor !== null);
    if (comDado.length === 0) {
      return 0;
    }
    return comDado.reduce((soma, item) => soma + item.valor, 0) / comDado.length;
  });

  /** Mês de maior valor (não o de maior magnitude) da série exibida, ignorando lacunas -- null se a janela não tem nenhum mês com dado. */
  readonly mesMaisAltoEvolucaoMeses = computed((): MesValorEvolucao | null => {
    const comDado = this.itensEvolucaoMeses().filter((item): item is ItemEvolucaoMes & { valor: number } => item.valor !== null);
    if (comDado.length === 0) {
      return null;
    }
    const maior = comDado.reduce((maior, atual) => (atual.valor > maior.valor ? atual : maior));
    return { mes: maior.mes, rotuloMes: maior.rotuloMes, valor: maior.valor };
  });

  /** Texto alternativo do gráfico da evolução dos últimos meses, para leitores de tela (role="img" + aria-label). */
  readonly descricaoEvolucaoMeses = computed(() => {
    const categoria = this.categoriaEvolucaoSelecionada();
    const rotuloSerie = categoria === null ? t().evolucao.serieTotal : this.categoriesService.rotulo(categoria);
    const itens = this.itensEvolucaoMeses();
    if (itens.length === 0) {
      return t().evolucao.graficoVazio(rotuloSerie);
    }
    const partes = itens.map((item) =>
      `${item.rotuloMes}: ${item.valor === null ? t().evolucao.semDados : formatarReais(item.valor)}`,
    );
    return t().evolucao.grafico(rotuloSerie, partes.join('. '));
  });
}
