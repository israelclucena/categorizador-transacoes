import { Injectable } from '@angular/core';
import { t } from '../idioma/idioma';
import { RegistroCsv, SeparadorCsv, lerRegistros } from './csv-registros';
import {
  FormatoNumerico,
  Lido,
  DatasLidas,
  OrdemDaData,
  analisarDatas,
  detectarFormatoNumerico,
  lerData,
  lerValor,
  pareceNumero,
} from './csv-valores';
import { ehLinhaDeSaldo } from './linha-de-saldo';
import { linhaIgnorada } from './linhas-ignoradas';
import { tirarAspasDeCampo } from './aspas';
import { CABECALHO_EXPORTACAO, CABECALHOS_EXPORTACAO_ANTIGOS, PREFIXO_IDENTIFICADOR, desprotegerTexto } from './export.service';

export interface LinhaCsv {
  data: string;
  descricao: string;
  valor: number;
  /** Só em arquivo exportado pelo app: identificador da transação de onde a linha saiu. As partes
   * de uma transação dividida trazem o mesmo. */
  identificadorOriginal?: string;
}

/** Linha do arquivo que não virou transação, e por quê. */
export interface LinhaIgnorada {
  /** Número da linha no arquivo, contando a partir de 1 e incluindo cabeçalho e linhas em branco. */
  linha: number;
  motivo: string;
}

export interface LeituraCsv {
  linhas: LinhaCsv[];
  ignoradas: LinhaIgnorada[];
  /** null quando as datas não deixam dúvida (aaaa-mm-dd). */
  datas: DatasLidas | null;
}

type CampoDaLinha = 'data' | 'descricao' | 'valor' | 'debito' | 'credito';
/** 'tipo' é a coluna que diz se o valor é débito (D) ou crédito (C); só aparece quando o arquivo tem uma. */
export type CampoCsv = CampoDaLinha | 'tipo';

export interface ColunaDetectada {
  indice: number;
  nome: string;
  campo: CampoCsv;
}

export interface FormatoDetectado {
  separador: SeparadorCsv;
  colunas: ColunaDetectada[];
  /** Índice do cabeçalho entre as linhas com conteúdo do arquivo (0 = primeira). Extratos de banco às
   * vezes têm linhas de preâmbulo (nome do banco, período, saldo) antes da tabela de verdade. */
  indiceCabecalho: number;
}

interface CabecalhoCandidato {
  indice: number;
  linha: number;
  separador: SeparadorCsv;
  nomes: string[];
}

/** Onde está cada campo e o que as colunas inteiras revelam sobre como ler cada célula. */
interface ContextoLeitura {
  data: number;
  descricao: number;
  dinheiro: { valor: number } | { debito: number; credito: number };
  /** Quantidade de colunas até a última que tem nome no cabeçalho. */
  largura: number;
  separador: SeparadorCsv;
  /** Arquivo exportado pelo próprio app: texto protegido contra fórmula e identificador no fim. */
  exportado: boolean;
  ordemData: OrdemDaData;
  datas: ReturnType<typeof analisarDatas>;
  numeros: FormatoNumerico;
  /** Alguns bancos já trazem o débito com sinal de menos. Com os dois sinais na mesma coluna, o
   * negativo pode ser estorno ou despesa. */
  sinalDebito: 'positivo' | 'negativo' | 'misturado';
  /** Coluna que diz se o valor é débito ou crédito; -1 quando o arquivo não tem. */
  tipo: number;
  /** De onde vem o sinal de cada valor: do próprio número ou da coluna `tipo`. */
  sinalVemDoTipo: boolean;
  /** O arquivo marca o crédito e deixa o débito sem marca. */
  soMarcaCredito: boolean;
  /** Colunas de dinheiro cuja vizinha traz mesmo um número pequeno (parcela, por exemplo). */
  comNumeroAoLado: Set<number>;
  /** Arquivo exportado por uma versão que deixava as aspas do extrato na descrição. */
  exportadoComAspas: boolean;
}

const ALIASES_CAMPO: Record<CampoDaLinha, string[]> = {
  data: ['data', 'date'],
  descricao: ['descricao', 'historico', 'description', 'details', 'lancamento'],
  valor: ['valor', 'amount', 'value'],
  debito: ['debito', 'debit', 'saida'],
  credito: ['credito', 'credit', 'entrada'],
};

/** Outros nomes que bancos usam, já sem acento, pontuação e o que vem entre parênteses. Só valem
 * quando os nomes de `ALIASES_CAMPO` não bastam. Quando duas colunas servem para o mesmo campo,
 * ganha a que aparece antes nesta lista. */
const OUTROS_ALIASES_CAMPO: Record<CampoDaLinha, string[]> = {
  data: [
    'data mov',
    'data movimento',
    'data do movimento',
    'data movimentacao',
    'data da movimentacao',
    'data transacao',
    'data da transacao',
    'data operacao',
    'data da operacao',
    'data lancamento',
    'data do lancamento',
    'data compra',
    'data da compra',
    'data de compra',
    'transaction date',
    'booking date',
    'posting date',
    'data valor',
  ],
  descricao: [
    'title',
    'titulo',
    'descritivo',
    'descricao do movimento',
    'descricao da operacao',
    'descricao da transacao',
    'descricao do lancamento',
    'detalhes',
    'estabelecimento',
    'merchant',
    'payee',
    'memo',
  ],
  valor: [
    'montante',
    'importancia',
    'quantia',
    'valor da transacao',
    'valor transacao',
    'valor do lancamento',
    'valor do movimento',
    'transaction amount',
  ],
  debito: ['debitos', 'valor debito', 'saidas', 'debit amount', 'paid out', 'money out'],
  credito: ['creditos', 'valor credito', 'entradas', 'credit amount', 'paid in', 'money in'],
};

/** Nomes da coluna que diz se o valor é débito ou crédito. Só conta se as células confirmarem: "Tipo"
 * também costuma trazer "Pix" ou "Compra". */
const ALIASES_TIPO =
  /^(?:tipo(?: (?:de |da |do )?(?:lancamento|movimento|movimentacao|transacao|operacao|valor))?|d c|c d|dc|deb cred|cred deb|debito credito|credito debito|natureza|sinal|type|transaction type|debit credit|credit debit|dr cr)$/;

/** Colunas que trazem número pequeno por natureza, e não os centavos de um valor partido pela vírgula. */
const NOME_DE_NUMERO_PEQUENO = /^(?:parcelas?|qtd|quantidade|dia|mes)(?: |$)/;

const TEM_CENTAVOS = /[.,]\d{1,2}\D*$/;
const ATE_DOIS_DIGITOS = /^\d{1,2}$/;

function lerTipo(texto = ''): 'debito' | 'credito' | null {
  const tipo = normalizarNomeColuna(texto).replace(/\.$/, '');
  const conta = '(?: (?:em|na|da|de) conta(?: corrente)?)?';
  if (new RegExp(`^(?:-|d|dr|deb|(?:debitos?|debit|saidas?|despesas?)${conta})$`).test(tipo)) {
    return 'debito';
  }
  return new RegExp(`^(?:\\+|c|cr|cred|(?:creditos?|credit|entradas?|receitas?|recebimentos?)${conta})$`).test(tipo) ? 'credito' : null;
}

/** "Débito automático", "Compra no débito", "Pagamento": o texto fala de saída, mas de um jeito que não
 * dá certeza do sinal (há "Estorno de débito" e "Pagamento recebido"). */
function falaDeSaida(texto = ''): boolean {
  return /\b(?:deb|debitos?|debit|saidas?|despesas?|pagamentos?)\b/.test(normalizarNomeColuna(texto));
}

function normalizarNomeColuna(nome: string): string {
  return nome
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

/** "Crédito (R$)" -> "credito"; "Data mov." -> "data mov". */
function simplificarNomeColuna(nome: string): string {
  return normalizarNomeColuna(nome)
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/ (?:em )?(?:r|eur|brl)$/, '');
}

const CAMPOS = Object.keys(ALIASES_CAMPO) as CampoDaLinha[];

function mapearColunas(nomes: string[]): ColunaDetectada[] {
  const colunas: ColunaDetectada[] = [];
  nomes.forEach((nome, indice) => {
    const campo = CAMPOS.find((item) => ALIASES_CAMPO[item].includes(normalizarNomeColuna(nome)));
    if (campo) {
      colunas.push({ indice, nome, campo });
    }
  });
  return colunas;
}

interface ColunasPorNomeAproximado {
  colunas: ColunaDetectada[];
  /** Campos de dinheiro com mais de uma coluna igualmente boa ("Valor (US$)" e "Valor (R$)").
   * Não entram em `colunas`: escolher uma delas seria adivinhar. */
  duvidosos: ColunaDetectada[][];
}

function mapearColunasPorNomeAproximado(nomes: string[]): ColunasPorNomeAproximado {
  const colunas: ColunaDetectada[] = [];
  const duvidosos: ColunaDetectada[][] = [];
  const simplificados = nomes.map(simplificarNomeColuna);
  for (const campo of CAMPOS) {
    const aliases = [...ALIASES_CAMPO[campo], ...OUTROS_ALIASES_CAMPO[campo]];
    const alias = aliases.find((item) => simplificados.includes(item));
    const candidatas = nomes
      .map((nome, indice) => ({ indice, nome, campo }))
      .filter(({ indice }) => alias !== undefined && simplificados[indice] === alias);
    if (candidatas.length > 1 && campo !== 'data' && campo !== 'descricao') {
      duvidosos.push(candidatas);
    } else if (candidatas.length > 0) {
      colunas.push(candidatas[0]);
    }
  }
  return { colunas: colunas.sort((a, b) => a.indice - b.indice), duvidosos };
}

/** Pela marca do começo ou, sem ela, pelos zeros: em UTF-16, toda letra comum tem um byte zero, sempre do
 * mesmo lado. */
function detectarUtf16(bytes: Uint8Array): 'utf-16le' | 'utf-16be' | null {
  const [primeiro, segundo] = bytes;
  if ((primeiro === 0xff && segundo === 0xfe) || (primeiro === 0xfe && segundo === 0xff)) {
    return primeiro === 0xff ? 'utf-16le' : 'utf-16be';
  }
  const inicio = [...bytes.subarray(0, 200)];
  const zeros = (lado: 0 | 1) => inicio.filter((byte, indice) => byte === 0 && indice % 2 === lado).length;
  const minimo = inicio.length / 4;
  return zeros(1) > minimo ? 'utf-16le' : zeros(0) > minimo ? 'utf-16be' : null;
}

@Injectable({ providedIn: 'root' })
export class CsvParserService {
  /**
   * Detecta separador (`,`, `;` ou tabulação) e mapeamento de colunas, procurando a linha de cabeçalho dentro
   * das primeiras linhas do arquivo (tolera linhas de preâmbulo antes da tabela, ver
   * `candidatosCabecalho`). Retorna null se o arquivo estiver vazio ou nenhuma linha tiver as
   * colunas obrigatórias (data + descrição + (valor OU débito/crédito)).
   */
  detectarFormato(conteudo: string): FormatoDetectado | null {
    const candidatos = this.candidatosCabecalho(conteudo);
    const mapeamentos = [
      mapearColunas,
      (nomes: string[]) => mapearColunasPorNomeAproximado(nomes).colunas,
    ];
    for (const mapear of mapeamentos) {
      for (const { indice, separador, nomes } of candidatos) {
        const colunas = mapear(nomes);
        if (this.satisfazObrigatorios(colunas)) {
          const tipo = this.colunaTipo(conteudo, separador, indice, nomes, colunas);
          return { separador, colunas: tipo ? [...colunas, tipo].sort((a, b) => a.indice - b.indice) : colunas, indiceCabecalho: indice };
        }
      }
    }
    return null;
  }

  /** Coluna de débito/crédito que acompanha uma coluna única de valor. */
  private colunaTipo(
    conteudo: string,
    separador: SeparadorCsv,
    indiceCabecalho: number,
    nomes: string[],
    colunas: ColunaDetectada[],
  ): ColunaDetectada | null {
    const candidatas = nomes
      .map((nome, indice) => ({ indice, nome, campo: 'tipo' as const }))
      .filter(({ nome }) => ALIASES_TIPO.test(simplificarNomeColuna(nome)));
    if (candidatas.length === 0 || !colunas.some(({ campo }) => campo === 'valor')) {
      return null;
    }
    const dados = lerRegistros(conteudo, separador).slice(indiceCabecalho + 1);
    const algumTipo = (serve: (texto?: string) => boolean) =>
      candidatas.find(({ indice }) => dados.some(({ campos }) => serve(campos[indice])));
    const valor = colunas.find(({ campo }) => campo === 'valor')!.indice;
    const temNegativo = dados.some(({ campos }) => /[-−–(]/.test(campos[valor] ?? ''));
    // Sem nenhum valor negativo no arquivo, um tipo que fala de saída já põe em dúvida o que é receita.
    return algumTipo((texto) => lerTipo(texto) !== null) ?? (temNegativo ? null : algumTipo(falaDeSaida)) ?? null;
  }

  /** Quando `detectarFormato` não reconhece o CSV, nomeia qual(is) coluna(s) obrigatória(s)
   * faltou(aram). Usa a linha candidata a cabeçalho que reconheceu mais colunas (a mais
   * provável de ser a tabela de verdade), para a mensagem de erro ser acionável. */
  diagnosticarColunasFaltando(conteudo: string): string[] {
    const candidatos = this.candidatosCabecalho(conteudo);
    const textos = t().importacao.faltando;
    if (candidatos.length === 0) {
      return [textos.arquivoVazio];
    }
    const { colunas, duvidosos } = candidatos
      .map(({ nomes }) => mapearColunasPorNomeAproximado(nomes))
      .reduce((atual, proximo) =>
        proximo.colunas.length > atual.colunas.length ? proximo : atual,
      );
    const campos = new Set(colunas.map((coluna) => coluna.campo));
    const faltando: string[] = [];
    if (!campos.has('data')) {
      faltando.push(textos.data);
    }
    if (!campos.has('descricao')) {
      faltando.push(textos.descricao);
    }
    const temDebito = campos.has('debito');
    const temCredito = campos.has('credito');
    if (campos.has('valor') || (temDebito && temCredito)) {
      return faltando;
    }
    if (duvidosos.length > 0) {
      const nomes = duvidosos[0].map((coluna) => coluna.nome);
      faltando.push(textos.duvidoso(textos[duvidosos[0][0].campo as CampoDaLinha], nomes));
    } else if (temDebito) {
      faltando.push(textos.semCredito);
    } else if (temCredito) {
      faltando.push(textos.semDebito);
    } else {
      faltando.push(textos.valorOuDebitoECredito);
    }
    return faltando;
  }

  /** Decodifica o conteúdo bruto do arquivo como texto: UTF-16 quando o arquivo diz ou dá sinal de que é
   * (planilha salva como "Texto Unicode"); senão tenta UTF-8 primeiro; se aparecer o
   * caractere de substituição (U+FFFD), o arquivo não era UTF-8 válido — comum em extratos
   * exportados em Latin-1/Windows-1252 por sistemas de banco mais antigos — e decodifica de
   * novo como ISO-8859-1. */
  decodificarConteudo(buffer: ArrayBuffer): string {
    const utf16 = detectarUtf16(new Uint8Array(buffer));
    if (utf16) {
      return new TextDecoder(utf16).decode(buffer);
    }
    const utf8 = new TextDecoder('utf-8').decode(buffer);
    if (!utf8.includes('�')) {
      return utf8;
    }
    return new TextDecoder('iso-8859-1').decode(buffer);
  }

  /** Espera cabeçalho com colunas reconhecíveis (ver detectarFormato). Para saber quais linhas
   * ficaram de fora, use `ler`. */
  parse(conteudo: string, ordem?: OrdemDaData): LinhaCsv[] {
    return this.ler(conteudo, ordem).linhas;
  }

  /** Lê as transações e diz quais linhas do arquivo ficaram de fora e por quê. Os formatos de
   * número, de data e o sinal do débito são decididos pela coluna inteira, antes de ler linha a
   * linha; `ordem` é a escolhida pela pessoa para as datas. Sem cabeçalho reconhecido, devolve tudo vazio. */
  ler(conteudo: string, ordem?: OrdemDaData): LeituraCsv {
    const leitura: LeituraCsv = { linhas: [], ignoradas: [], datas: null };
    const formato = this.detectarFormato(conteudo);
    if (!formato) {
      return leitura;
    }
    const registros = lerRegistros(conteudo, formato.separador);
    const [cabecalho, ...dados] = registros.slice(formato.indiceCabecalho);
    const contexto = this.analisarColunas(cabecalho, dados, formato, ordem);
    for (const registro of dados) {
      const lida = this.lerLinha(registro, contexto);
      if ('valor' in lida) {
        leitura.linhas.push(lida.valor);
      } else {
        leitura.ignoradas.push(linhaIgnorada(registro.linha, lida.motivo));
      }
    }
    if (contexto.datas) {
      const lidas = leitura.linhas.map(({ data }) => data).sort();
      leitura.datas = { ...contexto.datas, de: lidas[0] ?? null, ate: lidas.at(-1) ?? null };
    }
    return leitura;
  }

  /** Considera só as primeiras linhas como possível cabeçalho (preâmbulo típico de extrato de
   * banco tem poucas linhas: nome do banco, período, saldo; nunca dezenas). Cada linha é candidata
   * com cada separador. */
  private candidatosCabecalho(conteudo: string): CabecalhoCandidato[] {
    const separadores: SeparadorCsv[] = [';', ',', '\t'];
    return separadores
      .flatMap((separador) =>
        lerRegistros(conteudo, separador)
          .slice(0, 10)
          .map(({ linha, campos }, indice) => ({ indice, linha, separador, nomes: campos })),
      )
      .sort((a, b) => a.linha - b.linha);
  }

  private satisfazObrigatorios(colunas: ColunaDetectada[]): boolean {
    const campos = new Set(colunas.map((coluna) => coluna.campo));
    const temData = campos.has('data');
    const temDescricao = campos.has('descricao');
    const temValor = campos.has('valor');
    const temDebitoCredito = campos.has('debito') && campos.has('credito');
    return temData && temDescricao && (temValor || temDebitoCredito);
  }

  private analisarColunas(
    cabecalho: RegistroCsv,
    dados: RegistroCsv[],
    formato: FormatoDetectado,
    ordem?: OrdemDaData,
  ): ContextoLeitura {
    const indice = (campo: CampoCsv) =>
      formato.colunas.find((coluna) => coluna.campo === campo)?.indice ?? -1;
    const valor = indice('valor');
    const contexto: ContextoLeitura = {
      data: indice('data'),
      descricao: indice('descricao'),
      dinheiro: valor >= 0 ? { valor } : { debito: indice('debito'), credito: indice('credito') },
      largura: cabecalho.campos.reduce((ate, nome, i) => (nome !== '' ? i + 1 : ate), 0),
      separador: formato.separador,
      exportado: cabecalho.campos.join(';') === CABECALHO_EXPORTACAO,
      ordemData: 'dia-mes',
      datas: null,
      numeros: { decimal: null, tresCasas: false },
      sinalDebito: 'positivo',
      tipo: indice('tipo'),
      sinalVemDoTipo: false,
      soMarcaCredito: false,
      comNumeroAoLado: new Set(),
      exportadoComAspas: CABECALHOS_EXPORTACAO_ANTIGOS.includes(cabecalho.campos.join(';')),
    };
    contexto.comNumeroAoLado = new Set(
      Object.values(contexto.dinheiro).filter(
        (posicao) =>
          NOME_DE_NUMERO_PEQUENO.test(simplificarNomeColuna(cabecalho.campos[posicao + 1] ?? '')) ||
          dados.some(({ campos }) => campos.length <= contexto.largura && TEM_CENTAVOS.test(campos[posicao] ?? '') && ATE_DOIS_DIGITOS.test(campos[posicao + 1] ?? '')),
      ),
    );
    const alinhados = dados.filter((registro) => this.motivoDesalinhada(registro, contexto) === null);
    const coluna = (posicao: number) => alinhados.map(({ campos }) => campos[posicao]);
    contexto.datas = analisarDatas(coluna(contexto.data), ordem);
    contexto.ordemData = contexto.datas?.ordem ?? 'dia-mes';
    contexto.numeros = detectarFormatoNumerico(Object.values(contexto.dinheiro).flatMap(coluna));
    if ('debito' in contexto.dinheiro) {
      const debitos = coluna(contexto.dinheiro.debito)
        .map((texto) => lerValor(texto, contexto.numeros))
        .flatMap((lido) => ('valor' in lido && lido.valor !== 0 ? [lido.valor] : []));
      const negativos = debitos.filter((debito) => debito < 0).length;
      contexto.sinalDebito =
        negativos === 0 ? 'positivo' : negativos === debitos.length ? 'negativo' : 'misturado';
    } else if (contexto.tipo >= 0) {
      // Débito escrito sem sinal: quem diz que é despesa é o tipo. Com débitos dos dois jeitos vale o
      // mais comum, e `aplicarTipo` recusa os outros. Sem débito marcado e sem nenhum valor negativo, o
      // tipo também decide: num arquivo que só marca o crédito, a linha em branco não vira receita.
      const { valor: posicaoValor } = contexto.dinheiro;
      const valores = alinhados.flatMap(({ campos }) => {
        const lido = lerValor(campos[posicaoValor], contexto.numeros);
        return 'valor' in lido && lido.valor !== 0 ? [{ tipo: lerTipo(campos[contexto.tipo]), sinal: Math.sign(lido.valor) }] : [];
      });
      const debitos = valores.filter(({ tipo }) => tipo === 'debito');
      contexto.soMarcaCredito = debitos.length === 0 && valores.some(({ tipo }) => tipo === 'credito');
      contexto.sinalVemDoTipo =
        debitos.length > 0 ? debitos.reduce((soma, { sinal }) => soma + sinal, 0) > 0 : valores.every(({ sinal }) => sinal > 0);
    }
    return contexto;
  }

  /** Motivo para não confiar na posição dos campos da linha, ou null se ela está em ordem. */
  private motivoDesalinhada({ campos }: RegistroCsv, contexto: ContextoLeitura): (() => string) | null {
    const posicoesDinheiro = Object.values(contexto.dinheiro);
    const necessarias = Math.max(contexto.data, contexto.descricao, ...posicoesDinheiro) + 1;
    if (campos.length < necessarias) {
      return () => t().motivos.faltamColunas(campos.length, necessarias);
    }
    if (campos.length <= contexto.largura) {
      return this.motivoCentavosSoltos(campos, contexto);
    }
    // Campo a mais costuma ser um separador sem aspas dentro da descrição ou do valor (-45,90 num
    // arquivo separado por vírgula). Se há número depois do valor, não dá para saber qual é qual.
    const temSobra = campos.slice(contexto.largura).some((campo) => campo !== '');
    const numeroDepois = campos.slice(Math.min(...posicoesDinheiro) + 1).some(pareceNumero);
    const centavosSoltos =
      contexto.separador === ',' &&
      posicoesDinheiro.some((posicao) => /^\d{1,2}$/.test(campos[posicao + 1] ?? ''));
    return (temSobra && numeroDepois) || centavosSoltos
      ? () => t().motivos.colunasDemais
      : null;
  }

  /** -45,90 sem aspas num arquivo separado por vírgula vira dois campos. Se falta uma coluna no fim da
   * linha, a contagem fecha e só sobraria o -45. */
  private motivoCentavosSoltos(campos: string[], { separador, dinheiro, comNumeroAoLado }: ContextoLeitura): (() => string) | null {
    const posicoes = Object.values(dinheiro);
    const partido = posicoes.find(
      (posicao) =>
        separador === ',' &&
        !comNumeroAoLado.has(posicao) &&
        !posicoes.includes(posicao + 1) &&
        pareceNumero(campos[posicao]) &&
        !TEM_CENTAVOS.test(campos[posicao]) &&
        ATE_DOIS_DIGITOS.test(campos[posicao + 1] ?? ''),
    );
    return partido === undefined
      ? null
      : () => t().motivos.centavosSoltos(campos[partido], campos[partido + 1]);
  }

  private lerLinha(registro: RegistroCsv, contexto: ContextoLeitura): Lido<LinhaCsv> {
    const desalinhada = this.motivoDesalinhada(registro, contexto);
    if (desalinhada) {
      return { motivo: desalinhada };
    }
    const { campos } = registro;
    const data = lerData(campos[contexto.data], contexto.ordemData);
    if ('motivo' in data) {
      return data;
    }
    const texto = campos[contexto.descricao];
    const descricao = contexto.exportado
      ? desprotegerTexto(texto)
      : (contexto.exportadoComAspas ? tirarAspasDeCampo(texto) : texto).replace(/\s*\n\s*/g, ' ');
    if (!descricao && !contexto.exportado) {
      return { motivo: () => t().motivos.descricaoVazia };
    }
    if (!contexto.exportado && ehLinhaDeSaldo(descricao)) {
      return { motivo: () => t().motivos.linhaDeSaldo };
    }
    const valor = this.lerDinheiro(campos, contexto);
    if ('motivo' in valor) {
      return valor;
    }
    const identificador = contexto.exportado ? (campos[6] ?? '') : '';
    return {
      valor: {
        data: data.valor,
        descricao,
        valor: valor.valor,
        ...(identificador.startsWith(PREFIXO_IDENTIFICADOR) && {
          identificadorOriginal: identificador.slice(PREFIXO_IDENTIFICADOR.length),
        }),
      },
    };
  }

  private lerDinheiro(campos: string[], contexto: ContextoLeitura): Lido<number> {
    const { dinheiro, numeros, sinalDebito } = contexto;
    if ('valor' in dinheiro) {
      const texto = campos[dinheiro.valor];
      return texto === '' ? { motivo: () => t().motivos.valorVazio } : this.aplicarTipo(texto, lerValor(texto, numeros), campos, contexto);
    }
    const textoDebito = campos[dinheiro.debito];
    const textoCredito = campos[dinheiro.credito];
    if (textoDebito === '' && textoCredito === '') {
      return { motivo: () => t().motivos.debitoECreditoVazios };
    }
    const debito = lerValor(textoDebito || '0', numeros);
    if ('motivo' in debito) {
      return debito;
    }
    const credito = lerValor(textoCredito || '0', numeros);
    if ('motivo' in credito) {
      return credito;
    }
    if (debito.valor !== 0 && credito.valor !== 0) {
      return { motivo: () => t().motivos.debitoECreditoJuntos };
    }
    if (debito.valor < 0 && sinalDebito === 'misturado') {
      return { motivo: () => t().motivos.debitoNegativo(textoDebito) };
    }
    return { valor: credito.valor - Math.abs(debito.valor) };
  }

  /** Dá ao valor o sinal da coluna de tipo, quando é ela que decide. Tipo e sinal que se contradizem
   * podem ser estorno ou engano: a linha é recusada em vez de adivinhada. */
  private aplicarTipo(texto: string, lido: Lido<number>, campos: string[], contexto: ContextoLeitura): Lido<number> {
    if (contexto.tipo < 0 || 'motivo' in lido) {
      return lido;
    }
    const textoTipo = campos[contexto.tipo] ?? '';
    const tipo = lerTipo(textoTipo);
    const semCerteza = { motivo: () => t().motivos.tipoIndefinido(textoTipo) };
    if (!contexto.sinalVemDoTipo) {
      if (contexto.soMarcaCredito && textoTipo === '' && lido.valor > 0) {
        return semCerteza;
      }
      return (tipo === 'debito' || /^debitos? /.test(normalizarNomeColuna(textoTipo))) && lido.valor > 0
        ? { motivo: () => t().motivos.positivoComoDebito(texto) }
        : lido;
    }
    if (tipo === null) {
      return semCerteza;
    }
    if (lido.valor < 0) {
      return { motivo: () => t().motivos.negativoComTipo(texto, textoTipo) };
    }
    return { valor: tipo === 'debito' ? 0 - lido.valor : lido.valor };
  }
}
