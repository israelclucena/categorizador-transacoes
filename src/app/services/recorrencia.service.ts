import { Injectable, inject, signal } from '@angular/core';
import { Transacao } from '../models/transaction';
import { PersistenceService } from './persistence.service';

/** Quanto o valor de um mês pode diferir do mês anterior sem contar como "subida" digna de aviso
 * (e é também o que separa um reajuste pontual tolerável de uma série de valores que não se
 * parecem o suficiente pra ser a mesma assinatura -- ver `TRANSICOES_FORA_DA_TOLERANCIA_MAX`). */
const TOLERANCIA_VALOR = 0.1;

/** Quantas transições mês-a-mês de uma cadeia podem ultrapassar a tolerância antes dela deixar de
 * contar como "valor parecido" -- 1 permite um único reajuste de preço (o caso "valor que sobe",
 * que continua recorrente e só ganha o aviso); 2 ou mais indica valores que não se parecem (ex.:
 * visitas à mesma loja com gastos bem diferentes a cada mês), não é assinatura. */
const TRANSICOES_FORA_DA_TOLERANCIA_MAX = 1;

/** Remove acentos, caixa e qualquer token com dígito (número de parcela, data ou código de
 * documento) da descrição -- "Netflix.com 4521" e "NETFLIX.COM 09/12" normalizam pro mesmo valor.
 * Descrições que são só números/códigos (nenhum token sobra) normalizam pra string vazia e são
 * ignoradas na detecção (ver `detectarRecorrentes`) -- não há nome estável pra agrupar por ele. */
export function normalizarDescricaoRecorrente(descricao: string): string {
  return descricao
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .split(/\s+/)
    .filter((token) => token.length > 0 && !/\d/.test(token))
    .join(' ');
}

/** Rótulo de exibição a partir da chave normalizada -- "netflix com" -> "Netflix Com". */
function capitalizar(chave: string): string {
  return chave
    .split(' ')
    .map((palavra) => palavra.charAt(0).toUpperCase() + palavra.slice(1))
    .join(' ');
}

/** "2026-01" -> "2026-02". */
function proximoMes(mes: string): string {
  const [ano, mesNumero] = mes.split('-').map(Number);
  const data = new Date(Date.UTC(ano, mesNumero, 1));
  return `${data.getUTCFullYear()}-${String(data.getUTCMonth() + 1).padStart(2, '0')}`;
}

export interface ItemRecorrente {
  /** Descrição normalizada -- identifica o grupo e é a chave usada para "Não é recorrente". */
  chave: string;
  nome: string;
  /** Média, entre os meses da cadeia atual, do total cobrado em cada mês (com sinal). */
  valorMedio: number;
  ultimoMes: string;
  /** Quantos meses de calendário consecutivos, terminando em `ultimoMes`, têm essa cobrança. */
  mesesSeguidos: number;
  /** true quando o valor do último mês subiu mais de 10% em relação ao mês anterior da cadeia. */
  subiuMaisDe10: boolean;
  /** Variação percentual do último mês vs. o anterior; null quando a cadeia tem só 1 mês. */
  percentualVariacao: number | null;
}

/**
 * Detecta cobranças recorrentes (assinaturas) entre as despesas (`valor < 0`): mesma descrição
 * normalizada, em meses de calendário consecutivos terminando no mês mais recente dessa descrição,
 * com valores parecidos entre si (tolerância de 10% por transição, com no máximo uma transição fora
 * da tolerância -- permite um reajuste de preço sem deixar de ser a mesma assinatura). Cobranças de
 * mesma descrição dentro do mês são somadas. Só conta o que teve cobrança no mês mais recente de
 * `transacoes` ou no anterior a ele: antes disso, a assinatura já foi encerrada. Itens cuja
 * chave está em `dispensados` nunca aparecem, mesmo que o padrão continue batendo.
 */
export function detectarRecorrentes(transacoes: Transacao[], dispensados: ReadonlySet<string>): ItemRecorrente[] {
  const porChave = new Map<string, Map<string, number>>();
  for (const transacao of transacoes) {
    if (transacao.valor >= 0) continue;
    const chave = normalizarDescricaoRecorrente(transacao.descricao);
    if (!chave || dispensados.has(chave)) continue;
    const mes = transacao.data.slice(0, 7);
    if (!porChave.has(chave)) {
      porChave.set(chave, new Map());
    }
    const porMes = porChave.get(chave)!;
    porMes.set(mes, (porMes.get(mes) ?? 0) + transacao.valor);
  }

  const ultimoMesImportado = transacoes.reduce((ultimo, { data }) => (data > ultimo ? data : ultimo), '').slice(0, 7);
  const resultado: ItemRecorrente[] = [];
  for (const [chave, totalPorMes] of porChave) {
    const meses = [...totalPorMes.keys()].sort();
    if (meses.length < 2) continue;
    const ultimoMes = meses[meses.length - 1];
    if (ultimoMes !== ultimoMesImportado && proximoMes(ultimoMes) !== ultimoMesImportado) continue;

    // Cadeia de meses consecutivos terminando no mais recente -- um mês faltando no meio
    // interrompe a cadeia (os meses mais antigos, antes da lacuna, ficam de fora da contagem).
    const cadeia: string[] = [ultimoMes];
    for (let i = meses.length - 2; i >= 0; i--) {
      const anterior = meses[i];
      if (proximoMes(anterior) !== cadeia[0]) break;
      cadeia.unshift(anterior);
    }
    if (cadeia.length < 2) continue;

    let transicoesForaDaTolerancia = 0;
    for (let i = 1; i < cadeia.length; i++) {
      const valorAnterior = Math.abs(totalPorMes.get(cadeia[i - 1])!);
      const valorAtual = Math.abs(totalPorMes.get(cadeia[i])!);
      const base = valorAnterior === 0 ? valorAtual : valorAnterior;
      const diferenca = base === 0 ? 0 : Math.abs(valorAtual - valorAnterior) / base;
      if (diferenca > TOLERANCIA_VALOR) transicoesForaDaTolerancia++;
    }
    if (transicoesForaDaTolerancia > TRANSICOES_FORA_DA_TOLERANCIA_MAX) continue;

    const valorMedio = cadeia.reduce((soma, mes) => soma + totalPorMes.get(mes)!, 0) / cadeia.length;
    const valorUltimo = Math.abs(totalPorMes.get(cadeia[cadeia.length - 1])!);
    const valorPenultimo = Math.abs(totalPorMes.get(cadeia[cadeia.length - 2])!);
    const percentualVariacao = valorPenultimo === 0 ? null : ((valorUltimo - valorPenultimo) / valorPenultimo) * 100;

    resultado.push({
      chave,
      nome: capitalizar(chave),
      valorMedio,
      ultimoMes,
      mesesSeguidos: cadeia.length,
      subiuMaisDe10: percentualVariacao !== null && percentualVariacao > 10,
      percentualVariacao,
    });
  }

  return resultado.sort((a, b) => Math.abs(b.valorMedio) - Math.abs(a.valorMedio));
}

/**
 * Mantém a lista de cobranças recorrentes dispensadas ("Não é recorrente") persistida localmente --
 * mesmo padrão do MetasService: estado em signal, espelhado no localStorage a cada mutação.
 */
@Injectable({ providedIn: 'root' })
export class RecorrenciaService {
  private readonly persistence = inject(PersistenceService);
  private readonly _dispensados = signal<ReadonlySet<string>>(new Set(this.persistence.carregarRecorrentesDispensadas()));
  readonly dispensados = this._dispensados.asReadonly();

  constructor() {
    this.persistence.acompanhar('recorrentes-dispensadas', (chaves) => this._dispensados.set(new Set(chaves)));
  }

  dispensar(chave: string): void {
    if (this._dispensados().has(chave)) return;
    this._dispensados.update((atual) => new Set(atual).add(chave));
    this.persistir();
  }

  /** Substitui a lista pela de uma cópia restaurada. */
  restaurar(chaves: string[]): void {
    this._dispensados.set(new Set(chaves));
    this.persistir();
  }

  private persistir(): void {
    this.persistence.salvarRecorrentesDispensadas([...this._dispensados()]);
  }
}
