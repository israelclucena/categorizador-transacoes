import { Injectable, inject } from '@angular/core';
import { Transacao } from '../models/transaction';
import { RegraCategorizacao } from '../models/rule';
import { CategoriaItem } from '../models/category';
import { Tema } from './tema.service';
import { regraSemAspas, transacaoSemAspas } from './aspas';
import { contarSituacoes, DuplicatasService } from './duplicatas.service';
import { ehCategoriaValida, ehNomeCategoriaValido, ehRegraValida, ehTransacaoValida } from './persistence.service';

/** Versão do formato do arquivo de backup completo. Incrementar só quando o formato mudar de um
 * jeito incompatível (campo novo obrigatório, mudança de forma). Versões entre
 * `VERSAO_MINIMA_SUPORTADA` e `VERSAO_ATUAL` continuam sendo aceitas. */
const VERSAO_ATUAL = 1;
const VERSAO_MINIMA_SUPORTADA = 1;

export interface PreferenciasBackup {
  filtroMes: string;
  tema: Tema;
  /** Orçamento mensal total definido pelo usuário; null quando não há um definido. */
  orcamentoMensal: number | null;
}

export interface BackupCompleto {
  versao: number;
  transacoes: Transacao[];
  regras: RegraCategorizacao[];
  categorias: CategoriaItem[];
  metas: Record<string, number>;
  preferencias: PreferenciasBackup;
  /** Cobranças marcadas como "Não é recorrente". Ausente em cópias feitas antes de o campo existir. */
  recorrentesDispensadas?: string[];
}

/** Dados atuais do navegador no momento de restaurar, usados para calcular o que já existia e o
 * que o arquivo de backup acrescenta. */
export interface DadosAtuaisBackup {
  transacoes: Transacao[];
  regras: RegraCategorizacao[];
  categorias: CategoriaItem[];
  metas: Record<string, number>;
  orcamentoMensal?: number | null;
  recorrentesDispensadas?: string[];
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
  /** Só no modo "juntar": pode ser que já existam, sem certeza (ver `DuplicatasService.classificar`). */
  transacoesParecidas: number;
  totalRegrasArquivo: number;
  regrasNovas: number;
  regrasJaExistiam: number;
  totalCategoriasArquivo: number;
  categoriasNovas: number;
  categoriasJaExistiam: number;
  totalMetasArquivo: number;
  metasNovas: number;
  metasJaExistiam: number;
  /** Só no modo "juntar": o orçamento da cópia entra, ou fica o atual, que era outro. */
  orcamento: 'entra' | 'mantem-atual' | null;
  /** Só no modo "juntar": categorias da cópia que aqui têm outro nome, porque foram renomeadas. */
  categoriasRenomeadas: { naCopia: string; atual: string }[];
}

export interface PlanoRestauracao {
  modo: ModoRestauracao;
  /** As parecidas ficaram de fora de `transacoes`. */
  pularParecidas: boolean;
  transacoes: Transacao[];
  regras: RegraCategorizacao[];
  categorias: CategoriaItem[];
  metas: Record<string, number>;
  /** Null no modo "juntar": mês do filtro e tema são valores únicos, não listas -- não há o que
   * "juntar" neles, então ficam como estão e só mudam no modo "substituir". */
  preferencias: PreferenciasBackup | null;
  /** Só no modo "juntar": orçamento da cópia a adotar porque não há um definido; null = não mexer. */
  orcamentoMensal: number | null;
  /** Lista final de recorrentes dispensadas; null quando a cópia não a traz (não mexer). */
  recorrentesDispensadas: string[] | null;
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
    const { versao, transacoes, regras, categorias, metas, preferencias, recorrentesDispensadas } = bruto as Record<string, unknown>;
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
    if (recorrentesDispensadas === undefined) {
      // Cópia de uma versão anterior: pode trazer as aspas do extrato no meio do texto.
      return {
        ok: true,
        dados: { versao, transacoes: transacoes.map(transacaoSemAspas), regras: regras.map(regraSemAspas), categorias, metas, preferencias },
        erro: null,
      };
    }
    if (!Array.isArray(recorrentesDispensadas) || !recorrentesDispensadas.every(ehNomeCategoriaValido)) {
      return { ok: false, dados: null, erro: 'Arquivo corrompido: "recorrentesDispensadas" em formato inválido.' };
    }
    return { ok: true, dados: { versao, transacoes, regras, categorias, metas, preferencias, recorrentesDispensadas }, erro: null };
  }

  /** Calcula o que vai entrar (e o que já havia) ao restaurar `backup` sobre `atual`, no modo
   * escolhido -- usado tanto pra prévia (antes de confirmar) quanto pro resultado final aplicado
   * após a confirmação. No modo "substituir", tudo do arquivo substitui o que já existe. No modo
   * "juntar", só acrescenta o que falta -- nada que já existe é duplicado ou sobrescrito. As transações
   * passam pela mesma classificação da importação: `pularParecidas` é a escolha da pessoa e, enquanto
   * ela não escolhe (null), vale o mesmo começo da prévia de importação. */
  planejarRestauracao(
    atual: DadosAtuaisBackup,
    backup: BackupCompleto,
    modo: ModoRestauracao,
    pularParecidas: boolean | null = null,
  ): PlanoRestauracao {
    if (modo === 'substituir') {
      return {
        modo,
        pularParecidas: false,
        transacoes: backup.transacoes,
        regras: backup.regras,
        categorias: backup.categorias,
        metas: backup.metas,
        preferencias: backup.preferencias,
        recorrentesDispensadas: backup.recorrentesDispensadas ?? null,
        orcamentoMensal: null,
        resumo: {
          totalTransacoesArquivo: backup.transacoes.length,
          transacoesNovas: backup.transacoes.length,
          transacoesJaExistiam: atual.transacoes.length,
          transacoesParecidas: 0,
          totalRegrasArquivo: backup.regras.length,
          regrasNovas: backup.regras.length,
          regrasJaExistiam: atual.regras.length,
          totalCategoriasArquivo: backup.categorias.length,
          categoriasNovas: backup.categorias.length,
          categoriasJaExistiam: atual.categorias.length,
          totalMetasArquivo: Object.keys(backup.metas).length,
          metasNovas: Object.keys(backup.metas).length,
          metasJaExistiam: Object.keys(atual.metas).length,
          orcamento: null,
          categoriasRenomeadas: [],
        },
      };
    }

    const nomes = nomesAtuaisDasCategorias(atual.categorias, backup.categorias);
    const nomeAtual = (nome: string) => nomes.get(nome) ?? nome;
    const comNomeAtual = <T extends { categoria: string }>(item: T): T => ({ ...item, categoria: nomeAtual(item.categoria) });

    const situacoes = this.duplicatasService.classificar(atual.transacoes, backup.transacoes);
    const { totalRepetidas, totalParecidas } = contarSituacoes(situacoes);
    const semParecidas = pularParecidas ?? this.duplicatasService.pareceMesmoExtrato(atual.transacoes, backup.transacoes, situacoes);
    const transacoesNovas = backup.transacoes
      .filter((_, indice) => situacoes[indice] === 'nova' || (situacoes[indice] === 'parecida' && !semParecidas))
      .map(comNomeAtual)
      .map((transacao) => (transacao.partes ? { ...transacao, partes: transacao.partes.map(comNomeAtual) } : transacao));
    const transacoesFinal = [...atual.transacoes, ...transacoesNovas];

    const idsDeRegras = new Set(atual.regras.map((regra) => regra.id));
    const padroesAtuais = new Set(atual.regras.map((regra) => regra.padrao.trim().toLowerCase()));
    const regrasNovas = backup.regras
      .filter((regra) => !padroesAtuais.has(regra.padrao.trim().toLowerCase()))
      .map(comNomeAtual)
      // Regra com o texto editado depois da cópia: as duas ficam, cada uma com o seu id.
      .map((regra) => (idsDeRegras.has(regra.id) ? { ...regra, id: `${regra.id}-copia-${Math.random().toString(36).slice(2, 8)}` } : regra));
    const regrasFinal = [...atual.regras, ...regrasNovas];

    const categoriasNovas = backup.categorias.filter((categoria) => !nomes.has(categoria.nome));
    const categoriasFinal = [...atual.categorias, ...categoriasNovas];

    const metasDaCopia = Object.fromEntries(Object.entries(backup.metas).map(([categoria, meta]) => [nomeAtual(categoria), meta]));
    const metasFinal = { ...metasDaCopia, ...atual.metas }; // atual vence: "cobre só o que falta".
    const metasNovas = Object.keys(metasDaCopia).filter((categoria) => !(categoria in atual.metas));

    const orcamentoAtual = atual.orcamentoMensal ?? null;
    const orcamentoDaCopia = backup.preferencias.orcamentoMensal ?? null;
    const orcamentoEntra = orcamentoDaCopia !== null && orcamentoAtual === null;
    const orcamentoDiverge = orcamentoDaCopia !== null && !orcamentoEntra && orcamentoDaCopia !== orcamentoAtual;

    return {
      modo,
      pularParecidas: semParecidas,
      transacoes: transacoesFinal,
      regras: regrasFinal,
      categorias: categoriasFinal,
      metas: metasFinal,
      preferencias: null,
      orcamentoMensal: orcamentoEntra ? orcamentoDaCopia : null,
      recorrentesDispensadas: backup.recorrentesDispensadas
        ? [...new Set([...(atual.recorrentesDispensadas ?? []), ...backup.recorrentesDispensadas])]
        : null,
      resumo: {
        totalTransacoesArquivo: backup.transacoes.length,
        transacoesNovas: transacoesNovas.length,
        transacoesJaExistiam: totalRepetidas,
        transacoesParecidas: totalParecidas,
        totalRegrasArquivo: backup.regras.length,
        regrasNovas: regrasNovas.length,
        regrasJaExistiam: backup.regras.length - regrasNovas.length,
        totalCategoriasArquivo: backup.categorias.length,
        categoriasNovas: categoriasNovas.length,
        categoriasJaExistiam: backup.categorias.length - categoriasNovas.length,
        totalMetasArquivo: Object.keys(backup.metas).length,
        metasNovas: metasNovas.length,
        metasJaExistiam: Object.keys(backup.metas).length - metasNovas.length,
        orcamento: orcamentoEntra ? 'entra' : orcamentoDiverge ? 'mantem-atual' : null,
        categoriasRenomeadas: [...nomes]
          .filter(([naCopia, atual]) => naCopia.trim().toLowerCase() !== atual.trim().toLowerCase())
          .map(([naCopia, atual]) => ({ naCopia, atual })),
      },
    };
  }
}

/** Nome que cada categoria da cópia tem hoje: a de mesmo nome ou, se foi renomeada depois da cópia (ou
 * antes, no outro aparelho), a de mesmo id. Quem não está no mapa é categoria nova. */
function nomesAtuaisDasCategorias(atuais: CategoriaItem[], daCopia: CategoriaItem[]): Map<string, string> {
  const normalizar = (nome: string) => nome.trim().toLowerCase();
  const porNome = new Map(atuais.map(({ nome }) => [normalizar(nome), nome]));
  const porId = new Map(atuais.map(({ id, nome }) => [id, nome]));
  return new Map(
    daCopia.flatMap(({ id, nome }) => {
      const atual = porNome.get(normalizar(nome)) ?? porId.get(id);
      return atual === undefined ? [] : [[nome, atual] as const];
    }),
  );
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
  const { filtroMes, tema, orcamentoMensal } = valor as Record<string, unknown>;
  // orcamentoMensal é opcional: arquivos salvos antes dele existir não têm essa chave
  // (undefined) -- tratado igual a null ("sem orçamento"), não como arquivo corrompido.
  return (
    typeof filtroMes === 'string' &&
    (tema === 'claro' || tema === 'escuro') &&
    (orcamentoMensal === undefined ||
      orcamentoMensal === null ||
      (typeof orcamentoMensal === 'number' && Number.isFinite(orcamentoMensal) && orcamentoMensal > 0))
  );
}
