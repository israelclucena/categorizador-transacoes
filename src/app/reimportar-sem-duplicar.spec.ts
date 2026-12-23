import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { App } from './app';
import { abrir, abrirPrevia, achar, baixarCopia, exportarCsv, importar, lista, ofx, outroNavegador, restaurarCopia, saldo } from './testes/navegador';
import { ARMAZENAMENTO_PRIMEIRA_VERSAO, CSV_PRIMEIRA_VERSAO } from './testes/primeira-versao';

const CSV = 'data,descricao,valor\n2026-01-05,Mercado com farmacia,-100.00\n2026-01-06,Uber Trip,-20.00';

function dividirMercado(app: App): void {
  app.confirmarDivisao(achar(app, 'Mercado com farmacia').id, [
    { id: 'p1', categoria: 'Alimentação', valor: -60 },
    { id: 'p2', categoria: 'Saúde', valor: -40 },
  ]);
}

beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.restoreAllMocks();
  TestBed.resetTestingModule();
  localStorage.clear();
});

describe('transação dividida que volta por outro arquivo não conta em dobro', () => {
  function comDividida(): { csv: string; copia: string } {
    const app = abrir();
    importar(app, CSV);
    dividirMercado(app);
    return { csv: exportarCsv(app), copia: baixarCopia(app) };
  }

  it('CSV exportado e depois o extrato do banco', () => {
    const { csv } = comDividida();
    const outro = outroNavegador();
    importar(outro, csv);
    expect(importar(outro, CSV)).toMatchObject({ repetidas: 2, parecidas: 0 });
    expect(saldo(outro)).toBe(-120);
  });

  it('extrato do banco e depois o CSV exportado', () => {
    const { csv } = comDividida();
    const outro = outroNavegador();
    importar(outro, CSV);
    expect(importar(outro, csv)).toMatchObject({ repetidas: 3, parecidas: 0 });
    expect(saldo(outro)).toBe(-120);
  });

  it('CSV exportado e cópia de segurança juntada, nas duas ordens', async () => {
    const { csv, copia } = comDividida();
    const outro = outroNavegador();
    importar(outro, csv);
    await restaurarCopia(outro, copia, 'juntar');
    expect(saldo(outro)).toBe(-120);

    const maisUm = outroNavegador();
    await restaurarCopia(maisUm, copia, 'juntar');
    importar(maisUm, csv);
    expect(saldo(maisUm)).toBe(-120);
  });

  it('vinda de OFX: CSV exportado e extrato original, nas duas ordens', () => {
    const extrato = ofx(['20260105', '-100.00', 'F1', 'Mercado com farmacia'], ['20260106', '-20.00', 'F2', 'Uber Trip']);
    const app = abrir();
    importar(app, extrato);
    dividirMercado(app);
    const csv = exportarCsv(app);
    for (const ordem of [[csv, extrato], [extrato, csv]]) {
      const outro = outroNavegador();
      ordem.forEach((arquivo) => importar(outro, arquivo));
      expect(saldo(outro)).toBe(-120);
    }
  });

  it('CSV só com uma das partes não é igual ao extrato: a prévia avisa e a pessoa escolhe', () => {
    const app = abrir();
    importar(app, CSV);
    dividirMercado(app);
    app.atualizarFiltroCategoria({ categoria: 'Saúde', selecionada: true });
    const csv = exportarCsv(app);
    for (const [primeiro, segundo] of [[csv, CSV], [CSV, csv]]) {
      const outro = outroNavegador();
      importar(outro, primeiro);
      abrirPrevia(outro, segundo);
      expect(outro['previaImportacao']()!.totalParecidas).toBe(1);
      expect(outro['pularParecidas']()).toBe(false);
    }
  });

  it('outra compra na mesma loja e no mesmo dia continua entrando', () => {
    const { csv } = comDividida();
    const outro = outroNavegador();
    importar(outro, csv);
    importar(outro, `${CSV}\n2026-01-05,Mercado com farmacia,-60.00`);
    expect(saldo(outro)).toBe(-180);
  });
});

describe('dados da primeira versão, que guardava as aspas do extrato', () => {
  const EXTRATO =
    'Data;Descrição;Valor\n05/01/2026;"Mercado Central";-100,00\n06/01/2026;"Livraria Boa";-45,90\n07/01/2026;Uber Trip;-1.234,56\n08/01/2026;Salario;5000,00';

  function abrirPrimeiraVersao(): App {
    Object.entries(ARMAZENAMENTO_PRIMEIRA_VERSAO).forEach(([chave, valor]) => localStorage.setItem(chave, valor));
    return abrir();
  }

  it('abre sem aviso e sem perder nada, com as aspas de fora', () => {
    const app = abrirPrimeiraVersao();
    expect(app['avisoArmazenamento']()).toBeNull();
    expect(app['metas']()).toEqual({ Lazer: 200 });
    expect(app['categorias']()).toHaveLength(8);
    expect(app['regras']().map((regra) => regra.padrao)).toEqual(['Livraria Boa']);
    const antes = JSON.parse(ARMAZENAMENTO_PRIMEIRA_VERSAO['categorizador-transacoes:transacoes']).dados as { descricao: string }[];
    expect(lista(app)).toEqual(antes.map((t) => ({ ...t, descricao: t.descricao.replace(/"/g, '') })));
  });

  it('reimportar o mesmo extrato não duplica', () => {
    const app = abrirPrimeiraVersao();
    const antes = saldo(app);
    expect(importar(app, EXTRATO)).toMatchObject({ repetidas: 4, parecidas: 0 });
    expect([lista(app).length, saldo(app)]).toEqual([6, antes]);
  });

  it('reimportar o CSV que ela exportou não duplica', () => {
    const app = abrirPrimeiraVersao();
    importar(app, CSV_PRIMEIRA_VERSAO);
    expect(lista(app)).toHaveLength(6);
  });

  it('regra aprendida com aspas continua valendo', () => {
    const app = abrirPrimeiraVersao();
    importar(app, 'Data;Descrição;Valor\n06/02/2026;"Livraria Boa";-10,00');
    expect(lista(app).at(-1)!.categoria).toBe('Lazer');
  });

  it('cópia de segurança antiga juntada aos mesmos dados não duplica', async () => {
    const app = abrirPrimeiraVersao();
    const dados = (nome: string) => JSON.parse(ARMAZENAMENTO_PRIMEIRA_VERSAO[`categorizador-transacoes:${nome}`]).dados;
    const copia = JSON.stringify({
      versao: 1,
      transacoes: dados('transacoes'),
      regras: dados('regras'),
      categorias: dados('categorias'),
      metas: dados('metas'),
      preferencias: { filtroMes: 'todos', tema: 'claro' },
    });
    const outro = outroNavegador();
    importar(outro, EXTRATO);
    await restaurarCopia(outro, copia, 'juntar');
    expect(lista(outro)).toHaveLength(lista(app).length);
    expect(outro['regras']().map((regra) => regra.padrao)).toEqual(['Livraria Boa']);
  });

  it('o acerto acontece uma vez: nome que tem aspas de verdade fica com elas', () => {
    const app = abrirPrimeiraVersao();
    importar(app, 'Data;Descrição;Valor\n06/02/2026;"""Bar do Zé""";-10,00');
    expect(lista(app).at(-1)!.descricao).toBe('"Bar do Zé"');
    expect(lista(abrir()).at(-1)!.descricao).toBe('"Bar do Zé"');
  });
});

describe('identificador do banco que muda ou não identifica', () => {
  const EXTRATO = ofx(['20260105', '-30.50', 'F1', 'Padaria'], ['20260105', '-30.50', 'F2', 'Padaria'], ['20260106', '-12.00', 'F3', 'Cinema']);
  const BAIXADO_DE_NOVO = EXTRATO.replace(/FITID>F/g, 'FITID>G');
  const COM_COMPRA_NOVA = ofx(['20260106', '-12.00', 'G3', 'Cinema'], ['20260107', '-9.00', 'G4', 'Livraria']);

  const opcao = (tela: HTMLElement) => tela.querySelector<HTMLInputElement>('[data-testid="opcao-pular-parecidas"]')!;

  function telaComPrevia(conteudo: string) {
    abrir();
    const fixture = TestBed.createComponent(App);
    importar(fixture.componentInstance, EXTRATO);
    abrirPrevia(fixture.componentInstance, conteudo);
    fixture.detectChanges();
    return { app: fixture.componentInstance, tela: fixture.nativeElement as HTMLElement };
  }

  it('mesmo extrato com todos os identificadores trocados: "Pular as parecidas" já vem ligada', () => {
    const { app, tela } = telaComPrevia(BAIXADO_DE_NOVO);
    expect(opcao(tela).checked).toBe(true);
    expect(tela.querySelector('#explicacao-pular-parecidas')!.textContent).toContain('mesmo extrato baixado de novo');
    app.confirmarImportacao();
    expect(lista(app)).toHaveLength(3);
  });

  it('desligar a opção faz todas entrarem', () => {
    const { app, tela } = telaComPrevia(BAIXADO_DE_NOVO);
    opcao(tela).click();
    app.confirmarImportacao();
    expect(lista(app)).toHaveLength(6);
  });

  it('com alguma compra nova no arquivo a opção aparece desligada; ligada, só a nova entra', () => {
    const { app, tela } = telaComPrevia(COM_COMPRA_NOVA);
    expect(opcao(tela).checked).toBe(false);
    opcao(tela).click();
    app.confirmarImportacao();
    expect(lista(app).map((t) => t.descricao)).toEqual(['Padaria', 'Padaria', 'Cinema', 'Livraria']);
  });

  it('mesmo identificador com outro valor não basta para vir ligada', () => {
    const { app } = telaComPrevia(ofx(['20260106', '-15.00', 'F3', 'Cinema']));
    expect(app['previaImportacao']()!.totalParecidas).toBe(1);
    expect(app['pularParecidas']()).toBe(false);
  });

  it('identificador zerado: compra diferente no mesmo dia não some', () => {
    const app = abrir();
    importar(app, ofx(['20260105', '-100.00', '0', 'Mercado']));
    const csv = exportarCsv(app).replace('Mercado;-100,00', 'Padaria;-60,00');
    importar(app, csv);
    importar(app, ofx(['20260105', '-100.00', '0', 'Farmacia']));
    expect(lista(app)).toHaveLength(3);
  });

  it('identificador igual em todas as linhas: nada some, e o mesmo arquivo de novo não dobra', () => {
    const app = abrir();
    const janeiro = ofx(['20260105', '-100.00', 'BANCO', 'Mercado'], ['20260105', '-100.00', 'BANCO', 'Farmacia']);
    importar(app, ofx(['20260105', '-100.00', 'BANCO', 'Padaria']));
    importar(app, janeiro);
    importar(app, janeiro);
    expect(lista(app).map((t) => t.descricao)).toEqual(['Padaria', 'Mercado', 'Farmacia']);
  });
});

describe('exportar CSV avisa o que ele não guarda', () => {
  function exportarNaTela(mudar: (app: App, id: string) => void): { tela: HTMLElement; fixture: ReturnType<typeof TestBed.createComponent<App>> } {
    abrir();
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    importar(app, CSV);
    mudar(app, achar(app, 'Uber Trip').id);
    exportarCsv(app);
    fixture.detectChanges();
    return { tela: fixture.nativeElement as HTMLElement, fixture };
  }
  const aviso = (tela: HTMLElement) => tela.querySelector('[data-testid="aviso-exportacao-incompleta"]');

  it.each<[string, (app: App, id: string) => void]>([
    ['divisão', (app) => dividirMercado(app)],
    ['etiqueta', (app, id) => app.adicionarEtiqueta(id, 'viagem')],
    ['nota', (app, id) => app.atualizarNota(id, 'aeroporto')],
    ['categoria corrigida', (app, id) => app.corrigirCategoria(id, 'Lazer')],
  ])('com %s, aponta a cópia de segurança e o atalho a baixa', (_nome, mudar) => {
    const { tela } = exportarNaTela(mudar);
    expect(aviso(tela)!.textContent).toContain('cópia de segurança');
    const criarUrl = vi.fn<(blob: Blob) => string>(() => 'blob:copia');
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: criarUrl, revokeObjectURL: vi.fn() }));
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    tela.querySelector<HTMLButtonElement>('[data-testid="botao-copia-apos-exportar"]')!.click();
    expect(criarUrl.mock.lastCall![0].type).toContain('application/json');
    vi.unstubAllGlobals();
  });

  it('sem nada disso, não avisa', () => {
    expect(aviso(exportarNaTela(() => undefined).tela)).toBeNull();
  });
});
