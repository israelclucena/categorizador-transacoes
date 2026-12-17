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
}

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

/** Aceita ponto decimal (23.50) ou vírgula decimal com milhar opcional (1.234,56 / -23,50). */
function normalizarNumero(texto: string): number {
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
   * Detecta separador (`,`/`;`) e mapeamento de colunas pelo cabeçalho.
   * Retorna null se o arquivo estiver vazio ou faltar colunas obrigatórias
   * (data + descrição + (valor OU débito/crédito)).
   */
  detectarFormato(conteudo: string): FormatoDetectado | null {
    const linhas = this.linhas(conteudo);
    if (linhas.length === 0) {
      return null;
    }
    const cabecalho = linhas[0];
    const separador: ',' | ';' = cabecalho.includes(';') ? ';' : ',';
    const nomesColunas = cabecalho.split(separador).map((nome) => nome.trim());

    const colunas: ColunaDetectada[] = [];
    nomesColunas.forEach((nome, indice) => {
      const campo = mapearCampo(nome);
      if (campo) {
        colunas.push({ indice, nome, campo });
      }
    });

    const temData = colunas.some((coluna) => coluna.campo === 'data');
    const temDescricao = colunas.some((coluna) => coluna.campo === 'descricao');
    const temValor = colunas.some((coluna) => coluna.campo === 'valor');
    const temDebitoCredito =
      colunas.some((coluna) => coluna.campo === 'debito') &&
      colunas.some((coluna) => coluna.campo === 'credito');

    if (!temData || !temDescricao || !(temValor || temDebitoCredito)) {
      return null;
    }

    return { separador, colunas };
  }

  /** Espera cabeçalho com colunas reconhecíveis (ver detectarFormato). Linhas inválidas são descartadas. */
  parse(conteudo: string): LinhaCsv[] {
    const formato = this.detectarFormato(conteudo);
    if (!formato) {
      return [];
    }
    const [, ...resto] = this.linhas(conteudo);
    return resto
      .map((linha) => this.parseLinha(linha, formato))
      .filter((linha): linha is LinhaCsv => linha !== null);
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
