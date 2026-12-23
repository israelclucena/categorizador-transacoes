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

  it('retorna objeto vazio de metas quando não há nada salvo', () => {
    expect(service.carregarMetas()).toEqual({});
  });

  it('salva e recarrega transações (simula reload da página mantendo os dados)', () => {
    service.salvarTransacoes([TRANSACAO_FALSA]);

    const novaInstancia = new PersistenceService();
    expect(novaInstancia.carregarTransacoes()).toEqual([TRANSACAO_FALSA]);
  });

  it('salva e recarrega transação com etiquetas e nota', () => {
    const comEtiquetas: Transacao = { ...TRANSACAO_FALSA, etiquetas: ['viagem', 'reembolsável'], nota: 'cliente X' };
    service.salvarTransacoes([comEtiquetas]);

    const novaInstancia = new PersistenceService();
    expect(novaInstancia.carregarTransacoes()).toEqual([comEtiquetas]);
  });

  it('transação salva sem etiquetas/nota (formato antigo) continua válida -- campo novo é opcional', () => {
    service.salvarTransacoes([TRANSACAO_FALSA]);

    const novaInstancia = new PersistenceService();
    const [carregada] = novaInstancia.carregarTransacoes();
    expect(carregada.etiquetas).toBeUndefined();
    expect(carregada.nota).toBeUndefined();
  });

  it('descarta transação com "etiquetas" em formato inválido (não é array de string)', () => {
    localStorage.setItem(
      'categorizador-transacoes:transacoes',
      JSON.stringify({ versao: 1, dados: [{ ...TRANSACAO_FALSA, etiquetas: 'viagem' }] }),
    );

    expect(service.carregarTransacoes()).toEqual([]);
  });

  it('descarta transação com "nota" em formato inválido (não é string)', () => {
    localStorage.setItem(
      'categorizador-transacoes:transacoes',
      JSON.stringify({ versao: 1, dados: [{ ...TRANSACAO_FALSA, nota: 123 }] }),
    );

    expect(service.carregarTransacoes()).toEqual([]);
  });

  it('salva e recarrega regras (simula reload da página mantendo os dados)', () => {
    service.salvarRegras([REGRA_FALSA]);

    const novaInstancia = new PersistenceService();
    expect(novaInstancia.carregarRegras()).toEqual([REGRA_FALSA]);
  });

  it('salva e recarrega uma transação dividida, preservando as partes', () => {
    const dividida: Transacao = {
      ...TRANSACAO_FALSA,
      id: '2',
      partes: [
        { id: 'p1', categoria: 'Alimentação', valor: -10 },
        { id: 'p2', categoria: 'Saúde', valor: -8.4 },
      ],
    };
    service.salvarTransacoes([dividida]);

    const novaInstancia = new PersistenceService();
    expect(novaInstancia.carregarTransacoes()).toEqual([dividida]);
  });

  it('descarta uma transação com partes malformadas (só 1 parte) e avisa', () => {
    localStorage.setItem(
      'categorizador-transacoes:transacoes',
      JSON.stringify({ versao: 1, dados: [{ ...TRANSACAO_FALSA, partes: [{ id: 'p1', categoria: 'Alimentação', valor: -18.4 }] }] }),
    );

    expect(service.carregarTransacoes()).toEqual([]);
    expect(service.aviso()).toContain('formato inválido');
  });

  it('salva e recarrega categorias (simula reload da página mantendo os dados)', () => {
    service.salvarCategorias([CATEGORIA_FALSA]);

    const novaInstancia = new PersistenceService();
    expect(novaInstancia.carregarCategorias()).toEqual([CATEGORIA_FALSA]);
  });

  it('salva e recarrega metas (simula reload da página mantendo os dados)', () => {
    service.salvarMetas({ Transporte: 300 });

    const novaInstancia = new PersistenceService();
    expect(novaInstancia.carregarMetas()).toEqual({ Transporte: 300 });
  });

  it('carregarMetas descarta entradas com valor inválido (<=0, não numérico) sem quebrar as outras', () => {
    localStorage.setItem(
      'categorizador-transacoes:metas',
      JSON.stringify({ versao: 1, dados: { Transporte: 300, Lazer: 0, Saúde: -10, Moradia: 'muito' } }),
    );

    expect(service.carregarMetas()).toEqual({ Transporte: 300 });
    expect(service.aviso()).toContain('formato inválido');
  });

  it('retorna null de orçamento mensal quando não há nada salvo', () => {
    expect(service.carregarOrcamentoMensal()).toBeNull();
  });

  it('salva e recarrega o orçamento mensal (simula reload da página mantendo os dados)', () => {
    service.salvarOrcamentoMensal(3000);

    const novaInstancia = new PersistenceService();
    expect(novaInstancia.carregarOrcamentoMensal()).toBe(3000);
  });

  it('carregarOrcamentoMensal descarta valor inválido (<=0, não numérico) e volta null', () => {
    localStorage.setItem('categorizador-transacoes:orcamento-mensal', JSON.stringify({ versao: 1, dados: -10 }));

    expect(service.carregarOrcamentoMensal()).toBeNull();
  });

  it('salvarOrcamentoMensal(null) remove o orçamento salvo', () => {
    service.salvarOrcamentoMensal(3000);
    service.salvarOrcamentoMensal(null);

    const novaInstancia = new PersistenceService();
    expect(novaInstancia.carregarOrcamentoMensal()).toBeNull();
  });

  it('retorna lista vazia de recorrentes dispensadas quando não há nada salvo', () => {
    expect(service.carregarRecorrentesDispensadas()).toEqual([]);
  });

  it('salva e recarrega recorrentes dispensadas (simula reload da página mantendo os dados)', () => {
    service.salvarRecorrentesDispensadas(['uber corrida', 'padaria pao']);

    const novaInstancia = new PersistenceService();
    expect(novaInstancia.carregarRecorrentesDispensadas()).toEqual(['uber corrida', 'padaria pao']);
  });

  it('carregarRecorrentesDispensadas descarta entradas inválidas (vazias, não string) sem quebrar as outras', () => {
    localStorage.setItem(
      'categorizador-transacoes:recorrentes-dispensadas',
      JSON.stringify({ versao: 1, dados: ['netflix', '', '   ', 42] }),
    );

    expect(service.carregarRecorrentesDispensadas()).toEqual(['netflix']);
  });

  it('apagarTudo limpa transações, regras, categorias, metas, orçamento e recorrentes dispensadas persistidas', () => {
    service.salvarTransacoes([TRANSACAO_FALSA]);
    service.salvarRegras([REGRA_FALSA]);
    service.salvarCategorias([CATEGORIA_FALSA]);
    service.salvarMetas({ Transporte: 300 });
    service.salvarOrcamentoMensal(3000);
    service.salvarRecorrentesDispensadas(['netflix']);

    service.apagarTudo();

    const novaInstancia = new PersistenceService();
    expect(novaInstancia.carregarTransacoes()).toEqual([]);
    expect(novaInstancia.carregarRegras()).toEqual([]);
    expect(novaInstancia.carregarCategorias()).toEqual([]);
    expect(novaInstancia.carregarMetas()).toEqual({});
    expect(novaInstancia.carregarOrcamentoMensal()).toBeNull();
    expect(novaInstancia.carregarRecorrentesDispensadas()).toEqual([]);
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

  it('retorna "todos" de filtro de mês quando não há nada salvo', () => {
    expect(service.carregarFiltroMes()).toBe('todos');
  });

  it('salva e recarrega o mês escolhido no filtro (simula reload mantendo o mês selecionado)', () => {
    service.salvarFiltroMes('2026-02');

    const novaInstancia = new PersistenceService();
    expect(novaInstancia.carregarFiltroMes()).toBe('2026-02');
  });

  it('apagarTudo também limpa o filtro de mês persistido', () => {
    service.salvarFiltroMes('2026-02');

    service.apagarTudo();

    const novaInstancia = new PersistenceService();
    expect(novaInstancia.carregarFiltroMes()).toBe('todos');
  });

  it('formato antigo (array cru, de antes do envelope de versão existir) continua carregando normalmente', () => {
    localStorage.setItem('categorizador-transacoes:transacoes', JSON.stringify([TRANSACAO_FALSA]));

    expect(service.carregarTransacoes()).toEqual([TRANSACAO_FALSA]);
  });

  it('formato antigo de filtro de mês (string crua, sem envelope) continua carregando normalmente', () => {
    localStorage.setItem('categorizador-transacoes:filtro-mes', JSON.stringify('2026-03'));

    expect(service.carregarFiltroMes()).toBe('2026-03');
  });

  it('envelope com versão futura (desconhecida) é ignorado com aviso, em vez de usado como se fosse válida', () => {
    localStorage.setItem(
      'categorizador-transacoes:transacoes',
      JSON.stringify({ versao: 99, dados: [TRANSACAO_FALSA] }),
    );

    expect(service.carregarTransacoes()).toEqual([]);
    expect(service.aviso()).toContain('versão mais nova');
  });

  it('JSON corrompido gera aviso explicando que o dado foi ignorado', () => {
    localStorage.setItem('categorizador-transacoes:transacoes', '{isso nao é json válido');

    service.carregarTransacoes();

    expect(service.aviso()).toContain('corromp');
  });

  it('item com formato inválido filtrado gera aviso explicando que algo foi ignorado', () => {
    localStorage.setItem(
      'categorizador-transacoes:transacoes',
      JSON.stringify([TRANSACAO_FALSA, { id: 'sem-os-outros-campos' }]),
    );

    service.carregarTransacoes();

    expect(service.aviso()).toContain('ignoradas');
  });

  it('armazenamento indisponível na checagem inicial já deixa um aviso pronto', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('SecurityError: localStorage bloqueado');
    });

    const indisponivel = new PersistenceService();

    expect(indisponivel.aviso()).toContain('indisponível');
  });

  it('cota excedida ao salvar gera aviso avisando que o dado não foi salvo', () => {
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

    comCota.salvarTransacoes([TRANSACAO_FALSA]);

    expect(comCota.aviso()).toContain('Não foi possível salvar');
  });

  it('round trip (ida e volta) preserva transações, regras, categorias e mês do filtro juntos', () => {
    service.salvarTransacoes([TRANSACAO_FALSA]);
    service.salvarRegras([REGRA_FALSA]);
    service.salvarCategorias([CATEGORIA_FALSA]);
    service.salvarFiltroMes('2026-01');

    const novaInstancia = new PersistenceService();

    expect(novaInstancia.carregarTransacoes()).toEqual([TRANSACAO_FALSA]);
    expect(novaInstancia.carregarRegras()).toEqual([REGRA_FALSA]);
    expect(novaInstancia.carregarCategorias()).toEqual([CATEGORIA_FALSA]);
    expect(novaInstancia.carregarFiltroMes()).toBe('2026-01');
  });
});
