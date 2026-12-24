import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { App } from './app';
import { ImportarLoteService } from './services/importar-lote.service';

const CSV_COMPRA = `data,descricao,valor
2026-01-05,Mercado com farmacia,-100.00`;

describe('App — transação dividida em renomear, filtrar e exportar/reimportar', () => {
  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({ imports: [App] }).compileComponents();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  function criarApp(): App {
    return TestBed.createComponent(App).componentInstance;
  }

  /** -100 dividido em Alimentação -60 e Saúde -40. */
  function dividir(app: App, valores: [string, number][] = [['Alimentação', -60], ['Saúde', -40]]): void {
    const [compra] = app['transacoes']();
    app.confirmarDivisao(
      compra.id,
      valores.map(([categoria, valor], indice) => ({ id: `parte-${indice}`, categoria, valor })),
    );
  }

  function appComCompraDividida(): App {
    const app = criarApp();
    app.importarCsv(CSV_COMPRA);
    dividir(app);
    return app;
  }

  /** App sem nenhuma transação, como em outro navegador. */
  function appVazio(): App {
    localStorage.clear();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ imports: [App] });
    return criarApp();
  }

  function exportar(app: App): string {
    const baixar = vi.spyOn(app['exportService'], 'baixarCsv').mockImplementation(() => undefined);
    app.exportarCsv();
    return baixar.mock.lastCall![0];
  }

  function reimportar(app: App, csv: string): void {
    app.prepararImportacao(csv);
    app.confirmarImportacao();
  }

  const filtrar = (app: App, categoria: string) => app.atualizarFiltroCategoria({ categoria, selecionada: true });

  it('renomear a categoria de uma parte: nenhum total usa o nome antigo e a meta mostra 40', () => {
    const app = appComCompraDividida();
    app.atualizarMeta('Saúde', '80');
    const saude = app['categorias']().find((categoria) => categoria.nome === 'Saúde')!;

    app.renomearCategoria(saude.id, 'Bem-estar');

    const totais = new Map(app['resumoCategoriasRecorte']().map((item) => [item.categoria, item.valor] as const));
    expect(totais.has('Saúde')).toBe(false);
    expect(totais.get('Bem-estar')).toBe(-40);
    expect(totais.get('Alimentação')).toBe(-60);
    const item = app['metasCategorias']().find((linha) => linha.categoria === 'Bem-estar');
    expect(item).toMatchObject({ valor: -40, meta: 80, percentualMeta: 50 });
    expect(app['persistence'].carregarTransacoes()[0].partes!.map((parte) => parte.categoria)).toEqual([
      'Alimentação',
      'Bem-estar',
    ]);
  });

  it.each([
    ['Saúde', -40],
    ['Alimentação', -60],
  ])('filtro %s mostra 1 linha e soma só a parte dela (%d)', (categoria, esperado) => {
    const app = appComCompraDividida();

    filtrar(app, categoria);

    expect(app['transacoesFiltradas']().length).toBe(1);
    expect(app['totalFiltrado']()).toBe(esperado);
    expect(app['resumoCategoriasRecorte']().map((item) => [item.categoria, item.valor])).toEqual([[categoria, esperado]]);
    const linhas = exportar(app).split('\r\n');
    expect(linhas.length).toBe(2);
    expect(linhas[1]).toContain(`;${esperado},00;${categoria};`);
  });

  it('as duas categorias marcadas somam a transação inteira, ainda em 1 linha', () => {
    const app = appComCompraDividida();
    filtrar(app, 'Saúde');
    filtrar(app, 'Alimentação');
    expect(app['transacoesFiltradas']().length).toBe(1);
    expect(app['totalFiltrado']()).toBe(-100);
  });

  it('"só sem categoria" considera as partes, não a categoria anterior à divisão', () => {
    const app = criarApp();
    app.importarCsv(CSV_COMPRA);
    dividir(app, [['Alimentação', -70], ['Outros', -30]]);
    app.atualizarFiltroSemCategoria(true);
    expect(app['transacoesFiltradas']().length).toBe(1);
    expect(app['totalFiltrado']()).toBe(-30);
  });

  it('exportar e reimportar o mesmo arquivo mantém saldo e quantidade', () => {
    const app = appComCompraDividida();

    reimportar(app, exportar(app));

    expect(app['transacoes']().length).toBe(1);
    expect(app['totalGeral']()).toBe(-100);
  });

  it('exportar dividida, desfazer a divisão e reimportar também não conta em dobro', () => {
    const app = appComCompraDividida();
    const csv = exportar(app);
    app.reverterDivisao(app['transacoes']()[0].id);

    reimportar(app, csv);

    expect(app['totalGeral']()).toBe(-100);
  });

  it('em outro navegador: importa as partes uma vez, e repetir o arquivo não dobra', () => {
    const csv = exportar(appComCompraDividida());
    const outro = appVazio();

    reimportar(outro, csv);
    expect(outro['transacoes']().map((transacao) => transacao.valor)).toEqual([-60, -40]);

    reimportar(outro, csv);
    expect(outro['totalGeral']()).toBe(-100);
  });

  it('importar primeiro só o recorte de uma categoria não faz perder a outra parte depois', () => {
    const app = appComCompraDividida();
    const completo = exportar(app);
    filtrar(app, 'Saúde');
    const soSaude = exportar(app);
    const outro = appVazio();

    reimportar(outro, soSaude);
    expect(outro['totalGeral']()).toBe(-40);
    reimportar(outro, completo);
    expect(outro['totalGeral']()).toBe(-100);
    expect(outro['transacoes']().length).toBe(2);
  });

  it('importação em lote também reconhece a transação dividida', () => {
    const app = appComCompraDividida();
    const csv = exportar(app);
    const lote = TestBed.inject(ImportarLoteService);
    const item = lote.processarArquivo('exportado.csv', csv, app['transacoes'](), []);
    expect(item).toMatchObject({ novas: 0, repetidas: 2 });

    const outro = appVazio();
    const loteNovo = TestBed.inject(ImportarLoteService);
    outro.confirmarLoteImportacao(loteNovo.processarArquivo('exportado.csv', csv, [], []).linhasNovas);
    expect(loteNovo.processarArquivo('exportado.csv', csv, outro['transacoes'](), [])).toMatchObject({ novas: 0, repetidas: 2 });
    expect(outro['totalGeral']()).toBe(-100);
  });

  it("descrição '=1+1' volta igual depois de exportar e importar", () => {
    const app = criarApp();
    app.importarCsv('data,descricao,valor\n2026-01-05,=1+1,-10.00');
    const csv = exportar(app);
    expect(csv).toContain(";'=1+1;-10,00;");

    reimportar(app, csv);
    expect(app['transacoes']().length).toBe(1);

    const outro = appVazio();
    reimportar(outro, csv);
    expect(outro['transacoes']()[0]).toMatchObject({ descricao: '=1+1', valor: -10 });
  });
});
