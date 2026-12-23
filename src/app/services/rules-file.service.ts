import { Injectable } from '@angular/core';
import { Categoria } from '../models/transaction';
import { RegraCategorizacao } from '../models/rule';
import { regraSemAspas } from './aspas';

/** Versão do formato do arquivo de regras exportado. Incrementar quando o
 * formato ganhar um campo novo ou mudar de forma incompatível. Versões entre
 * `VERSAO_MINIMA_SUPORTADA` e `VERSAO_ATUAL` continuam carregando -- um
 * arquivo salvo por uma versão mais antiga do app (ex.: versão 1, sem o
 * campo "metas") não é recusado, só não traz esse campo. Só versões fora
 * dessa faixa (desconhecida ou mais nova que este app) são recusadas. */
const VERSAO_ATUAL = 2;
const VERSAO_MINIMA_SUPORTADA = 1;

export interface ResultadoValidacaoRegras {
  ok: boolean;
  regras: RegraCategorizacao[];
  /** Metas por categoria do arquivo. Null quando o arquivo é de uma versão anterior ao campo
   * existir (versão 1) -- nesse caso as metas atuais do navegador não são tocadas pela carga. */
  metas: Record<string, number> | null;
  erro: string | null;
}

/**
 * Exportação/importação das regras aprendidas como arquivo `.json`, para o
 * usuário levar as regras de um aparelho para outro. Tudo roda no
 * navegador -- nenhum dado sai para um servidor.
 */
@Injectable({ providedIn: 'root' })
export class RulesFileService {
  /** `metas` é opcional (default {}) pra não quebrar chamadas existentes que só exportam regras. */
  gerarJson(regras: RegraCategorizacao[], metas: Record<string, number> = {}): string {
    return JSON.stringify({ versao: VERSAO_ATUAL, regras, metas }, null, 2);
  }

  /** Nome do arquivo com a data de hoje (aaaa-mm-dd), pra identificar quando cada exportação foi feita. */
  nomeArquivo(data = new Date()): string {
    const aaaa = data.getFullYear();
    const mm = String(data.getMonth() + 1).padStart(2, '0');
    const dd = String(data.getDate()).padStart(2, '0');
    return `regras-categorizacao-${aaaa}-${mm}-${dd}.json`;
  }

  /** Dispara o download do JSON no navegador via Blob + link temporário. */
  baixarJson(conteudo: string, nomeArquivo: string): void {
    const blob = new Blob([conteudo], { type: 'application/json;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = nomeArquivo;
    link.click();
    URL.revokeObjectURL(url);
  }

  /** Valida o conteúdo de um arquivo de regras antes de substituir as atuais: precisa ser JSON
   * bem formado, ter a versão de formato conhecida (exatamente `VERSAO_ATUAL`) e cada regra
   * precisa ter o formato esperado. Nunca lança -- qualquer problema vira `erro` com mensagem
   * clara, sem alterar nada do estado atual. */
  validar(conteudo: string): ResultadoValidacaoRegras {
    let bruto: unknown;
    try {
      bruto = JSON.parse(conteudo);
    } catch {
      return { ok: false, regras: [], metas: null, erro: 'Arquivo não é um JSON válido.' };
    }
    if (typeof bruto !== 'object' || bruto === null || Array.isArray(bruto)) {
      return {
        ok: false,
        regras: [],
        metas: null,
        erro: 'Formato de arquivo não reconhecido: esperado um objeto com "versao" e "regras".',
      };
    }
    const { versao, regras, metas } = bruto as Record<string, unknown>;
    if (typeof versao !== 'number' || versao < VERSAO_MINIMA_SUPORTADA || versao > VERSAO_ATUAL) {
      return {
        ok: false,
        regras: [],
        metas: null,
        erro: `Versão do arquivo (${JSON.stringify(versao)}) não é suportada por esta versão do categorizador. Versões aceitas: ${VERSAO_MINIMA_SUPORTADA} a ${VERSAO_ATUAL}.`,
      };
    }
    if (!Array.isArray(regras)) {
      return { ok: false, regras: [], metas: null, erro: 'Formato de arquivo não reconhecido: "regras" precisa ser uma lista.' };
    }
    if (!regras.every(ehRegraValida)) {
      return { ok: false, regras: [], metas: null, erro: 'Arquivo contém regra(s) em formato inválido.' };
    }
    // "metas" não existe em arquivos da versão 1 -- ausência não é erro, só não há nada pra carregar.
    if (metas === undefined) {
      return { ok: true, regras: regras.map(regraSemAspas), metas: null, erro: null };
    }
    if (!ehMetasValidas(metas)) {
      return { ok: false, regras: [], metas: null, erro: 'Arquivo contém meta(s) em formato inválido.' };
    }
    return { ok: true, regras: regras.map(regraSemAspas), metas, erro: null };
  }
}

function ehNomeCategoriaValido(valor: unknown): valor is Categoria {
  return typeof valor === 'string' && valor.trim().length > 0;
}

function ehRegraValida(item: unknown): item is RegraCategorizacao {
  if (typeof item !== 'object' || item === null) {
    return false;
  }
  const { id, padrao, categoria } = item as Record<string, unknown>;
  return typeof id === 'string' && id.length > 0 && typeof padrao === 'string' && padrao.trim().length > 0 && ehNomeCategoriaValido(categoria);
}

function ehMetasValidas(valor: unknown): valor is Record<string, number> {
  if (typeof valor !== 'object' || valor === null || Array.isArray(valor)) {
    return false;
  }
  return Object.entries(valor as Record<string, unknown>).every(
    ([nome, meta]) => ehNomeCategoriaValido(nome) && typeof meta === 'number' && Number.isFinite(meta) && meta > 0,
  );
}
