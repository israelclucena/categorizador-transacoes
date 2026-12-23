import { Injectable, signal } from '@angular/core';
import { Transacao } from '../models/transaction';
import { RegraCategorizacao } from '../models/rule';
import { CategoriaItem } from '../models/category';

const CHAVE_TRANSACOES = 'categorizador-transacoes:transacoes';
const CHAVE_REGRAS = 'categorizador-transacoes:regras';
const CHAVE_CATEGORIAS = 'categorizador-transacoes:categorias';
const CHAVE_FILTRO_MES = 'categorizador-transacoes:filtro-mes';
const CHAVE_METAS = 'categorizador-transacoes:metas';
const CHAVE_RECORRENTES_DISPENSADAS = 'categorizador-transacoes:recorrentes-dispensadas';
const TODAS_AS_CHAVES = [
  CHAVE_TRANSACOES,
  CHAVE_REGRAS,
  CHAVE_CATEGORIAS,
  CHAVE_FILTRO_MES,
  CHAVE_METAS,
  CHAVE_RECORRENTES_DISPENSADAS,
];

/** Versão do formato do envelope salvo. Dados gravados antes desta versão (array "cru",
 * sem envelope) continuam lidos normalmente — ver `carregar()`. Só sobe quando o formato
 * do envelope muda de um jeito que exige migração. */
const VERSAO_ATUAL = 1;

/**
 * Persistência local via localStorage — nenhum dado sai do navegador.
 * Qualquer falha de armazenamento (indisponível, cota excedida, JSON
 * corrompido, item com formato inesperado) é absorvida: o app segue
 * funcionando em memória, apenas sem persistir. Cada falha absorvida fica
 * disponível em `aviso()` para a UI avisar discretamente o usuário.
 */
@Injectable({ providedIn: 'root' })
export class PersistenceService {
  private readonly _aviso = signal<string | null>(null);
  private readonly disponivel = this.verificarDisponibilidade();

  /** Último aviso de armazenamento (dado ignorado, cota cheia etc.); null = nada a avisar agora. */
  readonly aviso = this._aviso.asReadonly();

  get armazenamentoDisponivel(): boolean {
    return this.disponivel;
  }

  carregarTransacoes(): Transacao[] {
    const bruto = this.carregar(CHAVE_TRANSACOES);
    if (!Array.isArray(bruto)) {
      return [];
    }
    const validas = bruto.filter(ehTransacaoValida);
    if (validas.length !== bruto.length) {
      this._aviso.set('Algumas transações salvas estavam com formato inválido e foram ignoradas.');
    }
    return validas;
  }

  salvarTransacoes(transacoes: Transacao[]): void {
    this.salvar(CHAVE_TRANSACOES, transacoes);
  }

  carregarRegras(): RegraCategorizacao[] {
    const bruto = this.carregar(CHAVE_REGRAS);
    if (!Array.isArray(bruto)) {
      return [];
    }
    const validas = bruto.filter(ehRegraValida);
    if (validas.length !== bruto.length) {
      this._aviso.set('Algumas regras salvas estavam com formato inválido e foram ignoradas.');
    }
    return validas;
  }

  salvarRegras(regras: RegraCategorizacao[]): void {
    this.salvar(CHAVE_REGRAS, regras);
  }

  carregarCategorias(): CategoriaItem[] {
    const bruto = this.carregar(CHAVE_CATEGORIAS);
    if (!Array.isArray(bruto)) {
      return [];
    }
    const validas = bruto.filter(ehCategoriaValida);
    if (validas.length !== bruto.length) {
      this._aviso.set('Algumas categorias salvas estavam com formato inválido e foram ignoradas.');
    }
    return validas;
  }

  salvarCategorias(categorias: CategoriaItem[]): void {
    this.salvar(CHAVE_CATEGORIAS, categorias);
  }

  /** Mês escolhido no filtro da tela principal ("aaaa-mm" ou "todos"); 'todos' se nunca foi salvo ou o valor é inválido. */
  carregarFiltroMes(): string {
    const bruto = this.carregar(CHAVE_FILTRO_MES);
    return typeof bruto === 'string' && bruto.trim() !== '' ? bruto : 'todos';
  }

  salvarFiltroMes(mes: string): void {
    this.salvar(CHAVE_FILTRO_MES, mes);
  }

  /** Metas mensais por categoria (nome da categoria -> valor). Entradas com formato inválido
   * (valor não numérico, não finito ou <= 0) são descartadas -- meta é opcional, então um dado
   * ruim vira "sem meta" nessa categoria em vez de quebrar a carga inteira. */
  carregarMetas(): Record<string, number> {
    const bruto = this.carregar(CHAVE_METAS);
    if (bruto === null || typeof bruto !== 'object' || Array.isArray(bruto)) {
      return {};
    }
    const entradas = Object.entries(bruto as Record<string, unknown>);
    const validas = entradas.filter(
      ([nome, valor]) => ehNomeCategoriaValido(nome) && typeof valor === 'number' && Number.isFinite(valor) && valor > 0,
    ) as Array<[string, number]>;
    if (validas.length !== entradas.length) {
      this._aviso.set('Algumas metas salvas estavam com formato inválido e foram ignoradas.');
    }
    return Object.fromEntries(validas);
  }

  salvarMetas(metas: Record<string, number>): void {
    this.salvar(CHAVE_METAS, metas);
  }

  /** Chaves (descrição normalizada) de cobranças recorrentes que o usuário marcou como "Não é
   * recorrente" -- ficam fora do bloco "Todo mês" mesmo que o padrão de detecção continue batendo. */
  carregarRecorrentesDispensadas(): string[] {
    const bruto = this.carregar(CHAVE_RECORRENTES_DISPENSADAS);
    if (!Array.isArray(bruto)) {
      return [];
    }
    return bruto.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
  }

  salvarRecorrentesDispensadas(chaves: string[]): void {
    this.salvar(CHAVE_RECORRENTES_DISPENSADAS, chaves);
  }

  /** Apaga todos os dados persistidos (transações, regras, categorias, filtro de mês e metas). */
  apagarTudo(): void {
    if (!this.disponivel) {
      return;
    }
    try {
      for (const chave of TODAS_AS_CHAVES) {
        localStorage.removeItem(chave);
      }
    } catch {
      // armazenamento ficou indisponível entre a checagem inicial e agora: nada a fazer.
    }
  }

  /** Lê e desembrulha uma chave salva. Aceita dois formatos: o atual, com envelope
   * `{ versao, dados }`, e o legado (array ou string "crus", sem envelope) de antes
   * desta versão existir — assim dados salvos por uma versão anterior do app continuam
   * carregando normalmente em vez de serem tratados como corrompidos. */
  private carregar(chave: string): unknown {
    if (!this.disponivel) {
      return null;
    }
    let bruto: string | null;
    try {
      bruto = localStorage.getItem(chave);
    } catch {
      return null;
    }
    if (!bruto) {
      return null;
    }
    let interpretado: unknown;
    try {
      interpretado = JSON.parse(bruto);
    } catch {
      this._aviso.set('Dados salvos neste navegador ficaram corrompidos e foram ignorados.');
      return null;
    }
    if (Array.isArray(interpretado) || typeof interpretado === 'string') {
      return interpretado; // formato legado, sem envelope de versão
    }
    if (interpretado && typeof interpretado === 'object' && 'versao' in interpretado && 'dados' in interpretado) {
      const envelope = interpretado as { versao: unknown; dados: unknown };
      if (typeof envelope.versao === 'number' && envelope.versao <= VERSAO_ATUAL) {
        return envelope.dados;
      }
      this._aviso.set('Dados salvos por uma versão mais nova do app foram ignorados.');
      return null;
    }
    return null;
  }

  private salvar(chave: string, valor: unknown): void {
    if (!this.disponivel) {
      this._aviso.set('Armazenamento deste navegador está indisponível — os dados não serão salvos ao fechar a aba.');
      return;
    }
    try {
      localStorage.setItem(chave, JSON.stringify({ versao: VERSAO_ATUAL, dados: valor }));
    } catch {
      this._aviso.set('Não foi possível salvar: armazenamento cheio ou bloqueado. Os dados seguem só nesta aba.');
    }
  }

  private verificarDisponibilidade(): boolean {
    try {
      const chaveTeste = '__categorizador_teste_storage__';
      localStorage.setItem(chaveTeste, '1');
      localStorage.removeItem(chaveTeste);
      return true;
    } catch {
      this._aviso.set('Armazenamento deste navegador está indisponível (aba privada?) — os dados não serão salvos ao fechar a aba.');
      return false;
    }
  }
}

/** Nome de categoria válido: string não vazia. Categorias são personalizáveis (criar/renomear/arquivar),
 * então não há mais uma lista fixa contra a qual validar — qualquer texto não vazio é aceito.
 * Exportada (junto das validações abaixo) para o BackupService reusar na validação do arquivo de
 * backup completo, em vez de duplicar as mesmas regras de formato. */
export function ehNomeCategoriaValido(valor: unknown): valor is string {
  return typeof valor === 'string' && valor.trim().length > 0;
}

export function ehTransacaoValida(item: unknown): item is Transacao {
  if (typeof item !== 'object' || item === null) {
    return false;
  }
  const { id, data, descricao, valor, categoria, categoriaCorrigida } = item as Record<string, unknown>;
  return (
    typeof id === 'string' &&
    typeof data === 'string' &&
    typeof descricao === 'string' &&
    typeof valor === 'number' &&
    Number.isFinite(valor) &&
    typeof categoriaCorrigida === 'boolean' &&
    ehNomeCategoriaValido(categoria)
  );
}

export function ehRegraValida(item: unknown): item is RegraCategorizacao {
  if (typeof item !== 'object' || item === null) {
    return false;
  }
  const { id, padrao, categoria } = item as Record<string, unknown>;
  return typeof id === 'string' && typeof padrao === 'string' && ehNomeCategoriaValido(categoria);
}

export function ehCategoriaValida(item: unknown): item is CategoriaItem {
  if (typeof item !== 'object' || item === null) {
    return false;
  }
  const { id, nome, arquivada } = item as Record<string, unknown>;
  return typeof id === 'string' && ehNomeCategoriaValido(nome) && typeof arquivada === 'boolean';
}
