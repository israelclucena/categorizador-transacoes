import { Injectable, inject, signal } from '@angular/core';
import { Categoria, Transacao } from '../models/transaction';
import { avisoValorInvalido, lerDecimal } from '../formato/formato';
import { emCentavos } from './centavos';
import { PersistenceService } from './persistence.service';

export type EstadoOrcamento = 'sem-orcamento' | 'dentro' | 'apertado' | 'estourado';

/** A partir de quantos % do orçamento o estado pode virar "apertado" (sempre que também faltar
 * mais que `DIA_LIMIAR_APERTADO` dias restantes de margem -- ver `calcularProgressoOrcamento`). */
const LIMIAR_APERTADO_PERCENTUAL = 85;

/** Dia do mês (1-indexado) a partir do qual gastar 85%+ do orçamento deixa de ser "apertado" e
 * passa a ser normal: faltando poucos dias pro fim do mês, já ter gastado a maior parte do
 * orçamento é esperado, não um alerta. Antes desse dia, o mesmo percentual é um aviso real -- ainda
 * falta bastante mês pela frente com pouco orçamento sobrando. */
const DIA_LIMIAR_APERTADO = 25;

/** Texto e ícone (caractere, não depende de fonte de ícones) de cada estado do orçamento -- nunca
 * só a cor, pra quem não distingue cor também entender a barra. */
export const ROTULOS_ESTADO_ORCAMENTO: Record<EstadoOrcamento, { texto: string; icone: string }> = {
  'sem-orcamento': { texto: 'Sem orçamento definido', icone: '' },
  dentro: { texto: 'Dentro do orçamento', icone: '✓' },
  apertado: { texto: 'Apertado', icone: '⚠' },
  estourado: { texto: 'Estourado', icone: '✕' },
};

export interface ProgressoOrcamento {
  estado: EstadoOrcamento;
  /** Orçamento usado no cálculo, ecoado de volta (null quando não há um definido) -- conveniente
   * pra UI pré-preencher o campo de edição sem precisar ler o serviço de novo. */
  orcamento: number | null;
  /** Gasto do mês em valor absoluto (despesa guardada como negativo não importa pro orçamento). */
  gasto: number;
  /** orcamento - gasto; pode ficar negativo (estourado). Null quando não há orçamento definido. */
  restante: number | null;
  /** Percentual do orçamento já gasto (pode passar de 100). Null quando não há orçamento definido. */
  percentual: number | null;
  /** Largura (0-100) pra barra de progresso -- igual ao percentual, mas nunca passa de 100. */
  largura: number;
  /** Verdadeiro quando `mes` é o mês corrente de verdade (relativo a `hoje`) -- só nesse caso faz
   * sentido falar em "dias restantes" e "quanto dá por dia". */
  ehMesAtual: boolean;
  /** Dias restantes até o fim do mês, hoje incluído. Null fora do mês corrente. */
  diasRestantes: number | null;
  /** Quanto dá pra gastar por dia até o fim do mês sem estourar o orçamento (restante / diasRestantes,
   * nunca negativo). Null sem orçamento definido ou fora do mês corrente (mês passado não tem "por dia"). */
  porDia: number | null;
}

/** Quantidade de dias do mês "aaaa-mm" (28 a 31, incluindo fevereiro em ano bissexto). */
export function diasNoMes(mes: string): number {
  const [ano, mesNumero] = mes.split('-').map(Number);
  return new Date(Date.UTC(ano, mesNumero, 0)).getUTCDate();
}

/** "aaaa-mm" do dia informado, no fuso local -- usado pra comparar com o mês sendo exibido. */
export function formatarMes(data: Date): string {
  return `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, '0')}`;
}

type LancamentoDeGasto = Pick<Transacao, 'categoria' | 'valor'> & { data?: string };

/**
 * Quanto saiu em cada categoria, em valor absoluto, e em quantas transações. É a única conta de gasto do
 * app: orçamento, metas e maior gasto partem dela. Receita não é gasto nem abate gasto. Estorno abate: é
 * a entrada numa categoria que também teve saída no mês, de valor até o da maior compra dela (uma
 * transferência recebida em "Outros" não apaga os gastos de "Outros"). Com vários meses, soma o gasto de
 * cada um. Conta em centavos.
 */
export function gastoPorCategoria(transacoes: readonly LancamentoDeGasto[]): Map<Categoria, { valor: number; quantidade: number }> {
  const grupos = new Map<string, { categoria: Categoria; valores: number[] }>();
  for (const { categoria, valor, data = '' } of transacoes) {
    const chave = `${data.slice(0, 7)}\u0000${categoria}`;
    const grupo = grupos.get(chave) ?? { categoria, valores: [] };
    grupo.valores.push(emCentavos(valor));
    grupos.set(chave, grupo);
  }
  const gastos = new Map<Categoria, { valor: number; quantidade: number }>();
  for (const { categoria, valores } of grupos.values()) {
    const maiorCompra = -Math.min(0, ...valores);
    const contam = valores.filter((valor) => valor <= maiorCompra);
    const saldo = contam.reduce((soma, valor) => soma + valor, 0);
    const atual = gastos.get(categoria) ?? { valor: 0, quantidade: 0 };
    gastos.set(categoria, {
      valor: (emCentavos(atual.valor) + Math.max(0, -saldo)) / 100,
      quantidade: atual.quantidade + contam.length,
    });
  }
  return gastos;
}

/** Gasto total das transações dadas (ver `gastoPorCategoria`). */
export function calcularGasto(transacoes: readonly LancamentoDeGasto[]): number {
  return [...gastoPorCategoria(transacoes).values()].reduce((soma, { valor }) => soma + emCentavos(valor), 0) / 100;
}

/**
 * Calcula o progresso do orçamento mensal total contra o gasto de um mês. Pura (sem DI), pra ser
 * testada direto. `gastoMes` é o gasto do mês (ver `calcularGasto`; o sinal não importa). `mes` é o mês sendo
 * exibido ("aaaa-mm"); `hoje` (injetável só pra teste) decide se esse mês é o corrente -- só o mês
 * corrente mostra "dias restantes" e "quanto dá por dia" (um mês passado já fechou, não há "resto
 * do mês" nele). Compara em centavos.
 */
export function calcularProgressoOrcamento(
  gastoMes: number,
  orcamento: number | null,
  mes: string,
  hoje: Date = new Date(),
): ProgressoOrcamento {
  const gastoCentavos = Math.abs(emCentavos(gastoMes));
  const gasto = gastoCentavos / 100;
  const orcamentoCentavos = orcamento === null || !Number.isFinite(orcamento) ? 0 : emCentavos(orcamento);
  const ehMesAtual = mes === formatarMes(hoje);
  const diasRestantes = ehMesAtual ? diasNoMes(mes) - hoje.getDate() + 1 : null;

  if (orcamento === null || orcamentoCentavos <= 0) {
    return {
      estado: 'sem-orcamento',
      orcamento: null,
      gasto,
      restante: null,
      percentual: null,
      largura: 0,
      ehMesAtual,
      diasRestantes,
      porDia: null,
    };
  }

  const percentual = (gastoCentavos / orcamentoCentavos) * 100;
  const largura = Math.min(percentual, 100);
  const restante = (orcamentoCentavos - gastoCentavos) / 100;
  const diaReferencia = ehMesAtual ? hoje.getDate() : diasNoMes(mes); // mês passado: "dia" é o último do mês (sempre >= 25).
  const estado: EstadoOrcamento =
    percentual > 100 ? 'estourado' : percentual >= LIMIAR_APERTADO_PERCENTUAL && diaReferencia < DIA_LIMIAR_APERTADO ? 'apertado' : 'dentro';
  const porDia = ehMesAtual && diasRestantes !== null && diasRestantes > 0 ? Math.max(restante, 0) / diasRestantes : null;

  return { estado, orcamento, gasto, restante, percentual, largura, ehMesAtual, diasRestantes, porDia };
}

/**
 * Orçamento mensal total opcional, definido pelo usuário pra acompanhar quanto ainda pode gastar
 * no mês (além das metas por categoria). Um único valor global, não por categoria e não por mês --
 * persistido localmente (localStorage), igual ao padrão do MetasService.
 */
@Injectable({ providedIn: 'root' })
export class OrcamentoService {
  private readonly persistence = inject(PersistenceService);
  private readonly _orcamento = signal<number | null>(this.persistence.carregarOrcamentoMensal());
  readonly orcamento = this._orcamento.asReadonly();

  constructor() {
    this.persistence.acompanhar('orcamento-mensal', (orcamento) => this._orcamento.set(orcamento));
  }

  /** Define o orçamento mensal. Um valor inválido (<=0, NaN, infinito) remove o orçamento em vez de
   * salvar um valor sem sentido -- igual ao MetasService, "apagar o campo" é a forma natural de
   * voltar a "sem orçamento". */
  definir(valor: number): void {
    if (!Number.isFinite(valor) || valor <= 0) {
      this.remover();
      return;
    }
    this._orcamento.set(valor);
    this.persistir();
  }

  /** Define o orçamento pelo que foi digitado no campo; vazio ou zero o remove. Texto que não é um valor
   * não muda nada: devolve o porquê, para a tela dizer. */
  definirPeloTexto(texto: string): string | null {
    const valor = lerDecimal(texto);
    if (valor === null && texto.trim() !== '') {
      return avisoValorInvalido(texto, 'o orçamento', this._orcamento());
    }
    this.definir(valor ?? 0);
    return null;
  }

  remover(): void {
    this._orcamento.set(null);
    this.persistir();
  }

  /** Substitui o orçamento por um valor de um backup restaurado. */
  restaurar(valor: number | null): void {
    this._orcamento.set(valor);
    this.persistir();
  }

  private persistir(): void {
    this.persistence.salvarOrcamentoMensal(this._orcamento());
  }
}
