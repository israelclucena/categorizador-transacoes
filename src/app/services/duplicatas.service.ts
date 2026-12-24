import { Injectable } from '@angular/core';
import { completaNomeCortado } from './aspas';
import { emCentavos } from './centavos';

/** trim + minúsculas + espaços múltiplos colapsados — "Mercado  Bom Preco" e
 * "mercado bom preco" contam como a mesma descrição na hora de comparar. */
export function normalizarDescricao(descricao: string): string {
  return descricao.trim().toLowerCase().replace(/\s+/g, ' ');
}

/** Forma comum de uma linha recém-lida de um arquivo (CSV ou OFX), antes de virar `Transacao`.
 * `identificador` é opcional porque só o OFX traz um (o FITID do extrato); `identificadorOriginal`
 * só vem do CSV exportado pelo próprio app (ver `LinhaCsv`); `id`, só na cópia de segurança. */
export interface LinhaImportavel {
  data: string;
  descricao: string;
  valor: number;
  identificador?: string;
  identificadorOriginal?: string;
  id?: string;
}

function somar(linhas: { valor: number }[]): number {
  return linhas.reduce((soma, linha) => soma + emCentavos(linha.valor), 0);
}

function chaveCompra({ data, descricao }: LinhaImportavel): string {
  return `${data}\u0000${normalizarDescricao(descricao)}`;
}

function chave(linha: LinhaImportavel, valorEmCentavos = emCentavos(linha.valor)): string {
  return `${valorEmCentavos}\u0000${chaveCompra(linha)}`;
}

function chaveValor({ data, valor }: LinhaImportavel): string {
  return `${emCentavos(valor)}\u0000${data}`;
}

function chaveOrigem(id: string, data: string): string {
  return `${id}\u0000${data}`;
}

function agrupar<T>(grupos: Map<string, T[]>, chaveGrupo: string, item: T): void {
  const grupo = grupos.get(chaveGrupo);
  if (grupo) {
    grupo.push(item);
  } else {
    grupos.set(chaveGrupo, [item]);
  }
}

/** Linhas saídas do CSV exportado, juntas quando vieram da mesma transação: as partes de uma dividida
 * têm data, descrição e identificador iguais. */
function agruparPorOrigem(linhas: LinhaImportavel[]): LinhaImportavel[][] {
  const grupos = new Map<string, LinhaImportavel[]>();
  for (const linha of linhas) {
    const id = origemNoCsvDoApp(linha);
    if (id) {
      agrupar(grupos, `${id}\u0000${chaveCompra(linha)}`, linha);
    }
  }
  return [...grupos.values()];
}

function gruposDePartes(linhas: LinhaImportavel[]): LinhaImportavel[][] {
  return agruparPorOrigem(linhas).filter((grupo) => grupo.length > 1);
}

/** Id que o app cria para cada transação. Vai para a coluna de identificador do CSV exportado, mas
 * não é do banco: dois ids assim diferentes não provam que são duas compras. */
const ID_CRIADO_PELO_APP = /^\d{13}-\d+-[a-z0-9]*$/;

/** Transação de onde saiu uma linha do CSV exportado. A linha pode ser só uma das partes de uma
 * dividida: o CSV exportado com filtro leva as da categoria escolhida, sem dizer que faltam outras. */
function origemNoCsvDoApp({ identificador, identificadorOriginal }: LinhaImportavel): string | undefined {
  return identificadorOriginal || (ID_CRIADO_PELO_APP.test(identificador ?? '') ? identificador : undefined);
}

/** Várias linhas de mesma origem só valem pela soma quando são partes de uma dividida. Num extrato, são
 * compras diferentes de um banco que repete o identificador. */
function podemSerSomadas(linhas: LinhaImportavel[]): boolean {
  return linhas.length < 2 || linhas.every((linha) => !!origemNoCsvDoApp(linha));
}

/** Identificadores que não identificam nada. Há banco que preenche o campo com zero ou com o mesmo
 * texto em toda linha; confiar nele faria compras diferentes passarem por repetidas. */
function identificadoresSemValor(existentes: LinhaImportavel[], novas: LinhaImportavel[]): Set<string> {
  const semValor = new Set<string>();
  for (const linhas of [existentes, novas]) {
    const descricoes = new Map<string, string>();
    const doBanco = new Set<string>();
    for (const linha of linhas) {
      if (linha.identificador && !origemNoCsvDoApp(linha)) {
        const origem = chaveOrigem(linha.identificador, linha.data);
        if (doBanco.has(origem)) {
          semValor.add(linha.identificador);
        }
        doBanco.add(origem);
      }
      for (const id of [linha.identificador, linha.identificadorOriginal]) {
        if (!id) {
          continue;
        }
        const origem = chaveOrigem(id, linha.data);
        const descricao = normalizarDescricao(linha.descricao);
        if (/^0+$/.test(id) || (descricoes.get(origem) ?? descricao) !== descricao) {
          semValor.add(id);
        }
        descricoes.set(origem, descricao);
      }
    }
  }
  // Num extrato OFX cada identificador deveria aparecer uma vez só, seja qual for a data.
  const jaVistos = new Set<string>();
  for (const { id, identificador } of novas) {
    if (identificador && !id) {
      if (jaVistos.has(identificador)) {
        semValor.add(identificador);
      }
      jaVistos.add(identificador);
    }
  }
  return semValor;
}

/** 'parecida' = pode ser repetida, mas não dá para ter certeza: a pessoa escolhe se entra. */
export type SituacaoLinha = 'nova' | 'repetida' | 'parecida';

export function contarSituacoes(situacoes: SituacaoLinha[]): { totalRepetidas: number; totalParecidas: number } {
  const contar = (procurada: SituacaoLinha) => situacoes.filter((situacao) => situacao === procurada).length;
  return { totalRepetidas: contar('repetida'), totalParecidas: contar('parecida') };
}

/** Situação de uma linha nova e as existentes que a tornam repetida ou parecida. */
export interface ParDeLinha<T extends LinhaImportavel = LinhaImportavel> {
  situacao: SituacaoLinha;
  existentes: T[];
}

/** Linhas que já existem, agrupadas por uma chave. Cada uma só serve de par para uma linha nova. */
class Existentes {
  private readonly livres: Set<LinhaImportavel>;
  private readonly porOrigem = new Map<string, LinhaImportavel[]>();
  private readonly porChave = new Map<string, LinhaImportavel[]>();
  private readonly porCompra = new Map<string, LinhaImportavel[]>();
  private readonly porValor = new Map<string, LinhaImportavel[]>();
  private readonly partesPorTotal = new Map<string, LinhaImportavel[][]>();

  constructor(
    linhas: LinhaImportavel[],
    private readonly semValor: ReadonlySet<string>,
  ) {
    this.livres = new Set(linhas);
    for (const linha of linhas) {
      for (const id of this.origens(linha)) {
        agrupar(this.porOrigem, chaveOrigem(id, linha.data), linha);
      }
      agrupar(this.porChave, chave(linha), linha);
      agrupar(this.porCompra, chaveCompra(linha), linha);
      agrupar(this.porValor, chaveValor(linha), linha);
    }
    for (const partes of gruposDePartes(linhas)) {
      agrupar(this.partesPorTotal, chave(partes[0], somar(partes)), partes);
    }
  }

  identificadorDoBanco(linha: LinhaImportavel): string | undefined {
    return [linha.identificador, linha.identificadorOriginal].find(
      (id) => !!id && !ID_CRIADO_PELO_APP.test(id) && !this.semValor.has(id),
    );
  }

  /** Existentes com a mesma origem e a mesma data da linha. */
  daOrigem(linha: LinhaImportavel): LinhaImportavel[] {
    const pares = this.origens(linha).flatMap((id) => this.porOrigem.get(chaveOrigem(id, linha.data)) ?? []);
    return this.soLivres([...new Set(pares)]);
  }

  /** Mesma data, descrição e valor (ou `total`, quando `linha` é uma das partes dele). */
  iguais(linha: LinhaImportavel, total?: number): LinhaImportavel[] {
    return this.soLivres(this.porChave.get(chave(linha, total)) ?? []);
  }

  /** Partes que, somadas, dão a linha. */
  partesDe(linha: LinhaImportavel): LinhaImportavel[] {
    return (this.partesPorTotal.get(chave(linha)) ?? []).find((partes) => this.soLivres(partes).length === partes.length) ?? [];
  }

  mesmaCompra(linha: LinhaImportavel): LinhaImportavel[] {
    return this.soLivres(this.porCompra.get(chaveCompra(linha)) ?? []);
  }

  /** Mesma data e valor, com um dos dois nomes cortado pela primeira versão do app. */
  comNomeCortado(linha: LinhaImportavel, certeza: boolean): LinhaImportavel[] {
    const nome = normalizarDescricao(linha.descricao);
    return this.soLivres(this.porValor.get(chaveValor(linha)) ?? []).filter((existente) => {
      const outro = normalizarDescricao(existente.descricao);
      const resultado = completaNomeCortado(outro, nome) ?? completaNomeCortado(nome, outro);
      return certeza ? resultado === 'certeza' : resultado !== null;
    });
  }

  /** Despesa que a primeira versão guardou como receita, por não ler a coluna de débito/crédito. O
   * contrário, uma entrada igual a uma compra da lista, costuma ser estorno; só numa cópia de
   * segurança, que pode ser daquela versão, conta também. */
  comSinalTrocado(linha: LinhaImportavel): LinhaImportavel[] {
    return this.iguais(linha, -emCentavos(linha.valor)).filter(({ valor }) => valor > 0 || !!linha.id);
  }

  usar(linhas: LinhaImportavel[]): void {
    linhas.forEach((linha) => this.livres.delete(linha));
  }

  private origens(linha: LinhaImportavel): string[] {
    const ids = [linha.identificador, linha.identificadorOriginal, linha.id];
    return [...new Set(ids.filter((id): id is string => !!id && !this.semValor.has(id)))];
  }

  private soLivres(linhas: LinhaImportavel[]): LinhaImportavel[] {
    return linhas.filter((linha) => this.livres.has(linha));
  }
}

@Injectable({ providedIn: 'root' })
export class DuplicatasService {
  /**
   * Para cada linha de `novas`, diz se ela já está em `existentes`, e em qual. Compara só contra o que JÁ
   * ESTAVA na lista, nunca uma linha nova contra outra do mesmo arquivo, e cada existente serve de
   * par para uma linha só: com 1 compra na lista e 2 iguais no arquivo, a segunda entra.
   *
   * 1. Mesmo identificador, data e valor: repetida, ainda que o banco tenha mudado a descrição. Só o
   *    identificador não basta, porque há banco que o reutiliza em outro mês, e um que se repete em
   *    compras diferentes não conta (ver `identificadoresSemValor`).
   * 2. Transação dividida: o CSV exportado pelo app traz uma linha por parte, todas com o mesmo
   *    `identificadorOriginal`. Repetida quando as partes de um lado somam a transação inteira do
   *    outro, reconhecida pelo identificador ou por data e descrição.
   * 3. Mesma data, valor e descrição normalizada, quando um dos lados não tem identificador do banco
   *    (CSV comum, ou um OFX e um CSV do mesmo período). O nome que a primeira versão guardou cortado
   *    vale pelo nome inteiro de que é o começo.
   *
   * Sobram os casos sem certeza, marcados como 'parecida': tudo igual menos o identificador, mesmo
   * identificador e data com outro valor, nome que talvez seja o começo do outro, sinal trocado ou o que
   * pode ser só uma parte de uma transação dividida.
   */
  parear<T extends LinhaImportavel>(existentes: T[], novas: LinhaImportavel[]): ParDeLinha<T>[] {
    const base = new Existentes(existentes, identificadoresSemValor(existentes, novas));
    const situacoes = new Map<LinhaImportavel, ParDeLinha<T>>();
    const marcar = (linhas: LinhaImportavel[], pares: LinhaImportavel[], situacao: SituacaoLinha): void => {
      if (pares.length > 0 && !linhas.some((linha) => situacoes.has(linha))) {
        linhas.forEach((linha) => situacoes.set(linha, { situacao, existentes: pares as T[] }));
        base.usar(pares);
      }
    };
    // Cópias: a mesma linha pode aparecer duas vezes na lista recebida.
    const linhas = novas.map((linha) => ({ ...linha }));
    const paraCadaNova = (tentar: (linha: LinhaImportavel) => LinhaImportavel[], situacao: SituacaoLinha): void =>
      linhas.filter((linha) => !situacoes.has(linha)).forEach((linha) => marcar([linha], tentar(linha), situacao));
    /** Dois identificadores do banco diferentes podem ser duas compras: aí não há certeza. */
    const semConflito = (linha: LinhaImportavel, existente: LinhaImportavel) =>
      !base.identificadorDoBanco(linha) || !base.identificadorDoBanco(existente);
    const partesNovas = gruposDePartes(linhas);

    this.marcarPartesCobertas(base, linhas, marcar);
    paraCadaNova((linha) => base.daOrigem(linha).filter(({ valor }) => emCentavos(valor) === emCentavos(linha.valor)).slice(0, 1), 'repetida');
    paraCadaNova((linha) => {
      const partes = base.daOrigem(linha);
      return podemSerSomadas(partes) && somar(partes) === emCentavos(linha.valor) ? partes : [];
    }, 'repetida');
    for (const partes of partesNovas) {
      const inteira = base.iguais(partes[0], somar(partes)).filter((existente) => semConflito(partes[0], existente));
      marcar(partes, inteira.slice(0, 1), 'repetida');
    }
    paraCadaNova((linha) => {
      const partes = base.partesDe(linha);
      return partes.length > 0 && semConflito(linha, partes[0]) ? partes : [];
    }, 'repetida');
    paraCadaNova((linha) => base.iguais(linha).filter((existente) => semConflito(linha, existente)).slice(0, 1), 'repetida');
    paraCadaNova((linha) => base.comNomeCortado(linha, true).filter((existente) => semConflito(linha, existente)).slice(0, 1), 'repetida');

    for (const partes of partesNovas) {
      marcar(partes, base.iguais(partes[0], somar(partes)).slice(0, 1), 'parecida');
    }
    paraCadaNova((linha) => base.partesDe(linha), 'parecida');
    paraCadaNova((linha) => [...base.iguais(linha), ...base.daOrigem(linha)].slice(0, 1), 'parecida');
    paraCadaNova((linha) => base.mesmaCompra(linha).filter((existente) => podeSerParte(linha, existente)).slice(0, 1), 'parecida');
    paraCadaNova((linha) => [...base.comNomeCortado(linha, false), ...base.comSinalTrocado(linha)].slice(0, 1), 'parecida');
    return linhas.map((linha) => situacoes.get(linha) ?? { situacao: 'nova', existentes: [] });
  }

  /** Só a situação de cada linha (ver `parear`). */
  classificar(existentes: LinhaImportavel[], novas: LinhaImportavel[]): SituacaoLinha[] {
    return this.parear(existentes, novas).map(({ situacao }) => situacao);
  }

  /**
   * Diz se o arquivo parece ser o mesmo extrato baixado de novo por um banco que troca os
   * identificadores a cada download: fora as repetidas, toda linha tem na lista uma com a mesma data,
   * valor e descrição.
   */
  pareceMesmoExtrato(existentes: LinhaImportavel[], novas: LinhaImportavel[], situacoes: SituacaoLinha[]): boolean {
    const chaves = new Set(existentes.map((linha) => chave(linha)));
    const restantes = novas.filter((_, indice) => situacoes[indice] !== 'repetida');
    return (
      restantes.length > 0 &&
      novas.every((linha, indice) => situacoes[indice] === 'repetida' || (situacoes[indice] === 'parecida' && chaves.has(chave(linha))))
    );
  }

  /** Partes vindas do CSV exportado cuja transação já está na lista, inteira ou com partes que cobrem
   * a soma delas (-100 na lista, só a de -60 no arquivo). */
  private marcarPartesCobertas(
    base: Existentes,
    linhas: LinhaImportavel[],
    marcar: (linhas: LinhaImportavel[], pares: LinhaImportavel[], situacao: SituacaoLinha) => void,
  ): void {
    for (const partes of agruparPorOrigem(linhas)) {
      const jaExistem = base.daOrigem(partes[0]);
      const existente = somar(jaExistem);
      const nova = somar(partes);
      const cobertas =
        existente === nova ||
        (Math.sign(existente) === Math.sign(nova) &&
          Math.abs(existente) > Math.abs(nova) &&
          jaExistem.every((linha) => chaveCompra(linha) === chaveCompra(partes[0])));
      if (cobertas && podemSerSomadas(jaExistem)) {
        marcar(partes, jaExistem, 'repetida');
      }
    }
  }
}

function podeSerParte(uma: LinhaImportavel, outra: LinhaImportavel): boolean {
  const [menor, maior] = Math.abs(uma.valor) < Math.abs(outra.valor) ? [uma, outra] : [outra, uma];
  return menor.valor !== maior.valor && Math.sign(menor.valor) === Math.sign(maior.valor) && !!origemNoCsvDoApp(menor);
}
