import { TestBed } from '@angular/core/testing';
import { calcularProgressoMeta, MetasService } from './metas.service';

describe('calcularProgressoMeta (função pura)', () => {
  it('sem meta (null): estado "sem-meta", sem percentual', () => {
    const resultado = calcularProgressoMeta(-50, null);

    expect(resultado).toEqual({ estado: 'sem-meta', percentual: null, largura: 0 });
  });

  it('79% da meta: estado "dentro"', () => {
    const resultado = calcularProgressoMeta(-79, 100);

    expect(resultado.estado).toBe('dentro');
    expect(resultado.percentual).toBe(79);
    expect(resultado.largura).toBe(79);
  });

  it('80% da meta (limiar): estado "perto"', () => {
    const resultado = calcularProgressoMeta(-80, 100);

    expect(resultado.estado).toBe('perto');
    expect(resultado.percentual).toBe(80);
  });

  it('100% da meta: ainda "perto" (só passa a "acima" acima de 100%)', () => {
    const resultado = calcularProgressoMeta(-100, 100);

    expect(resultado.estado).toBe('perto');
    expect(resultado.percentual).toBe(100);
    expect(resultado.largura).toBe(100);
  });

  it('acima da meta (110%): estado "acima", largura trava em 100', () => {
    const resultado = calcularProgressoMeta(-110, 100);

    expect(resultado.estado).toBe('acima');
    expect(resultado.percentual).toBeCloseTo(110);
    expect(resultado.largura).toBe(100);
  });

  it('meta zero: tratada como "sem-meta" (meta não configurada, não "gastou infinito")', () => {
    const resultado = calcularProgressoMeta(-50, 0);

    expect(resultado.estado).toBe('sem-meta');
    expect(resultado.percentual).toBeNull();
  });

  it('meta negativa: tratada como "sem-meta"', () => {
    const resultado = calcularProgressoMeta(-50, -100);

    expect(resultado.estado).toBe('sem-meta');
  });

  it('valores negativos: usa o valor absoluto do gasto (despesa guardada como negativo)', () => {
    const resultado = calcularProgressoMeta(-50, 100);

    expect(resultado.percentual).toBe(50);
    expect(resultado.estado).toBe('dentro');
  });

  it('gasto positivo (ex.: categoria de receita) dá o mesmo resultado que o negativo equivalente', () => {
    expect(calcularProgressoMeta(50, 100)).toEqual(calcularProgressoMeta(-50, 100));
  });
});

describe('MetasService', () => {
  let service: MetasService;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({});
    service = TestBed.inject(MetasService);
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('categoria sem meta definida retorna null', () => {
    expect(service.obter('Transporte')).toBeNull();
  });

  it('define e lê a meta de uma categoria', () => {
    service.definir('Transporte', 300);

    expect(service.obter('Transporte')).toBe(300);
    expect(service.metas()).toEqual({ Transporte: 300 });
  });

  it('definir com valor <= 0 remove a meta em vez de salvar um valor sem sentido', () => {
    service.definir('Transporte', 300);
    service.definir('Transporte', 0);

    expect(service.obter('Transporte')).toBeNull();
  });

  it('remover apaga a meta da categoria', () => {
    service.definir('Transporte', 300);
    service.remover('Transporte');

    expect(service.obter('Transporte')).toBeNull();
  });

  it('renomearCategoria move a meta pro nome novo', () => {
    service.definir('Transporte', 300);
    service.renomearCategoria('Transporte', 'Mobilidade');

    expect(service.obter('Transporte')).toBeNull();
    expect(service.obter('Mobilidade')).toBe(300);
  });

  it('persiste entre instâncias (simula reload)', () => {
    service.definir('Transporte', 300);

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({});
    const novaInstancia = TestBed.inject(MetasService);
    expect(novaInstancia.obter('Transporte')).toBe(300);
  });
});
