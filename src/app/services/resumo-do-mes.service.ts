import { Injectable, computed, inject, signal } from '@angular/core';
import { Categoria, Transacao } from '../models/transaction';
import { agruparPorCategoria } from './agrupar-por-categoria';
import { MetasService, calcularProgressoMeta } from './metas.service';
import { OrcamentoService, calcularGasto, calcularProgressoOrcamento, formatarMes, gastoPorCategoria } from './orcamento.service';
import { TransacoesService } from './transacoes.service';

/** 'estavel' = mesma magnitude do mês anterior (diferença zero), não é "subiu" nem "caiu". */
export type SinalComparativo = 'subiu' | 'caiu' | 'estavel';

export interface ComparativoCategoria {
  categoria: Categoria;
  valor: number;
  valorAnterior: number;
  diferencaValor: number;
  /** null quando `nova` é true (sem base pra calcular %, evita percentual infinito). */
  diferencaPercentual: number | null;
  /** true quando a categoria não teve nenhuma transação no mês anterior (categoria nova ou anterior zerado). */
  nova: boolean;
  sinal: SinalComparativo;
  /** Gastar mais é ruim e gastar menos é bom; com o que entra é o contrário. */
  efeito: 'bom' | 'ruim' | 'neutro';
}

/** As contas da folha de resumo do mês para impressão. */
@Injectable()
export class ResumoDoMesService {
  private readonly metasService = inject(MetasService);
  private readonly orcamentoService = inject(OrcamentoService);
  private readonly transacoes = inject(TransacoesService);
  /** "Hoje" do orçamento: fixo enquanto a página está aberta. */
  readonly hoje = new Date();

  /** Mês escolhido na página de impressão; null = segue `mesResumoEfetivo` (o mês mais recente). */
  readonly mesResumo = signal<string | null>(null);

  /** Mesmo cálculo, mas pro mês selecionado no resumo de impressão -- mês passado não mostra "por
   * dia" (a função pura já cobre isso: só o mês corrente de verdade tem "dias restantes"). */
  readonly progressoOrcamentoMesResumo = computed(() => {
    const mes = this.mesResumoEfetivo() ?? formatarMes(this.hoje);
    return calcularProgressoOrcamento(calcularGasto(this.transacoesDoMesResumo()), this.orcamentoService.orcamento(), mes, this.hoje);
  });

  /** Mês escolhido se ainda estiver entre os disponíveis; senão o mais recente (ou null, sem transações). */
  readonly mesResumoEfetivo = computed(() => {
    const meses = this.transacoes.mesesDisponiveis();
    const escolhido = this.mesResumo();
    if (escolhido && meses.includes(escolhido)) {
      return escolhido;
    }
    return meses.length > 0 ? meses[meses.length - 1] : null;
  });

  /** Transações do mês do resumo de impressão (todas, não o recorte dos filtros da tela principal) --
   * expandidas pelas partes de cada divisão, como `TransacoesService.expandidas`. */
  readonly transacoesDoMesResumo = computed(() => {
    const mes = this.mesResumoEfetivo();
    if (!mes) {
      return [];
    }
    return this.transacoes.expandidas().filter((transacao) => transacao.data.slice(0, 7) === mes);
  });

  readonly totalMesResumo = computed(() =>
    this.transacoesDoMesResumo().reduce((soma, transacao) => soma + transacao.valor, 0),
  );

  /** Total, quantidade e percentual por categoria do mês do resumo de impressão (ordenado por valor absoluto, maior primeiro). */
  readonly categoriasMesResumo = computed(() => agruparPorCategoria(this.transacoesDoMesResumo()));

  /** Progresso de meta por categoria do mês do resumo de impressão -- mesmo cálculo do painel da tela
   * principal (`metasCategorias`), mas sobre as categorias do mês impresso. Categoria sem meta definida entra com `meta: null` / estado `'sem-meta'`. */
  readonly metasMesResumo = computed(() => this.compararComMetas(this.categoriasMesResumo(), this.transacoesDoMesResumo()));

  /** Junta a cada categoria a meta dela e o quanto `doMes` já gastou. É a mesma conta do orçamento e do
   * maior gasto (`gastoPorCategoria`): receita não conta e estorno abate. */
  compararComMetas<T extends { categoria: Categoria }>(itens: T[], doMes: Transacao[]) {
    const gastos = gastoPorCategoria(doMes);
    return itens.map((item) => {
      const meta = this.metasService.obter(item.categoria);
      const valorMesMeta = gastos.get(item.categoria)?.valor ?? 0;
      const progresso = calcularProgressoMeta(valorMesMeta, meta);
      return {
        ...item,
        meta,
        valorMesMeta,
        estadoMeta: progresso.estado,
        percentualMeta: progresso.percentual,
        larguraMeta: progresso.largura,
      };
    });
  }

  /** Há ao menos uma categoria com meta definida no mês do resumo -- controla se a seção "Metas do
   * mês" aparece na folha de impressão (regra: metas aparecem "quando existirem", não sempre). */
  readonly temMetasMesResumo = computed(() => this.metasMesResumo().some((item) => item.meta !== null));

  /** Mês (aaaa-mm) imediatamente anterior ao mês do resumo, por calendário (não pelo `mesesDisponiveis`) —
   * null quando não há mês de resumo selecionado (nenhuma transação importada). */
  readonly mesAnteriorResumo = computed(() => {
    const mes = this.mesResumoEfetivo();
    if (!mes) {
      return null;
    }
    const [ano, mesNumero] = mes.split('-').map(Number);
    const dataAnterior = new Date(Date.UTC(ano, mesNumero - 2, 1));
    return `${dataAnterior.getUTCFullYear()}-${String(dataAnterior.getUTCMonth() + 1).padStart(2, '0')}`;
  });

  /** Transações do mês anterior ao do resumo -- null quando não há nenhuma transação importada
   * para esse mês (sem dado pra comparar, não apenas "zero"). */
  readonly transacoesDoMesAnteriorResumo = computed(() => {
    const mesAnterior = this.mesAnteriorResumo();
    if (!mesAnterior) {
      return null;
    }
    const transacoesDoMes = this.transacoes.expandidas().filter((transacao) => transacao.data.slice(0, 7) === mesAnterior);
    return transacoesDoMes.length > 0 ? transacoesDoMes : null;
  });

  /** Comparação por categoria do mês do resumo contra o mês anterior: null quando o mês anterior não
   * tem nenhuma transação importada (sem dado pra comparar -- a tela mostra uma explicação em vez de
   * números). Quando o mês anterior tem dado, cada categoria do mês atual ganha a diferença de
   * magnitude (|valor atual| - |valor anterior|, não o valor com sinal -- "subiu"/"caiu" descreve o
   * tamanho do movimento na categoria, não se ficou mais positivo ou mais negativo) em valor e em %;
   * categoria sem transação no mês anterior (nova, ou anterior zerado) vira 'nova' em vez de % infinito.
   * Categoria que sumiu neste mês simplesmente não aparece (a lista parte de `categoriasMesResumo`, que
   * só tem categorias com transação no mês atual). */
  readonly comparativoCategoriasMesResumo = computed((): ComparativoCategoria[] | null => {
    const transacoesAnterior = this.transacoesDoMesAnteriorResumo();
    if (!transacoesAnterior) {
      return null;
    }
    const totaisAnterior = agruparPorCategoria(transacoesAnterior);
    const mapaAnterior = new Map(totaisAnterior.map((item) => [item.categoria, item.valor]));
    return this.categoriasMesResumo().map(({ categoria, valor }) => {
      const valorAnterior = mapaAnterior.get(categoria) ?? 0;
      const magnitudeAtual = Math.abs(valor);
      const magnitudeAnterior = Math.abs(valorAnterior);
      const nova = magnitudeAnterior === 0;
      const diferencaValor = magnitudeAtual - magnitudeAnterior;
      const diferencaPercentual = nova ? null : (diferencaValor / magnitudeAnterior) * 100;
      const sinal: SinalComparativo = diferencaValor > 0 ? 'subiu' : diferencaValor < 0 ? 'caiu' : 'estavel';
      const gasto = (valor || valorAnterior) < 0;
      const efeito = sinal === 'estavel' ? 'neutro' : (sinal === 'subiu') === gasto ? 'ruim' : 'bom';
      return { categoria, valor, valorAnterior, diferencaValor, diferencaPercentual, nova, sinal, efeito };
    });
  });

  /** As 3 categorias que mais subiram em relação ao mês anterior (maior diferença positiva), para destaque. */
  readonly maioresAltasComparativo = computed(() =>
    (this.comparativoCategoriasMesResumo() ?? [])
      .filter((item) => item.sinal === 'subiu')
      .sort((a, b) => b.diferencaValor - a.diferencaValor)
      .slice(0, 3),
  );

  /** As 3 categorias que mais caíram em relação ao mês anterior (maior diferença negativa), para destaque. */
  readonly maioresQuedasComparativo = computed(() =>
    (this.comparativoCategoriasMesResumo() ?? [])
      .filter((item) => item.sinal === 'caiu')
      .sort((a, b) => a.diferencaValor - b.diferencaValor)
      .slice(0, 3),
  );

  /** As 8 maiores despesas (valor negativo) do mês do resumo, da mais cara pra menos cara. */
  readonly maioresGastosMesResumo = computed(() =>
    [...this.transacoesDoMesResumo()]
      .filter((transacao) => transacao.valor < 0)
      .sort((a, b) => a.valor - b.valor)
      .slice(0, 8),
  );
}
