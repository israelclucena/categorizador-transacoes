import { Injectable } from '@angular/core';
import { Transacao } from '../models/transaction';
import { RegraCategorizacao } from '../models/rule';
import { CategoriaItem } from '../models/category';

const CHAVE_TRANSACOES = 'categorizador-transacoes:transacoes';
const CHAVE_REGRAS = 'categorizador-transacoes:regras';
const CHAVE_CATEGORIAS = 'categorizador-transacoes:categorias';

/**
 * Persistência local via localStorage — nenhum dado sai do navegador.
 * Qualquer falha de armazenamento (indisponível, cota excedida, JSON
 * corrompido, item com formato inesperado) é absorvida: o app segue
 * funcionando em memória, apenas sem persistir.
 */
@Injectable({ providedIn: 'root' })
export class PersistenceService {
  private readonly disponivel = this.verificarDisponibilidade();

  get armazenamentoDisponivel(): boolean {
    return this.disponivel;
  }

  carregarTransacoes(): Transacao[] {
    const bruto = this.carregar(CHAVE_TRANSACOES);
    if (!Array.isArray(bruto)) {
      return [];
    }
    return bruto.filter(ehTransacaoValida);
  }

  salvarTransacoes(transacoes: Transacao[]): void {
    this.salvar(CHAVE_TRANSACOES, transacoes);
  }

  carregarRegras(): RegraCategorizacao[] {
    const bruto = this.carregar(CHAVE_REGRAS);
    if (!Array.isArray(bruto)) {
      return [];
    }
    return bruto.filter(ehRegraValida);
  }

  salvarRegras(regras: RegraCategorizacao[]): void {
    this.salvar(CHAVE_REGRAS, regras);
  }

  carregarCategorias(): CategoriaItem[] {
    const bruto = this.carregar(CHAVE_CATEGORIAS);
    if (!Array.isArray(bruto)) {
      return [];
    }
    return bruto.filter(ehCategoriaValida);
  }

  salvarCategorias(categorias: CategoriaItem[]): void {
    this.salvar(CHAVE_CATEGORIAS, categorias);
  }

  /** Apaga todos os dados persistidos (transações, regras e categorias personalizadas). */
  apagarTudo(): void {
    if (!this.disponivel) {
      return;
    }
    try {
      localStorage.removeItem(CHAVE_TRANSACOES);
      localStorage.removeItem(CHAVE_REGRAS);
      localStorage.removeItem(CHAVE_CATEGORIAS);
    } catch {
      // armazenamento ficou indisponível entre a checagem inicial e agora: nada a fazer.
    }
  }

  private carregar(chave: string): unknown {
    if (!this.disponivel) {
      return null;
    }
    try {
      const bruto = localStorage.getItem(chave);
      if (!bruto) {
        return null;
      }
      return JSON.parse(bruto);
    } catch {
      return null;
    }
  }

  private salvar(chave: string, valor: unknown): void {
    if (!this.disponivel) {
      return;
    }
    try {
      localStorage.setItem(chave, JSON.stringify(valor));
    } catch {
      // cota excedida ou storage bloqueado em tempo de escrita: segue só em memória.
    }
  }

  private verificarDisponibilidade(): boolean {
    try {
      const chaveTeste = '__categorizador_teste_storage__';
      localStorage.setItem(chaveTeste, '1');
      localStorage.removeItem(chaveTeste);
      return true;
    } catch {
      return false;
    }
  }
}

/** Nome de categoria válido: string não vazia. Categorias são personalizáveis (criar/renomear/arquivar),
 * então não há mais uma lista fixa contra a qual validar — qualquer texto não vazio é aceito. */
function ehNomeCategoriaValido(valor: unknown): valor is string {
  return typeof valor === 'string' && valor.trim().length > 0;
}

function ehTransacaoValida(item: unknown): item is Transacao {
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

function ehRegraValida(item: unknown): item is RegraCategorizacao {
  if (typeof item !== 'object' || item === null) {
    return false;
  }
  const { id, padrao, categoria } = item as Record<string, unknown>;
  return typeof id === 'string' && typeof padrao === 'string' && ehNomeCategoriaValido(categoria);
}

function ehCategoriaValida(item: unknown): item is CategoriaItem {
  if (typeof item !== 'object' || item === null) {
    return false;
  }
  const { id, nome, arquivada } = item as Record<string, unknown>;
  return typeof id === 'string' && ehNomeCategoriaValido(nome) && typeof arquivada === 'boolean';
}
