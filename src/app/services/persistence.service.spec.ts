import { afterEach, beforeEach, vi } from 'vitest';
import { Transacao } from '../models/transaction';
import { RegraCategorizacao } from '../models/rule';
import { CategoriaItem } from '../models/category';
import { PersistenceService } from './persistence.service';

const TRANSACAO_FALSA: Transacao = {
  id: '1',
  data: '2026-01-02',
  descricao: 'Uber Trip Centro',
  valor: -18.4,
  categoria: 'Transporte',
  categoriaCorrigida: false,
};

const REGRA_FALSA: RegraCategorizacao = {
  id: 'r1',
  padrao: 'uber',
  categoria: 'Transporte',
};

const CATEGORIA_FALSA: CategoriaItem = {
  id: 'c1',
  nome: 'Transporte',
  arquivada: false,
};

describe('PersistenceService', () => {
  let service: PersistenceService;

  beforeEach(() => {
    localStorage.clear();
    service = new PersistenceService();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('retorna lista vazia de transações quando não há nada salvo', () => {
    expect(service.carregarTransacoes()).toEqual([]);
  });

  it('retorna lista vazia de regras quando não há nada salvo', () => {
    expect(service.carregarRegras()).toEqual([]);
  });

  it('retorna lista vazia de categorias quando não há nada salvo', () => {
    expect(service.carregarCategorias()).toEqual([]);
  });

  it('salva e recarrega transações (simula reload da página mantendo os dados)', () => {
    service.salvarTransacoes([TRANSACAO_FALSA]);

    const novaInstancia = new PersistenceService();
    expect(novaInstancia.carregarTransacoes()).toEqual([TRANSACAO_FALSA]);
  });

  it('salva e recarrega regras (simula reload da página mantendo os dados)', () => {
    service.salvarRegras([REGRA_FALSA]);

    const novaInstancia = new PersistenceService();
    expect(novaInstancia.carregarRegras()).toEqual([REGRA_FALSA]);
  });

  it('salva e recarrega categorias (simula reload da página mantendo os dados)', () => {
    service.salvarCategorias([CATEGORIA_FALSA]);

    const novaInstancia = new PersistenceService();
    expect(novaInstancia.carregarCategorias()).toEqual([CATEGORIA_FALSA]);
  });

  it('apagarTudo limpa transações, regras e categorias persistidas', () => {
    service.salvarTransacoes([TRANSACAO_FALSA]);
    service.salvarRegras([REGRA_FALSA]);
    service.salvarCategorias([CATEGORIA_FALSA]);

    service.apagarTudo();

    const novaInstancia = new PersistenceService();
    expect(novaInstancia.carregarTransacoes()).toEqual([]);
    expect(novaInstancia.carregarRegras()).toEqual([]);
    expect(novaInstancia.carregarCategorias()).toEqual([]);
  });

  it('JSON corrompido em transações não quebra: volta lista vazia', () => {
    localStorage.setItem('categorizador-transacoes:transacoes', '{isso nao é json válido');

    expect(() => service.carregarTransacoes()).not.toThrow();
    expect(service.carregarTransacoes()).toEqual([]);
  });

  it('JSON corrompido em regras não quebra: volta lista vazia', () => {
    localStorage.setItem('categorizador-transacoes:regras', 'não é json');

    expect(() => service.carregarRegras()).not.toThrow();
    expect(service.carregarRegras()).toEqual([]);
  });

  it('JSON corrompido em categorias não quebra: volta lista vazia', () => {
    localStorage.setItem('categorizador-transacoes:categorias', 'não é json');

    expect(() => service.carregarCategorias()).not.toThrow();
    expect(service.carregarCategorias()).toEqual([]);
  });

  it('filtra itens de categorias com formato inválido (sem nome, ou arquivada não booleana) em vez de quebrar', () => {
    localStorage.setItem(
      'categorizador-transacoes:categorias',
      JSON.stringify([CATEGORIA_FALSA, { id: 'sem-nome', arquivada: false }, { id: 'c3', nome: 'X', arquivada: 'não' }]),
    );

    expect(service.carregarCategorias()).toEqual([CATEGORIA_FALSA]);
  });

  it('filtra itens de transações com formato inválido em vez de quebrar', () => {
    localStorage.setItem(
      'categorizador-transacoes:transacoes',
      JSON.stringify([TRANSACAO_FALSA, { id: 'sem-os-outros-campos' }, { ...TRANSACAO_FALSA, categoria: '   ' }]),
    );

    expect(service.carregarTransacoes()).toEqual([TRANSACAO_FALSA]);
  });

  it('categoria é texto livre: aceita categoria personalizada que não está numa lista fixa', () => {
    localStorage.setItem(
      'categorizador-transacoes:transacoes',
      JSON.stringify([{ ...TRANSACAO_FALSA, categoria: 'Categoria Personalizada' }]),
    );

    expect(service.carregarTransacoes()).toEqual([{ ...TRANSACAO_FALSA, categoria: 'Categoria Personalizada' }]);
  });

  it('filtra itens de regras com categoria inválida (vazia) em vez de quebrar', () => {
    localStorage.setItem(
      'categorizador-transacoes:regras',
      JSON.stringify([REGRA_FALSA, { ...REGRA_FALSA, id: 'r2', categoria: '' }]),
    );

    expect(service.carregarRegras()).toEqual([REGRA_FALSA]);
  });

  it('valor salvo que não é um array vira lista vazia ao carregar', () => {
    localStorage.setItem('categorizador-transacoes:transacoes', JSON.stringify({ nao: 'é uma lista' }));

    expect(service.carregarTransacoes()).toEqual([]);
  });

  it('armazenamento indisponível (setItem lança sempre): não quebra e reporta indisponível', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('SecurityError: localStorage bloqueado');
    });

    const indisponivel = new PersistenceService();

    expect(indisponivel.armazenamentoDisponivel).toBe(false);
    expect(() => indisponivel.salvarTransacoes([TRANSACAO_FALSA])).not.toThrow();
    expect(indisponivel.carregarTransacoes()).toEqual([]);
  });

  it('armazenamento indisponível: apagarTudo não lança erro', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('bloqueado');
    });
    const indisponivel = new PersistenceService();

    expect(() => indisponivel.apagarTudo()).not.toThrow();
  });

  it('cota excedida durante a escrita (storage disponível na checagem, falha ao salvar): não quebra', () => {
    const setItemOriginal = Storage.prototype.setItem;
    let chamadas = 0;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, chave: string, valor: string) {
      chamadas += 1;
      if (chamadas === 1) {
        return setItemOriginal.call(this, chave, valor);
      }
      throw new Error('QuotaExceededError');
    });

    const comCota = new PersistenceService();
    expect(comCota.armazenamentoDisponivel).toBe(true);
    expect(() => comCota.salvarTransacoes([TRANSACAO_FALSA])).not.toThrow();
  });

  it('getItem lançando erro ao carregar não quebra: volta lista vazia', () => {
    service.salvarTransacoes([TRANSACAO_FALSA]);
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('erro ao ler');
    });

    expect(() => service.carregarTransacoes()).not.toThrow();
    expect(service.carregarTransacoes()).toEqual([]);
  });
});
