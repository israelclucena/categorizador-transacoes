import { TestBed } from '@angular/core/testing';
import { calcularGasto, calcularProgressoOrcamento, diasNoMes, formatarMes, OrcamentoService } from './orcamento.service';

describe('diasNoMes (função pura)', () => {
  it('mês de 31 dias (janeiro)', () => {
    expect(diasNoMes('2026-01')).toBe(31);
  });

  it('mês de 30 dias (abril)', () => {
    expect(diasNoMes('2026-04')).toBe(30);
  });

  it('fevereiro em ano não bissexto: 28 dias', () => {
    expect(diasNoMes('2026-02')).toBe(28);
  });

  it('fevereiro em ano bissexto: 29 dias', () => {
    expect(diasNoMes('2028-02')).toBe(29);
  });
});

describe('formatarMes (função pura)', () => {
  it('formata aaaa-mm com mês de dois dígitos', () => {
    expect(formatarMes(new Date(2026, 0, 15))).toBe('2026-01');
    expect(formatarMes(new Date(2026, 10, 3))).toBe('2026-11');
  });
});

describe('calcularGasto (função pura)', () => {
  const t = (categoria: string, valor: number) => ({ categoria, valor });

  for (const [nome, transacoes, esperado] of [
    ['nenhuma transação', [], 0],
    ['receita não entra nem abate', [t('Salário', 5000), t('Alimentação', -2000)], 2000],
    ['só receita: gasto zero', [t('Salário', 5000)], 0],
    ['estorno abate na mesma categoria', [t('Lazer', -100), t('Lazer', -50), t('Lazer', 30)], 120],
    ['estorno total zera a categoria', [t('Lazer', -100), t('Lazer', 100)], 0],
    ['estorno de uma categoria não abate o gasto de outra', [t('Lazer', -10), t('Lazer', 10), t('Lazer', 10), t('Saúde', -40)], 40],
    ['receita grande em categoria com gastos não os apaga', [t('Outros', -200), t('Outros', 3000)], 200],
    ['soma em centavos, sem sobra de ponto flutuante', [t('Lazer', -0.1), t('Lazer', -0.2)], 0.3],
  ] as const) {
    it(nome, () => expect(calcularGasto(transacoes)).toBe(esperado));
  }
});

describe('calcularProgressoOrcamento (função pura)', () => {
  it('sem orçamento (null): estado "sem-orcamento", sem percentual nem "por dia"', () => {
    const hoje = new Date(2026, 5, 10); // 10/06/2026
    const resultado = calcularProgressoOrcamento(-500, null, '2026-06', hoje);

    expect(resultado.estado).toBe('sem-orcamento');
    expect(resultado.orcamento).toBeNull();
    expect(resultado.percentual).toBeNull();
    expect(resultado.restante).toBeNull();
    expect(resultado.porDia).toBeNull();
    expect(resultado.gasto).toBe(500);
  });

  it('mês corrente, antes do dia 25, abaixo de 85%: estado "dentro"', () => {
    const hoje = new Date(2026, 5, 10); // 10/06/2026, junho tem 30 dias
    const resultado = calcularProgressoOrcamento(-400, 1000, '2026-06', hoje);

    expect(resultado.estado).toBe('dentro');
    expect(resultado.percentual).toBe(40);
    expect(resultado.restante).toBe(600);
  });

  it('cálculo de "por dia" no mês corrente: restante / dias restantes (hoje incluído)', () => {
    const hoje = new Date(2026, 5, 10); // junho tem 30 dias; restantes = 30 - 10 + 1 = 21
    const resultado = calcularProgressoOrcamento(-400, 1000, '2026-06', hoje);

    expect(resultado.diasRestantes).toBe(21);
    expect(resultado.porDia).toBeCloseTo(600 / 21);
  });

  it('"por dia" funciona em mês de 28 dias (fevereiro não bissexto)', () => {
    const hoje = new Date(2026, 1, 20); // 20/02/2026, fevereiro tem 28 dias; restantes = 28-20+1=9
    const resultado = calcularProgressoOrcamento(-180, 360, '2026-02', hoje);

    expect(resultado.diasRestantes).toBe(9);
    expect(resultado.porDia).toBeCloseTo(180 / 9);
  });

  it('"por dia" funciona em mês de 31 dias (janeiro)', () => {
    const hoje = new Date(2026, 0, 1); // 01/01/2026; restantes = 31-1+1=31
    const resultado = calcularProgressoOrcamento(0, 310, '2026-01', hoje);

    expect(resultado.diasRestantes).toBe(31);
    expect(resultado.porDia).toBeCloseTo(10);
  });

  it('acima de 85% antes do dia 25: estado "apertado"', () => {
    const hoje = new Date(2026, 5, 10); // dia 10, antes do limiar
    const resultado = calcularProgressoOrcamento(-900, 1000, '2026-06', hoje);

    expect(resultado.percentual).toBe(90);
    expect(resultado.estado).toBe('apertado');
  });

  it('acima de 85%, mas já no dia 25+: não é "apertado" (fim do mês, esperado estar quase no limite)', () => {
    const hoje = new Date(2026, 5, 26); // dia 26, depois do limiar de 25
    const resultado = calcularProgressoOrcamento(-900, 1000, '2026-06', hoje);

    expect(resultado.percentual).toBe(90);
    expect(resultado.estado).toBe('dentro');
  });

  it('acima de 100% do orçamento: estado "estourado", restante negativo, largura trava em 100', () => {
    const hoje = new Date(2026, 5, 10);
    const resultado = calcularProgressoOrcamento(-1200, 1000, '2026-06', hoje);

    expect(resultado.estado).toBe('estourado');
    expect(resultado.percentual).toBeCloseTo(120);
    expect(resultado.largura).toBe(100);
    expect(resultado.restante).toBe(-200);
  });

  it('estourado no mês corrente: "por dia" nunca fica negativo (trava em 0)', () => {
    const hoje = new Date(2026, 5, 10);
    const resultado = calcularProgressoOrcamento(-1200, 1000, '2026-06', hoje);

    expect(resultado.porDia).toBe(0);
  });

  it('mês passado (diferente do corrente): não mostra "por dia" nem "dias restantes"', () => {
    const hoje = new Date(2026, 5, 10); // hoje é junho/2026
    const resultado = calcularProgressoOrcamento(-900, 1000, '2026-05', hoje); // mês do resumo é maio

    expect(resultado.ehMesAtual).toBe(false);
    expect(resultado.porDia).toBeNull();
    expect(resultado.diasRestantes).toBeNull();
  });

  it('mês passado acima de 85%: tratado como "dentro" (mês já fechado, não falta mais nada pra gastar)', () => {
    const hoje = new Date(2026, 5, 10);
    const resultado = calcularProgressoOrcamento(-900, 1000, '2026-05', hoje);

    expect(resultado.estado).toBe('dentro');
  });

  it('mês passado estourado continua "estourado" (o estado de estouro não depende da data)', () => {
    const hoje = new Date(2026, 5, 10);
    const resultado = calcularProgressoOrcamento(-1200, 1000, '2026-05', hoje);

    expect(resultado.estado).toBe('estourado');
  });

  it('orçamento zero ou negativo é tratado como "sem-orcamento"', () => {
    expect(calcularProgressoOrcamento(-100, 0, '2026-06', new Date(2026, 5, 10)).estado).toBe('sem-orcamento');
    expect(calcularProgressoOrcamento(-100, -50, '2026-06', new Date(2026, 5, 10)).estado).toBe('sem-orcamento');
  });

  it('usa o valor absoluto do gasto (despesa guardada como negativo ou positivo dá o mesmo resultado)', () => {
    const hoje = new Date(2026, 5, 10);
    const negativo = calcularProgressoOrcamento(-400, 1000, '2026-06', hoje);
    const positivo = calcularProgressoOrcamento(400, 1000, '2026-06', hoje);

    expect(negativo).toEqual(positivo);
  });

  it('orcamento ecoado de volta no resultado, pra UI pré-preencher o campo de edição', () => {
    const resultado = calcularProgressoOrcamento(-400, 1000, '2026-06', new Date(2026, 5, 10));
    expect(resultado.orcamento).toBe(1000);
  });
});

describe('OrcamentoService', () => {
  let service: OrcamentoService;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({});
    service = TestBed.inject(OrcamentoService);
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('sem orçamento definido retorna null', () => {
    expect(service.orcamento()).toBeNull();
  });

  it('define e lê o orçamento', () => {
    service.definir(3000);

    expect(service.orcamento()).toBe(3000);
  });

  it('definir com valor <= 0 remove o orçamento em vez de salvar um valor sem sentido', () => {
    service.definir(3000);
    service.definir(0);

    expect(service.orcamento()).toBeNull();
  });

  it('remover apaga o orçamento', () => {
    service.definir(3000);
    service.remover();

    expect(service.orcamento()).toBeNull();
  });

  it('restaurar substitui o valor atual (usado na restauração de backup)', () => {
    service.definir(3000);
    service.restaurar(5000);

    expect(service.orcamento()).toBe(5000);
  });

  it('persiste entre instâncias (simula reload)', () => {
    service.definir(3000);

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({});
    const novaInstancia = TestBed.inject(OrcamentoService);
    expect(novaInstancia.orcamento()).toBe(3000);
  });
});
