import { Injectable } from '@angular/core';

export interface LinhaCsv {
  data: string;
  descricao: string;
  valor: number;
}

export type CampoCsv = 'data' | 'descricao' | 'valor' | 'debito' | 'credito';

export interface ColunaDetectada {
  indice: number;
  nome: string;
  campo: CampoCsv;
}

export interface FormatoDetectado {
  separador: ',' | ';';
  colunas: ColunaDetectada[];
  /** Índice da linha de cabeçalho dentro do arquivo (0 = primeira linha). Extratos de banco às
   * vezes têm linhas de preâmbulo (nome do banco, período, saldo) antes da tabela de verdade. */
  indiceCabecalho: number;
}

interface CabecalhoCandidato {
  indice: number;
  separador: ',' | ';';
  colunas: ColunaDetectada[];
}

const ROTULO_CAMPO_FALTANDO: Record<CampoCsv, string> = {
  data: 'data',
  descricao: 'descrição',
  valor: 'valor',
  debito: 'débito',
  credito: 'crédito',
};

const ALIASES_CAMPO: Record<CampoCsv, string[]> = {
  data: ['data', 'date'],
  descricao: ['descricao', 'historico', 'description', 'details', 'lancamento'],
  valor: ['valor', 'amount', 'value'],
  debito: ['debito', 'debit', 'saida'],
  credito: ['credito', 'credit', 'entrada'],
};

function normalizarNomeColuna(nome: string): string {
  return nome
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');
}

function mapearCampo(nomeColuna: string): CampoCsv | null {
  const normalizado = normalizarNomeColuna(nomeColuna);
  for (const [campo, aliases] of Object.entries(ALIASES_CAMPO) as [CampoCsv, string[]][]) {
    if (aliases.includes(normalizado)) {
      return campo;
    }
  }
  return null;
}

/** dd/mm/aaaa ou aaaa-mm-dd -> normaliza sempre para aaaa-mm-dd. null se não reconhecer. */
function normalizarData(texto: string): string | null {
  const valor = texto.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(valor)) {
    return valor;
  }
  const br = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(valor);
  if (br) {
    const [, dia, mes, ano] = br;
    return `${ano}-${mes}-${dia}`;
  }
  return null;
}

/** Aceita ponto decimal (23.50) ou vírgula decimal com milhar opcional (1.234,56 / -23,50).
 * Exportado porque o parser de OFX reaproveita a mesma regra para TRNAMT (a maioria dos
 * extratos usa ponto, mas alguns exportam com vírgula fora do padrão da especificação). */
export function normalizarNumero(texto: string): number {
  const valor = texto.trim();
  if (valor === '') {
    return 0;
  }
  if (valor.includes(',')) {
    return Number(valor.replace(/\./g, '').replace(',', '.'));
  }
  return Number(valor);
}

@Injectable({ providedIn: 'root' })
export class CsvParserService {
  /**
   * Detecta separador (`,`/`;`) e mapeamento de colunas, procurando a linha de cabeçalho dentro
   * das primeiras linhas do arquivo (tolera linhas de preâmbulo antes da tabela — ver
   * `candidatosCabecalho`). Retorna null se o arquivo estiver vazio ou nenhuma linha tiver as
   * colunas obrigatórias (data + descrição + (valor OU débito/crédito)).
   */
  detectarFormato(conteudo: string): FormatoDetectado | null {
    const linhas = this.linhas(conteudo);
    if (linhas.length === 0) {
      return null;
    }
    const cabecalho = this.candidatosCabecalho(linhas).find((candidato) =>
      this.satisfazObrigatorios(candidato.colunas),
    );
    if (!cabecalho) {
      return null;
    }
    return { separador: cabecalho.separador, colunas: cabecalho.colunas, indiceCabecalho: cabecalho.indice };
  }

  /** Quando `detectarFormato` não reconhece o CSV, nomeia qual(is) coluna(s) obrigatória(s)
   * faltou(aram) — usa a linha candidata a cabeçalho que reconheceu mais colunas (a mais
   * provável de ser a tabela de verdade), para a mensagem de erro ser acionável. */
  diagnosticarColunasFaltando(conteudo: string): string[] {
    const linhas = this.linhas(conteudo);
    if (linhas.length === 0) {
      return ['o arquivo está vazio'];
    }
    const candidatos = this.candidatosCabecalho(linhas);
    const melhor = candidatos.reduce(
      (atual, proximo) => (proximo.colunas.length > atual.colunas.length ? proximo : atual),
      candidatos[0],
    );
    const campos = new Set(melhor.colunas.map((coluna) => coluna.campo));
    const faltando: string[] = [];
    if (!campos.has('data')) {
      faltando.push(ROTULO_CAMPO_FALTANDO.data);
    }
    if (!campos.has('descricao')) {
      faltando.push(ROTULO_CAMPO_FALTANDO.descricao);
    }
    const temValor = campos.has('valor');
    const temDebito = campos.has('debito');
    const temCredito = campos.has('credito');
    if (!temValor && !(temDebito && temCredito)) {
      if (temDebito && !temCredito) {
        faltando.push(`${ROTULO_CAMPO_FALTANDO.credito} (achei débito, mas falta a coluna de crédito)`);
      } else if (temCredito && !temDebito) {
        faltando.push(`${ROTULO_CAMPO_FALTANDO.debito} (achei crédito, mas falta a coluna de débito)`);
      } else {
        faltando.push('valor (ou débito e crédito separados)');
      }
    }
    return faltando;
  }

  /** Decodifica o conteúdo bruto do arquivo como texto: tenta UTF-8 primeiro; se aparecer o
   * caractere de substituição (U+FFFD), o arquivo não era UTF-8 válido — comum em extratos
   * exportados em Latin-1/Windows-1252 por sistemas de banco mais antigos — e decodifica de
   * novo como ISO-8859-1. */
  decodificarConteudo(buffer: ArrayBuffer): string {
    const utf8 = new TextDecoder('utf-8').decode(buffer);
    if (!utf8.includes('�')) {
      return utf8;
    }
    return new TextDecoder('iso-8859-1').decode(buffer);
  }

  /** Espera cabeçalho com colunas reconhecíveis (ver detectarFormato). Linhas inválidas são descartadas. */
  parse(conteudo: string): LinhaCsv[] {
    const formato = this.detectarFormato(conteudo);
    if (!formato) {
      return [];
    }
    const resto = this.linhas(conteudo).slice(formato.indiceCabecalho + 1);
    return resto
      .map((linha) => this.parseLinha(linha, formato))
      .filter((linha): linha is LinhaCsv => linha !== null);
  }

  /** Considera só as primeiras linhas como possível cabeçalho (preâmbulo típico de extrato de
   * banco tem poucas linhas — nome do banco, período, saldo — nunca dezenas). */
  private candidatosCabecalho(linhas: string[]): CabecalhoCandidato[] {
    const limite = Math.min(linhas.length, 10);
    const candidatos: CabecalhoCandidato[] = [];
    for (let indice = 0; indice < limite; indice++) {
      const linha = linhas[indice];
      const separador: ',' | ';' = linha.includes(';') ? ';' : ',';
      const nomesColunas = linha.split(separador).map((nome) => nome.trim());
      const colunas: ColunaDetectada[] = [];
      nomesColunas.forEach((nome, idx) => {
        const campo = mapearCampo(nome);
        if (campo) {
          colunas.push({ indice: idx, nome, campo });
        }
      });
      candidatos.push({ indice, separador, colunas });
    }
    return candidatos;
  }

  private satisfazObrigatorios(colunas: ColunaDetectada[]): boolean {
    const campos = new Set(colunas.map((coluna) => coluna.campo));
    const temData = campos.has('data');
    const temDescricao = campos.has('descricao');
    const temValor = campos.has('valor');
    const temDebitoCredito = campos.has('debito') && campos.has('credito');
    return temData && temDescricao && (temValor || temDebitoCredito);
  }

  private linhas(conteudo: string): string[] {
    return conteudo
      .split(/\r?\n/)
      .map((linha) => linha.trim())
      .filter((linha) => linha.length > 0);
  }

  private parseLinha(linha: string, formato: FormatoDetectado): LinhaCsv | null {
    const campos = linha.split(formato.separador).map((campo) => campo.trim());

    const colunaData = formato.colunas.find((coluna) => coluna.campo === 'data')!;
    const colunaDescricao = formato.colunas.find((coluna) => coluna.campo === 'descricao')!;
    const colunaValor = formato.colunas.find((coluna) => coluna.campo === 'valor');
    const colunaDebito = formato.colunas.find((coluna) => coluna.campo === 'debito');
    const colunaCredito = formato.colunas.find((coluna) => coluna.campo === 'credito');

    const maiorIndiceNecessario = Math.max(
      colunaData.indice,
      colunaDescricao.indice,
      colunaValor?.indice ?? 0,
      colunaDebito?.indice ?? 0,
      colunaCredito?.indice ?? 0,
    );
    if (campos.length <= maiorIndiceNecessario) {
      return null;
    }

    const data = normalizarData(campos[colunaData.indice]);
    const descricao = campos[colunaDescricao.indice];
    if (!data || !descricao) {
      return null;
    }

    let valor: number;
    if (colunaValor) {
      valor = normalizarNumero(campos[colunaValor.indice]);
    } else {
      const debito = normalizarNumero(campos[colunaDebito!.indice]);
      const credito = normalizarNumero(campos[colunaCredito!.indice]);
      valor = credito - debito;
    }

    if (Number.isNaN(valor)) {
      return null;
    }
    return { data, descricao, valor };
  }
}
