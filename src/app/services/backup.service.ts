import { Injectable, inject } from '@angular/core';
import { Transacao } from '../models/transaction';
import { RegraCategorizacao } from '../models/rule';
import { CategoriaItem } from '../models/category';
import { Tema } from './tema.service';
import { DuplicatasService } from './duplicatas.service';
import { ehCategoriaValida, ehNomeCategoriaValido, ehRegraValida, ehTransacaoValida } from './persistence.service';

/** Versão do formato do arquivo de backup completo. Incrementar só quando o formato mudar de um
 * jeito incompatível (campo novo obrigatório, mudança de forma). Versões entre
 * `VERSAO_MINIMA_SUPORTADA` e `VERSAO_ATUAL` continuam sendo aceitas. */
const VERSAO_ATUAL = 1;
const VERSAO_MINIMA_SUPORTADA = 1;

export interface PreferenciasBackup {
  filtroMes: string;
  tema: Tema;
}

export interface BackupCompleto {
  versao: number;
  transacoes: Transacao[];
  regras: RegraCategorizacao[];
  categorias: CategoriaItem[];
  metas: Record<string, number>;
  preferencias: PreferenciasBackup;
}

/** Dados atuais do navegador no momento de restaurar, usados para calcular o que já existia e o
 * que o arquivo de backup acrescenta. */
export interface DadosAtuaisBackup {
  transacoes: Transacao[];
  regras: RegraCategorizacao[];
  categorias: CategoriaItem[];
  metas: Record<string, number>;
}

export type ModoRestauracao = 'substituir' | 'juntar';

export interface ResultadoValidacaoBackup {
  ok: boolean;
  dados: BackupCompleto | null;
  erro: string | null;
}

/** Contagens usadas na prévia (antes de confirmar) e repetidas no resultado final, pra UI
 * anunciar exatamente o que entrou e o que já havia. */
export interface ResumoRestauracao {
  totalTransacoesArquivo: number;
  transacoesNovas: number;
  transacoesJaExistiam: number;
  totalRegrasArquivo: number;
  regrasNovas: number;
  regrasJaExistiam: number;
  totalCategoriasArquivo: number;
  categoriasNovas: number;
  categoriasJaExistiam: number;
  totalMetasArquivo: number;
  metasNovas: number;
  metasJaExistiam: number;
}

export interface PlanoRestauracao {
  modo: ModoRestauracao;
  transacoes: Transacao[];
  regras: RegraCategorizacao[];
  categorias: CategoriaItem[];
  metas: Record<string, number>;
  /** Null no modo "juntar": preferências (mês do filtro, tema) são valores únicos, não listas --
   * não há o que "juntar" nelas, então ficam como estão e só mudam no modo "substituir". */
  preferencias: PreferenciasBackup | null;
  resumo: ResumoRestauracao;
}

/**
 * Backup completo (transações, regras, metas, categorias e preferências) num único arquivo
 * `.json`, para o usuário levar todos os dados — hoje presos no navegador — para outro aparelho.
 * Tudo roda no navegador; nenhum dado sai para um servidor.
 */
@Injectable({ providedIn: 'root' })
export class BackupService {
  private readonly duplicatasService = inject(DuplicatasService);

  gerarJson(dados: Omit<BackupCompleto, 'versao'>): string {
    const backup: BackupCompleto = { versao: VERSAO_ATUAL, ...dados };
    return JSON.stringify(backup, null, 2);
  }

  /** Nome do arquivo com a data de hoje (aaaa-mm-dd), pra identificar quando cada backup foi feito. */
  nomeArquivo(data = new Date()): string {
    const aaaa = data.getFullYear();
    const mm = String(data.getMonth() + 1).padStart(2, '0');
    const dd = String(data.getDate()).padStart(2, '0');
    return `backup-categorizador-transacoes-${aaaa}-${mm}-${dd}.json`;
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

  /** Valida o conteúdo de um arquivo de backup antes de mostrar a prévia de restauração: precisa
   * ser JSON bem formado, ter versão de formato suportada e cada campo (transações, regras,
   * categorias, metas, preferências) precisa ter o formato esperado. Nunca lança -- qualquer
   * problema vira `erro` com mensagem clara, sem alterar nada do estado atual. */
  validar(conteudo: string): ResultadoValidacaoBackup {
    let bruto: unknown;
    try {
      bruto = JSON.parse(conteudo);
    } catch {
      return { ok: false, dados: null, erro: 'Arquivo não é um JSON válido.' };
    }
    if (typeof bruto !== 'object' || bruto === null || Array.isArray(bruto)) {
      return {
        ok: false,
        dados: null,
        erro: 'Formato de arquivo não reconhecido: esperado um objeto com "versao" e os dados do backup.',
      };
    }
    const { versao, transacoes, regras, categorias, metas, preferencias } = bruto as Record<string, unknown>;
    if (typeof versao !== 'number' || versao > VERSAO_ATUAL) {
      return {
        ok: false,
        dados: null,
        erro: `Este arquivo foi salvo por uma versão mais nova do categorizador (versão ${JSON.stringify(versao)}). Atualize o app antes de restaurar esta cópia.`,
      };
    }
    if (versao < VERSAO_MINIMA_SUPORTADA) {
      return { ok: false, dados: null, erro: `Versão do arquivo (${JSON.stringify(versao)}) não é suportada por esta versão do categorizador.` };
    }
    if (!Array.isArray(transacoes) || !transacoes.every(ehTransacaoValida)) {
      return { ok: false, dados: null, erro: 'Arquivo corrompido: "transacoes" ausente ou em formato inválido.' };
    }
    if (!Array.isArray(regras) || !regras.every(ehRegraValida)) {
      return { ok: false, dados: null, erro: 'Arquivo corrompido: "regras" ausente ou em formato inválido.' };
    }
    if (!Array.isArray(categorias) || !categorias.every(ehCategoriaValida)) {
      return { ok: false, dados: null, erro: 'Arquivo corrompido: "categorias" ausente ou em formato inválido.' };
    }
    if (!ehMetasValidas(metas)) {
      return { ok: false, dados: null, erro: 'Arquivo corrompido: "metas" ausente ou em formato inválido.' };
    }
    if (!ehPreferenciasValidas(preferencias)) {
      return { ok: false, dados: null, erro: 'Arquivo corrompido: "preferencias" ausente ou em formato inválido.' };
    }
    return { ok: true, dados: { versao, transacoes, regras, categorias, metas, preferencias }, erro: null };
  }

  /** Calcula o que vai entrar (e o que já havia) ao restaurar `backup` sobre `atual`, no modo
   * escolhido -- usado tanto pra prévia (antes de confirmar) quanto pro resultado final aplicado
   * após a confirmação. No modo "substituir", tudo do arquivo substitui o que já existe. No modo
   * "juntar", só acrescenta o que falta -- nada que já existe é duplicado ou sobrescrito. */
  planejarRestauracao(atual: DadosAtuaisBackup, backup: BackupCompleto, modo: ModoRestauracao): PlanoRestauracao {
    if (modo === 'substituir') {
      return {
        modo,
        transacoes: backup.transacoes,
        regras: backup.regras,
        categorias: backup.categorias,
        metas: backup.metas,
        preferencias: backup.preferencias,
        resumo: {
          totalTransacoesArquivo: backup.transacoes.length,
          transacoesNovas: backup.transacoes.length,
          transacoesJaExistiam: atual.transacoes.length,
          totalRegrasArquivo: backup.regras.length,
          regrasNovas: backup.regras.length,
          regrasJaExistiam: atual.regras.length,
          totalCategoriasArquivo: backup.categorias.length,
          categoriasNovas: backup.categorias.length,
          categoriasJaExistiam: atual.categorias.length,
          totalMetasArquivo: Object.keys(backup.metas).length,
          metasNovas: Object.keys(backup.metas).length,
          metasJaExistiam: Object.keys(atual.metas).length,
        },
      };
    }

    const repetidas = this.duplicatasService.detectarRepetidas(atual.transacoes, backup.transacoes);
    const transacoesNovas = backup.transacoes.filter((_, indice) => !repetidas[indice]);
    const transacoesFinal = [...atual.transacoes, ...transacoesNovas];

    const padroesAtuais = new Set(atual.regras.map((regra) => regra.padrao.trim().toLowerCase()));
    const regrasNovas = backup.regras.filter((regra) => !padroesAtuais.has(regra.padrao.trim().toLowerCase()));
    const regrasFinal = [...atual.regras, ...regrasNovas];

    const nomesAtuais = new Set(atual.categorias.map((categoria) => categoria.nome.trim().toLowerCase()));
    const categoriasNovas = backup.categorias.filter((categoria) => !nomesAtuais.has(categoria.nome.trim().toLowerCase()));
    const categoriasFinal = [...atual.categorias, ...categoriasNovas];

    const metasFinal = { ...backup.metas, ...atual.metas }; // atual vence: "cobre só o que falta".
    const metasNovas = Object.keys(backup.metas).filter((categoria) => !(categoria in atual.metas));

    return {
      modo,
      transacoes: transacoesFinal,
      regras: regrasFinal,
      categorias: categoriasFinal,
      metas: metasFinal,
      preferencias: null,
      resumo: {
        totalTransacoesArquivo: backup.transacoes.length,
        transacoesNovas: transacoesNovas.length,
        transacoesJaExistiam: backup.transacoes.length - transacoesNovas.length,
        totalRegrasArquivo: backup.regras.length,
        regrasNovas: regrasNovas.length,
        regrasJaExistiam: backup.regras.length - regrasNovas.length,
        totalCategoriasArquivo: backup.categorias.length,
        categoriasNovas: categoriasNovas.length,
        categoriasJaExistiam: backup.categorias.length - categoriasNovas.length,
        totalMetasArquivo: Object.keys(backup.metas).length,
        metasNovas: metasNovas.length,
        metasJaExistiam: Object.keys(backup.metas).length - metasNovas.length,
      },
    };
  }
}

function ehMetasValidas(valor: unknown): valor is Record<string, number> {
  if (typeof valor !== 'object' || valor === null || Array.isArray(valor)) {
    return false;
  }
  return Object.entries(valor as Record<string, unknown>).every(
    ([nome, meta]) => ehNomeCategoriaValido(nome) && typeof meta === 'number' && Number.isFinite(meta) && meta > 0,
  );
}

function ehPreferenciasValidas(valor: unknown): valor is PreferenciasBackup {
  if (typeof valor !== 'object' || valor === null || Array.isArray(valor)) {
    return false;
  }
  const { filtroMes, tema } = valor as Record<string, unknown>;
  return typeof filtroMes === 'string' && (tema === 'claro' || tema === 'escuro');
}
