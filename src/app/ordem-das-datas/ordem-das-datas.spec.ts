import { ComponentFixture, TestBed } from '@angular/core/testing';
import { App } from '../app';
import { usarTextos } from '../idioma/idioma';
import { EN } from '../idioma/textos.en';
import { PT } from '../idioma/textos.pt';
import { ImportarLoteService } from '../services/importar-lote.service';

const extrato = (...datas: string[]) => ['data;descricao;valor', ...datas.map((data, i) => `${data};Loja ${i};-${i + 1},00`)].join('\n');

describe('ordem de dia e mês na conferência', () => {
  let fixture: ComponentFixture<App>;
  let app: App;
  const el = (testid: string) => (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>(`[data-testid="${testid}"]`);
  const texto = (testid: string) => el(testid)?.textContent!.replace(/\s+/g, ' ').trim();
  const preparar = async (...datas: string[]) => {
    app.prepararImportacao(extrato(...datas), 'extrato.csv');
    await atualizar();
  };
  const atualizar = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const escolher = async (ordem: string) => {
    el(`ordem-${ordem}`)!.click();
    await atualizar();
  };
  const importadas = () => {
    app.confirmarImportacao();
    return app['transacoes']().map(({ data }) => data);
  };

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({ imports: [App] }).compileComponents();
    fixture = TestBed.createComponent(App);
    app = fixture.componentInstance;
  });
  afterEach(() => {
    localStorage.clear();
    usarTextos('pt', PT);
  });

  it('dia acima de 12 na segunda posição: lê mês/dia sozinho e avisa', async () => {
    await preparar('12/03/2026', '12/15/2026');
    expect(el('ordem-mes-dia')!.checked).toBe(true);
    expect(texto('aviso-datas')).toBe('Este arquivo escreve o mês antes do dia: "12/15/2026" só existe assim.');
    expect(texto('datas-lidas')).toContain('de 3 de dezembro de 2026 a 15 de dezembro de 2026');
    expect(importadas()).toEqual(['2026-12-03', '2026-12-15']);
  });

  it('só dias até 12: supõe dia/mês, avisa, e trocar muda a prévia e o que é importado', async () => {
    await preparar('03/04/2026', '05/04/2026');
    expect(texto('aviso-datas')).toContain('pode ser lida de mais de um jeito');
    expect(texto('datas-lidas')).toContain('de 3 de abril de 2026 a 5 de abril de 2026');
    await escolher('mes-dia');
    expect(texto('datas-lidas')).toBe('Datas lidas: de 4 de março de 2026 a 4 de maio de 2026.');
    expect(texto('tabela-previa-importacao')).toContain('04/03/2026');
    expect(importadas()).toEqual(['2026-03-04', '2026-05-04']);
  });

  it('dia/mês provado: mostra as datas sem alarme, e dá para trocar e voltar', async () => {
    await preparar('25/02/2026', '26/02/2026');
    expect(texto('aviso-datas')).toBeUndefined();
    await escolher('mes-dia');
    expect(texto('datas-lidas')).toBe('Lidas assim, nenhuma linha tem uma data que existe.');
    expect(el('botao-confirmar-importacao')!.querySelector('[disabled]')).not.toBeNull();
    await escolher('dia-mes');
    expect(importadas()).toEqual(['2026-02-25', '2026-02-26']);
  });

  it('repetidas são comparadas de novo na ordem escolhida', async () => {
    app.importarCsv('data;descricao;valor\n2026-03-04;Loja 0;-1,00');
    await preparar('03/04/2026');
    expect(app['previaImportacao']()!.totalRepetidas).toBe(0);
    await escolher('mes-dia');
    expect(app['previaImportacao']()!.totalRepetidas).toBe(1);
  });

  it('aaaa-mm-dd e OFX não deixam dúvida: nada a perguntar', async () => {
    await preparar('2026-03-04');
    expect(el('ordem-das-datas')).toBeNull();
    app.prepararImportacaoOfx('<OFX><STMTTRN><DTPOSTED>20260304<TRNAMT>-1<FITID>1<NAME>Loja</STMTTRN></OFX>');
    await atualizar();
    expect(el('ordem-das-datas')).toBeNull();
  });

  it('em inglês', async () => {
    usarTextos('en', EN);
    await preparar('12/03/2026', '12/15/2026');
    expect(texto('aviso-datas')).toBe('This file writes the month before the day: “12/15/2026” only exists that way.');
    expect(texto('datas-lidas')).toContain('December 3, 2026 to December 15, 2026');
  });

  it('com vários arquivos, cada um diz como as datas dele foram lidas', () => {
    const ler = (...datas: string[]) => TestBed.inject(ImportarLoteService).processarArquivo('a.csv', extrato(...datas), [], []).datas;
    expect(ler('12/15/2026')).toMatchObject({ ordem: 'mes-dia', certeza: 'provada' });
    expect(ler('03/04/2026')).toMatchObject({ ordem: 'dia-mes', certeza: 'suposta' });
    expect(ler('2026-04-03')).toBeNull();
  });
});
