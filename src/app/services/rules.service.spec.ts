import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { RulesService } from './rules.service';
import { PersistenceService } from './persistence.service';

describe('RulesService', () => {
  let service: RulesService;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({});
    service = TestBed.inject(RulesService);
  });

  it('não sugere nada quando não há regras', () => {
    expect(service.sugerir('Uber Trip 123')).toBeNull();
  });

  it('aprende uma regra nova a partir de uma correção', () => {
    service.aprender('Posto Shell Av Paulista', 'Outros');

    expect(service.regras().length).toBe(1);
    expect(service.regras()[0].padrao).toBe('Posto Shell Av Paulista');
    expect(service.regras()[0].categoria).toBe('Outros');
  });

  it('aplica a regra aprendida a uma transação futura com o mesmo texto', () => {
    service.aprender('Posto Shell Av Paulista', 'Outros');

    expect(service.sugerir('Posto Shell Av Paulista')).toBe('Outros');
  });

  it('casa por "contém", não só igualdade exata', () => {
    service.aprender('Posto Shell', 'Outros');

    expect(service.sugerir('Compra no Posto Shell Av Paulista 123')).toBe('Outros');
  });

  it('é case-insensitive na correspondência', () => {
    service.aprender('netflix', 'Lazer');

    expect(service.sugerir('NETFLIX.COM FATURA')).toBe('Lazer');
  });

  it('corrigir a mesma descrição de novo atualiza a regra em vez de duplicar', () => {
    service.aprender('Posto Shell', 'Outros');
    service.aprender('Posto Shell', 'Transporte');

    expect(service.regras().length).toBe(1);
    expect(service.regras()[0].categoria).toBe('Transporte');
  });

  it('ignora correção com descrição vazia', () => {
    service.aprender('   ', 'Outros');

    expect(service.regras().length).toBe(0);
  });

  it('aprender retorna a regra criada, com o id dela', () => {
    const regra = service.aprender('Posto Shell', 'Outros');

    expect(regra?.id).toBe(service.regras()[0].id);
    expect(regra?.padrao).toBe('Posto Shell');
  });

  it('aprender numa descrição já conhecida retorna a regra existente com a categoria nova', () => {
    const primeira = service.aprender('Posto Shell', 'Outros');
    const segunda = service.aprender('Posto Shell', 'Transporte');

    expect(segunda?.id).toBe(primeira?.id);
    expect(segunda?.categoria).toBe('Transporte');
  });

  it('aprender com descrição vazia retorna null', () => {
    expect(service.aprender('   ', 'Outros')).toBeNull();
  });

  it('conflito: quando duas regras casam o mesmo texto, a de maior prioridade (topo) vence', () => {
    service.aprender('Posto Shell', 'Transporte');
    service.aprender('Shell', 'Outros');
    // 'Shell' entrou depois → está no topo (prioridade maior)

    expect(service.sugerir('Compra no Posto Shell hoje')).toBe('Outros');
  });

  it('prioridade: mover uma regra para baixo cede a vitória para a outra no conflito', () => {
    service.aprender('Posto Shell', 'Transporte');
    service.aprender('Shell', 'Outros');
    const [topo] = service.regras();

    service.moverParaBaixo(topo.id);

    expect(service.sugerir('Compra no Posto Shell hoje')).toBe('Transporte');
  });

  it('prioridade: mover uma regra para cima faz ela vencer o conflito', () => {
    service.aprender('Posto Shell', 'Transporte');
    service.aprender('Shell', 'Outros');
    const regraDeBaixo = service.regras()[1];

    service.moverParaCima(regraDeBaixo.id);

    expect(service.sugerir('Compra no Posto Shell hoje')).toBe('Transporte');
  });

  it('moverParaCima na primeira posição não altera a ordem', () => {
    service.aprender('A', 'Outros');
    service.aprender('B', 'Lazer');
    const antes = service.regras().map((r) => r.id);

    service.moverParaCima(antes[0]);

    expect(service.regras().map((r) => r.id)).toEqual(antes);
  });

  it('moverParaBaixo na última posição não altera a ordem', () => {
    service.aprender('A', 'Outros');
    service.aprender('B', 'Lazer');
    const antes = service.regras().map((r) => r.id);
    const ultimo = antes[antes.length - 1];

    service.moverParaBaixo(ultimo);

    expect(service.regras().map((r) => r.id)).toEqual(antes);
  });

  it('remoção: regra removida deixa de ser aplicada', () => {
    service.aprender('Posto Shell', 'Outros');
    const [regra] = service.regras();

    service.remover(regra.id);

    expect(service.regras().length).toBe(0);
    expect(service.sugerir('Posto Shell')).toBeNull();
  });

  it('atualizarPadrao edita o texto que a regra procura', () => {
    service.aprender('Posto Shell', 'Outros');
    const [regra] = service.regras();

    service.atualizarPadrao(regra.id, 'Shell');

    expect(service.sugerir('Rede Shell Combustiveis')).toBe('Outros');
  });

  it('atualizarPadrao com texto vazio é ignorado', () => {
    service.aprender('Posto Shell', 'Outros');
    const [regra] = service.regras();

    service.atualizarPadrao(regra.id, '   ');

    expect(service.regras()[0].padrao).toBe('Posto Shell');
  });

  it('atualizarCategoria edita a categoria de uma regra existente', () => {
    service.aprender('Posto Shell', 'Outros');
    const [regra] = service.regras();

    service.atualizarCategoria(regra.id, 'Transporte');

    expect(service.sugerir('Posto Shell')).toBe('Transporte');
  });

  it('renomearCategoriaEmRegras atualiza todas as regras que apontam pra a categoria antiga', () => {
    service.aprender('Posto Shell', 'Transporte');
    service.aprender('Uber', 'Transporte');
    service.aprender('Netflix', 'Lazer');

    service.renomearCategoriaEmRegras('Transporte', 'Mobilidade');

    const categorias = service.regras().map((regra) => regra.categoria);
    expect(categorias).toContain('Mobilidade');
    expect(categorias).not.toContain('Transporte');
    expect(service.sugerir('Posto Shell')).toBe('Mobilidade');
    expect(service.sugerir('Netflix')).toBe('Lazer');
  });

  it('limpar() remove todas as regras', () => {
    service.aprender('Posto Shell', 'Outros');
    service.aprender('Netflix', 'Lazer');

    service.limpar();

    expect(service.regras()).toEqual([]);
  });
});

describe('RulesService — persistência local', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('persiste a regra aprendida: uma nova instância do serviço a recarrega do localStorage', () => {
    TestBed.configureTestingModule({});
    const primeiraInstancia = TestBed.inject(RulesService);
    primeiraInstancia.aprender('Posto Shell', 'Outros');

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({});
    const segundaInstancia = TestBed.inject(RulesService);

    expect(segundaInstancia.regras().length).toBe(1);
    expect(segundaInstancia.sugerir('Posto Shell')).toBe('Outros');
  });

  it('limpar() também apaga a persistência: uma nova instância não recarrega regras antigas', () => {
    TestBed.configureTestingModule({});
    const primeiraInstancia = TestBed.inject(RulesService);
    primeiraInstancia.aprender('Posto Shell', 'Outros');
    expect(TestBed.inject(PersistenceService).carregarRegras().length).toBe(1);

    primeiraInstancia.limpar();

    expect(TestBed.inject(PersistenceService).carregarRegras().length).toBe(0);
  });

  it('armazenamento indisponível (localStorage lança) não impede o serviço de funcionar em memória', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('SecurityError: localStorage bloqueado');
    });
    TestBed.configureTestingModule({});
    const servicoComFalha = TestBed.inject(RulesService);

    expect(() => servicoComFalha.aprender('Posto Shell', 'Outros')).not.toThrow();
    expect(servicoComFalha.sugerir('Posto Shell')).toBe('Outros');

    vi.restoreAllMocks();
  });
});
