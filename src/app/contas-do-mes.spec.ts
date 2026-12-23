import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { App } from './app';

interface LancamentoOfx {
  id: string;
  data: string;
  valor: string;
  nome: string;
}

function ofx(...lancamentos: LancamentoOfx[]): string {
  const blocos = lancamentos.map(
    ({ id, data, valor, nome }) =>
      `<STMTTRN>\n<DTPOSTED>${data}\n<TRNAMT>${valor}\n<FITID>${id}\n<NAME>${nome}\n</STMTTRN>`,
  );
  return `OFXHEADER:100\n\n<OFX>\n${blocos.join('\n')}\n</OFX>`;
}

const PADARIA = { id: 'FIT-1', data: '20260105', valor: '-12.00', nome: 'Padaria Exemplo' };

const CSV_TRES_MESES = `data,descricao,valor
2026-01-05,Mercado Exemplo,-300.00
2026-02-05,Mercado Exemplo,-300.00
2026-03-05,Mercado Exemplo,-300.00`;

describe('App: contas do mês, repetidas e renomear categoria', () => {
  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({ imports: [App] }).compileComponents();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  const criarApp = (): App => TestBed.createComponent(App).componentInstance;

  function importarOfxPelaPrevia(app: App, conteudo: string): void {
    app.prepararImportacaoOfx(conteudo);
    app.confirmarImportacao();
  }

  function renomear(app: App, de: string, para: string): void {
    app.renomearCategoria(app['categorias']().find((categoria) => categoria.nome === de)!.id, para);
  }

  describe('meta mensal', () => {
    it('com todos os meses, compara só o mês mais recente: 300 de 400 = 75%, dizendo o mês', () => {
      const fixture = TestBed.createComponent(App);
      const app = fixture.componentInstance;
      app.importarCsv(CSV_TRES_MESES);
      app.atualizarMeta('Alimentação', '400');
      fixture.detectChanges();

      const item = app['resumoCategoriasRecorte']().find((linha) => linha.categoria === 'Alimentação')!;
      expect(item).toMatchObject({ valor: -900, percentualMeta: 75, estadoMeta: 'dentro' });
      const tela = fixture.nativeElement as HTMLElement;
      expect(tela.querySelector('[data-testid="metas-categoria"]')!.textContent).toContain('03/2026');
      const estado = tela.querySelector('[data-testid="meta-estado-Alimentação"]')!.textContent!;
      expect(estado).toContain('300,00');
      expect(estado).not.toContain('900,00');
      const barra = tela.querySelector('[data-testid="meta-linha-Alimentação"] [role="img"]')!;
      expect(barra.getAttribute('aria-label')).toContain('03/2026');
      expect(barra.getAttribute('aria-label')).toContain('300,00');
    });

    it('categoria sem gasto no mês mais recente fica com 0% da meta', () => {
      const app = criarApp();
      app.importarCsv('data,descricao,valor\n2026-01-05,Mercado Exemplo,-300.00\n2026-02-05,Uber Exemplo,-20.00');
      app.atualizarMeta('Alimentação', '400');

      const item = app['resumoCategoriasRecorte']().find((linha) => linha.categoria === 'Alimentação')!;
      expect(item.percentualMeta).toBe(0);
    });

    it('com um mês escolhido no filtro, continua usando esse mês', () => {
      const app = criarApp();
      app.importarCsv('data,descricao,valor\n2026-01-05,Mercado Exemplo,-100.00\n2026-02-05,Mercado Exemplo,-300.00');
      app.atualizarMeta('Alimentação', '400');
      app.atualizarFiltroMes('2026-01');

      expect(app['resumoCategoriasRecorte']()[0].percentualMeta).toBe(25);
    });
  });

  describe('repetidas com identificador do banco', () => {
    it('duas compras iguais no mesmo dia, com identificadores diferentes, ficam as duas', () => {
      const app = criarApp();
      importarOfxPelaPrevia(app, ofx(PADARIA));
      importarOfxPelaPrevia(app, ofx(PADARIA, { ...PADARIA, id: 'FIT-2' }));

      expect(app['transacoes']().map((transacao) => transacao.identificador)).toEqual(['FIT-1', 'FIT-2']);
    });

    it('compra parecida, sem certeza de ser repetida, aparece na prévia e entra se a pessoa quiser', () => {
      const fixture = TestBed.createComponent(App);
      const app = fixture.componentInstance;
      importarOfxPelaPrevia(app, ofx(PADARIA));
      app.prepararImportacaoOfx(ofx({ ...PADARIA, id: 'FIT-2' }));
      fixture.detectChanges();

      const tela = fixture.nativeElement as HTMLElement;
      expect(tela.querySelector('[data-testid="aviso-transacoes-parecidas"]')!.textContent).toContain('1');
      expect(tela.querySelector('[data-testid="aviso-transacoes-repetidas"]')).toBeNull();
      tela.querySelector<HTMLInputElement>('[data-testid="opcao-pular-parecidas"]')!.click();
      app.confirmarImportacao();
      expect(app['transacoes']().length).toBe(2);
    });

    it('identificador reutilizado em outro mês não some', () => {
      const app = criarApp();
      importarOfxPelaPrevia(app, ofx(PADARIA));
      importarOfxPelaPrevia(app, ofx({ ...PADARIA, data: '20260205' }));

      expect(app['transacoes']().map((transacao) => transacao.data)).toEqual(['2026-01-05', '2026-02-05']);
    });

    it('OFX sobre as partes de uma transação dividida, vindas do CSV exportado, não conta em dobro', () => {
      const origem = criarApp();
      importarOfxPelaPrevia(origem, ofx(PADARIA));
      origem.confirmarDivisao(origem['transacoes']()[0].id, [
        { id: 'a', categoria: 'Alimentação', valor: -7 },
        { id: 'b', categoria: 'Lazer', valor: -5 },
      ]);
      const baixar = vi.spyOn(origem['exportService'], 'baixarCsv').mockImplementation(() => undefined);
      origem.exportarCsv();
      const csv = baixar.mock.lastCall![0];

      localStorage.clear();
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({ imports: [App] });
      const outro = criarApp();
      outro.importarCsv(csv);
      importarOfxPelaPrevia(outro, ofx(PADARIA));

      expect(outro['totalGeral']()).toBe(-12);
      expect(outro['transacoes']().length).toBe(2);
    });
  });

  describe('renomear categoria', () => {
    it('com o filtro dela ativo, o filtro acompanha o nome novo e volta ao desfazer', () => {
      const app = criarApp();
      app.importarCsv(CSV_TRES_MESES);
      app.atualizarFiltroCategoria({ categoria: 'Alimentação', selecionada: true });
      app.atualizarCategoriaEvolucaoMeses('Alimentação');

      renomear(app, 'Alimentação', 'Comida');
      expect([...app['filtroCategorias']()]).toEqual(['Comida']);
      expect(app['categoriaEvolucaoSelecionada']()).toBe('Comida');
      expect(app['transacoesFiltradas']().length).toBe(3);

      app.desfazerUltimaAcao();
      expect([...app['filtroCategorias']()]).toEqual(['Alimentação']);
      expect(app['categoriaEvolucaoSelecionada']()).toBe('Alimentação');
      expect(app['transacoesFiltradas']().length).toBe(3);
    });

    it('sem filtro nela, renomear não mexe nos filtros', () => {
      const app = criarApp();
      app.importarCsv(CSV_TRES_MESES);
      app.atualizarFiltroCategoria({ categoria: 'Lazer', selecionada: true });

      renomear(app, 'Alimentação', 'Comida');

      expect([...app['filtroCategorias']()]).toEqual(['Lazer']);
      expect(app['categoriaEvolucaoSelecionada']()).toBeNull();
    });

    it('desfazer devolve o nome antigo também nas partes de uma dividida que entrou depois', () => {
      const app = criarApp();
      app.importarCsv(CSV_TRES_MESES);
      renomear(app, 'Alimentação', 'Comida');
      app['transacoes'].update((lista) => [
        ...lista,
        {
          id: 'depois',
          data: '2026-03-09',
          descricao: 'Compra Dividida',
          valor: -30,
          categoria: 'Outros',
          categoriaCorrigida: false,
          partes: [
            { id: 'p1', categoria: 'Comida', valor: -20 },
            { id: 'p2', categoria: 'Lazer', valor: -10 },
          ],
        },
      ]);

      app.desfazerUltimaAcao();

      const partes = app['transacoes']().find((transacao) => transacao.id === 'depois')!.partes!;
      expect(partes.map((parte) => parte.categoria)).toEqual(['Alimentação', 'Lazer']);
    });
  });
});
