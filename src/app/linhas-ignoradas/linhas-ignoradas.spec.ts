import { TestBed } from '@angular/core/testing';
import { App } from '../app';
import { ImportarLoteComponent } from '../importar-lote/importar-lote';
import { LinhaIgnorada } from '../services/csv-parser.service';
import { resumirIgnoradas } from '../services/linhas-ignoradas';
import { LinhasIgnoradasComponent } from './linhas-ignoradas';

const CSV_DUAS_IGNORADAS =
  'data;descricao;valor\n01/03/2026;Mercado;-45,90\n31/02/2026;Loja;-10,00\n' +
  '03/03/2026;Salario;4.000,00\n04/03/2026;Cafe;dez reais\n';
const CSV_SEM_PROBLEMA = 'data;descricao;valor\n01/03/2026;Padaria;-5,00\n';
const CSV_TUDO_IGNORADO = 'data;descricao;valor\n01/03/2026;Aluguel;-1.234\n';

const textos = (raiz: HTMLElement, id: string) =>
  [...raiz.querySelectorAll(`[data-testid="${id}"]`)].map((el) =>
    el.textContent?.replace(/\s+/g, ' ').trim(),
  );

describe('Linhas ignoradas na prévia de um arquivo', () => {
  beforeEach(() => localStorage.clear());

  function abrir(conteudo: string) {
    const fixture = TestBed.createComponent(App);
    fixture.componentInstance.prepararImportacao(conteudo);
    fixture.detectChanges();
    return { app: fixture.componentInstance, tela: fixture.nativeElement as HTMLElement, fixture };
  }

  it('mostra quantas, com linha e motivo, anuncia ao leitor de tela e importa só as boas', () => {
    const { app, tela } = abrir(CSV_DUAS_IGNORADAS);

    expect(tela.querySelector('[data-testid="aviso-linhas-ignoradas"] summary')?.textContent).toMatch(
      /2\s+linhas ignoradas/,
    );
    expect(textos(tela, 'linha-ignorada')).toEqual([
      'Linha 3: data "31/02/2026" não existe',
      'Linha 5: valor "dez reais" não reconhecido',
    ]);
    expect(textos(tela, 'anuncio-correcao')[0]).toBe(
      '2 linhas ignoradas: linha 3, data "31/02/2026" não existe; linha 5, valor "dez reais" não reconhecido.',
    );

    app.confirmarImportacao();
    expect(app['transacoes']().map((transacao) => transacao.valor)).toEqual([-45.9, 4000]);
  });

  it('sem linha ignorada não há aviso nem anúncio', () => {
    const { tela } = abrir(CSV_SEM_PROBLEMA);
    expect(tela.querySelector('[data-testid="painel-conferencia"]')).toBeTruthy();
    expect(tela.querySelector('[data-testid="aviso-linhas-ignoradas"]')).toBeNull();
    expect(textos(tela, 'anuncio-correcao')).toEqual(['']);
  });

  it('cancelar limpa o anúncio', () => {
    const { app, tela, fixture } = abrir(CSV_DUAS_IGNORADAS);
    app.cancelarImportacao();
    fixture.detectChanges();
    expect(textos(tela, 'anuncio-correcao')).toEqual(['']);
  });

  it('arquivo em que nada foi entendido: o erro diz a linha e o motivo', () => {
    const { app } = abrir(CSV_TUDO_IGNORADO);
    expect(app['previaImportacao']()).toBeNull();
    expect(app['erro']()).toContain('1 linha ignorada: linha 2, valor "-1.234" ambíguo');
  });
});

describe('Linhas ignoradas na importação de vários arquivos', () => {
  it('mostra por arquivo, soma no total e anuncia', async () => {
    const fixture = TestBed.createComponent(ImportarLoteComponent);
    fixture.componentRef.setInput('transacoesExistentes', []);
    const arquivos = [CSV_DUAS_IGNORADAS, CSV_SEM_PROBLEMA, CSV_TUDO_IGNORADO].map(
      (conteudo, indice) => new File([conteudo], `extrato-${indice}.csv`),
    );
    await fixture.componentInstance.onArquivosSelecionados({
      target: { files: arquivos, value: '' },
    } as unknown as Event);
    fixture.detectChanges();
    const tela = fixture.nativeElement as HTMLElement;

    const itens = [...tela.querySelectorAll<HTMLElement>('[data-testid="item-fila-lote"]')];
    expect(itens.map((item) => textos(item, 'linha-ignorada').length)).toEqual([2, 0, 0]);
    expect(itens[2].textContent).toContain('linha 2, valor "-1.234" ambíguo');
    expect(textos(tela, 'resumo-lote')[0]).toContain('1 arquivo(s) com erro, 2 linha(s) ignorada(s).');
    expect(textos(tela, 'anuncio-lote')[0]).toContain('2 linha(s) ignorada(s)');
  });
});

describe('LinhasIgnoradasComponent', () => {
  const muitas = (quantidade: number): LinhaIgnorada[] =>
    Array.from({ length: quantidade }, (_, indice) => ({ linha: indice + 2, motivo: 'data vazia' }));

  it('lista longa começa fechada, mostra as 100 primeiras e diz quantas faltam', () => {
    const fixture = TestBed.createComponent(LinhasIgnoradasComponent);
    fixture.componentRef.setInput('ignoradas', muitas(130));
    fixture.detectChanges();
    const tela = fixture.nativeElement as HTMLElement;
    expect(tela.querySelector('details')?.open).toBe(false);
    expect(textos(tela, 'linha-ignorada').length).toBe(100);
    expect(tela.textContent).toContain('e mais 30');
  });

  it('o resumo em texto cita só as primeiras', () => {
    expect(resumirIgnoradas([])).toBe('');
    expect(resumirIgnoradas(muitas(5), 1)).toBe('5 linhas ignoradas: linha 2, data vazia; e mais 4.');
  });
});
