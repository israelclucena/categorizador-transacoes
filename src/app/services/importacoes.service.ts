import { Injectable, inject, signal } from '@angular/core';
import { Importacao } from '../models/importacao';
import { Transacao } from '../models/transaction';
import { juntar } from './juntar';
import { PersistenceService } from './persistence.service';

export interface ItemHistorico extends Importacao {
  /** Transações desta importação que estão na lista. */
  quantidade: number;
  /** Dessas, quantas a pessoa corrigiu, dividiu, etiquetou ou anotou. */
  alteradas: number;
  /** Quais são as alteradas: outra aba pode trocar uma por outra sem mudar a contagem. */
  idsAlteradas: string[];
  /** Outro arquivo trazia alguma destas e a pulou por ser repetida: desfeita esta, ela não volta sozinha. */
  puladasDepois: boolean;
}

export interface Historico {
  /** Da mais recente para a mais antiga. */
  itens: ItemHistorico[];
  /** Transações sem importação registrada: de antes de o histórico existir ou de uma cópia antiga. */
  semRegistro: number;
}

export function foiAlterada({ categoriaCorrigida, partes, etiquetas, nota }: Transacao): boolean {
  return categoriaCorrigida || !!partes || !!etiquetas?.length || !!nota;
}

/** Anota que a transação também estava nos arquivos destas importações. */
export function marcarTambemEm(transacao: Transacao, importacoes: string[]): Transacao {
  const tambemEm = [...new Set([...(transacao.tambemEm ?? []), ...importacoes])];
  return tambemEm.length === (transacao.tambemEm ?? []).length ? transacao : { ...transacao, tambemEm };
}

/** A transação que voltou num arquivo novo, com o que a pessoa tinha alterado na `velha`. O que ela já
 * alterou de novo na `nova` fica. Guarda o id da `velha`, que o Ctrl+Z das alterações anteriores procura. */
export function comAlteracoesDe(velha: Transacao, nova: Transacao): Transacao {
  const { categoria, categoriaCorrigida } = velha.categoriaCorrigida && !nova.categoriaCorrigida ? velha : nova;
  const etiquetas = [...new Set([...(velha.etiquetas ?? []), ...(nova.etiquetas ?? [])])];
  return {
    ...nova,
    id: velha.id,
    categoria,
    categoriaCorrigida,
    partes: nova.partes ?? (velha.valor === nova.valor ? velha.partes : undefined),
    ...(etiquetas.length > 0 && { etiquetas }),
    nota: nova.nota || velha.nota,
  };
}

/** A importação aparece enquanto alguma transação da lista estava no arquivo dela, mesmo que tenha entrado
 * por outro. */
export function montarHistorico(importacoes: Importacao[], transacoes: Transacao[]): Historico {
  const porImportacao = new Map(
    importacoes.map(({ id }) => [id, { quantidade: 0, idsAlteradas: [] as string[], emOutroArquivo: false, puladasNaLista: 0 }]),
  );
  let semRegistro = 0;
  for (const transacao of transacoes) {
    const outras = (transacao.tambemEm ?? []).flatMap((id) => porImportacao.get(id) ?? []);
    outras.forEach((outra) => (outra.puladasNaLista += 1));
    const contagem = porImportacao.get(transacao.importacao ?? '');
    if (!contagem) {
      semRegistro += 1;
      continue;
    }
    contagem.quantidade += 1;
    contagem.emOutroArquivo ||= outras.length > 0;
    if (foiAlterada(transacao)) {
      contagem.idsAlteradas.push(transacao.id);
    }
  }
  // Repetida sem `tambemEm` (dado de antes de o campo existir): pode ser de qualquer importação anterior.
  let puladasSemRastro = false;
  const itens: ItemHistorico[] = [];
  for (const importacao of [...importacoes].sort((a, b) => Date.parse(a.momento) - Date.parse(b.momento)).reverse()) {
    const { quantidade, idsAlteradas, emOutroArquivo, puladasNaLista } = porImportacao.get(importacao.id)!;
    if (quantidade > 0 || puladasNaLista > 0) {
      const puladasDepois = quantidade > 0 && (emOutroArquivo || puladasSemRastro);
      itens.push({ ...importacao, quantidade, alteradas: idsAlteradas.length, idsAlteradas, puladasDepois });
      puladasSemRastro ||= importacao.puladas > puladasNaLista;
    }
  }
  return { itens, semRegistro };
}

/** Registro dos arquivos importados, guardado no navegador a cada mudança. */
@Injectable({ providedIn: 'root' })
export class ImportacoesService {
  private readonly persistence = inject(PersistenceService);
  private readonly _importacoes = signal<Importacao[]>(this.persistence.carregarImportacoes());
  readonly importacoes = this._importacoes.asReadonly();

  constructor() {
    this.persistence.acompanhar('importacoes', (importacoes) => this._importacoes.set(importacoes));
  }

  registrar(novas: Importacao[]): void {
    this.restaurar([...this._importacoes(), ...novas]);
  }

  /** Tira uma importação do registro. A função devolvida a põe de volta, sem mexer no que mudou depois.
   * `puladas` é quantas das transações dela não voltam por já estarem na lista. */
  remover(id: string): (puladas: number) => void {
    const antes = this._importacoes();
    const depois = antes.filter((importacao) => importacao.id !== id);
    this.restaurar(depois);
    return (puladas) => {
      const devolvidas = antes.map((importacao) => (importacao.id === id ? { ...importacao, puladas: importacao.puladas + puladas } : importacao));
      this.restaurar(juntar(depois, devolvidas, this._importacoes()));
    };
  }

  /** Substitui o registro inteiro (cópia de segurança). */
  restaurar(importacoes: Importacao[]): void {
    this._importacoes.set(importacoes);
    this.persistence.salvarImportacoes(importacoes);
  }
}
