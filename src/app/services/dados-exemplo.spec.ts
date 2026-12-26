import { ComponentFixture, TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { App } from '../app';
import { exemploParaHoje } from './dados-exemplo';

const MESES = `data,descricao,valor
2025-10-31,Aluguel,-1200.00
2025-11-05,Mercado,-100.00
2025-12-05,Mercado,-120.00
2026-01-01,Padaria,-10.00
2026-01-05,Mercado,-140.00
2026-01-28,Cinema,-40.00`;

const datas = (csv: string) => csv.split('\n').slice(1).map((linha) => linha.slice(0, 10));

describe('exemploParaHoje', () => {
  it.each([
    ['2026-01-28', ['2025-10-31', '2025-11-05', '2025-12-05', '2026-01-01', '2026-01-05', '2026-01-28']],
    ['2026-12-26', ['2026-09-30', '2026-10-05', '2026-11-05', '2026-12-01', '2026-12-05']],
    ['2027-05-04', ['2027-02-28', '2027-03-05', '2027-04-05', '2027-05-01']],
    ['2028-02-01', ['2027-11-30', '2027-12-05', '2028-01-05', '2028-02-01']],
  ])('em %s, os 4 meses terminam hoje', (hoje, esperado) => {
    expect(datas(exemploParaHoje(MESES, new Date(`${hoje}T12:00:00`)))).toEqual(esperado);
  });

  it('só a data muda', () => {
    expect(exemploParaHoje(MESES, new Date('2026-12-26T12:00:00')).split('\n').slice(0, 2)).toEqual(['data,descricao,valor', '2026-09-30,Aluguel,-1200.00']);
  });
});

describe('"Carregar dados de exemplo"', () => {
  let fixture: ComponentFixture<App>;
  let app: App;

  beforeEach(async () => {
    localStorage.clear();
    vi.useFakeTimers({ now: new Date('2026-12-26T12:00:00'), toFake: ['Date'] });
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(MESES));
    await TestBed.configureTestingModule({ imports: [App] }).compileComponents();
    fixture = TestBed.createComponent(App);
    app = fixture.componentInstance;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
    localStorage.clear();
  });

  it('no primeiro clique já há orçamento do mês, evolução de 4 meses e comparação com o mês anterior', async () => {
    await app.carregarExemplo();
    expect(app['progressoOrcamento']()).toMatchObject({ orcamento: 3000, gasto: 150 });
    expect(app['itensEvolucaoMeses']().map(({ mes, valor }) => [mes, valor])).toEqual([
      ['2026-09', -1200],
      ['2026-10', -100],
      ['2026-11', -120],
      ['2026-12', -150],
    ]);
    expect(app['comparativoCategoriasMesResumo']()!.length).toBeGreaterThan(0);
  });

  it('não mexe no orçamento de quem já tem um', async () => {
    app['orcamentoService'].definir(500);
    await app.carregarExemplo();
    expect(app['orcamentoMensal']()).toBe(500);
  });

  it('desfazer a importação do exemplo leva o orçamento dele junto, e Ctrl+Z traz os dois', async () => {
    await app.carregarExemplo();
    app.desfazerImportacao(app['historico']().itens[0]);
    expect([app['transacoes']().length, app['orcamentoMensal']()]).toEqual([0, null]);
    app.desfazerUltimaAcao();
    expect([app['transacoes']().length, app['orcamentoMensal']()]).toEqual([5, 3000]);
  });

  it('"Baixar CSV de exemplo" entrega o mesmo extrato, com as datas de hoje', async () => {
    const baixar = vi.spyOn(app['exportService'], 'baixarCsv').mockImplementation(() => undefined);
    await app.baixarExemplo(new Event('click', { cancelable: true }));
    expect(datas(baixar.mock.lastCall![0])).toEqual(['2026-09-30', '2026-10-05', '2026-11-05', '2026-12-01', '2026-12-05']);
    expect(baixar.mock.lastCall![1]).toBe('dados-exemplo.csv');
  });
});
