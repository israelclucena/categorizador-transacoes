import { TestBed } from '@angular/core/testing';
import { ImportarLoteComponent } from './importar-lote';
import { Transacao } from '../models/transaction';
import { LinhaLoteNova } from '../services/importar-lote.service';

function arquivoFake(nome: string, conteudo: string): File {
  const buffer = new TextEncoder().encode(conteudo).buffer;
  return { name: nome, arrayBuffer: () => Promise.resolve(buffer) } as unknown as File;
}

function eventoComArquivos(arquivos: File[]): Event {
  return { target: { files: arquivos, value: '' } } as unknown as Event;
}

const CSV_A = 'data,descricao,valor\n2026-05-01,Mercado,-50\n2026-05-02,Padaria,-10\n';
const CSV_B_COM_REPETIDA = 'data,descricao,valor\n2026-05-01,Mercado,-50\n2026-05-03,Uber,-20\n';
const CSV_INVALIDO = 'coluna,qualquer\n1,2\n';

describe('ImportarLoteComponent', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [ImportarLoteComponent] }).compileComponents();
  });

  function criar(transacoesExistentes: Transacao[] = []) {
    const fixture = TestBed.createComponent(ImportarLoteComponent);
    fixture.componentRef.setInput('transacoesExistentes', transacoesExistentes);
    fixture.detectChanges();
    return fixture;
  }

  it('processa os arquivos em ORDEM: duplicata entre arquivos do MESMO lote só é descartada na 2ª aparição, e 1 arquivo inválido no meio não impede os outros', async () => {
    const fixture = criar();
    const app = fixture.componentInstance;
    const evento = eventoComArquivos([
      arquivoFake('a.csv', CSV_A),
      arquivoFake('invalido.csv', CSV_INVALIDO),
      arquivoFake('b.csv', CSV_B_COM_REPETIDA),
    ]);

    await app.onArquivosSelecionados(evento);

    const fila = app['fila']();
    expect(fila.map((item) => item.status)).toEqual(['concluido', 'erro', 'concluido']);
    expect(fila[0].novas).toBe(2);
    expect(fila[1].erro).toContain('colunas');
    expect(fila[2].novas).toBe(1); // só Uber -- Mercado já tinha entrado pelo arquivo A, processado antes
    expect(fila[2].repetidas).toBe(1);
    expect(app['totalErros']()).toBe(1);
    expect(app['totalNovas']()).toBe(3);
    expect(app['finalizado']()).toBe(true);
  });

  it('cancelar DURANTE o processamento zera a fila e não emite nada -- nenhuma importação pela metade', async () => {
    const fixture = criar();
    const app = fixture.componentInstance;
    let emitiu = false;
    app.confirmar.subscribe(() => (emitiu = true));

    const promessa = app.onArquivosSelecionados(eventoComArquivos([arquivoFake('a.csv', CSV_A)]));
    app.cancelarLote();
    await promessa;

    expect(app['fila']().length).toBe(0);
    expect(app['processando']()).toBe(false);
    expect(emitiu).toBe(false);
  });

  it('cancelar depois de concluído (na tela de resumo) também não emite nada', async () => {
    const fixture = criar();
    const app = fixture.componentInstance;
    let emitiu = false;
    app.confirmar.subscribe(() => (emitiu = true));

    await app.onArquivosSelecionados(eventoComArquivos([arquivoFake('a.csv', CSV_A)]));
    app.cancelarLote();

    expect(app['fila']().length).toBe(0);
    expect(emitiu).toBe(false);
  });

  it('confirmar emite só as linhas novas (já sem as repetidas) e volta ao estado inicial', async () => {
    const fixture = criar();
    const app = fixture.componentInstance;
    let recebido: LinhaLoteNova[] | null = null;
    app.confirmar.subscribe((linhas) => (recebido = linhas));

    await app.onArquivosSelecionados(eventoComArquivos([arquivoFake('a.csv', CSV_A)]));
    app.confirmarLote();

    expect(recebido).not.toBeNull();
    expect((recebido ?? []).length).toBe(2);
    expect(app['fila']().length).toBe(0);
  });

  it('transação que já existia ANTES do lote (não só entre arquivos do lote) é descartada como repetida', async () => {
    const existentes: Transacao[] = [
      { id: 'x', data: '2026-05-01', descricao: 'Mercado', valor: -50, categoria: 'Outros', categoriaCorrigida: false },
    ];
    const fixture = criar(existentes);
    const app = fixture.componentInstance;

    await app.onArquivosSelecionados(eventoComArquivos([arquivoFake('a.csv', CSV_A)]));

    const fila = app['fila']();
    expect(fila[0].novas).toBe(1); // só Padaria -- Mercado já existia
    expect(fila[0].repetidas).toBe(1);
  });

  it('mais arquivos do que o limite: processa só os primeiros e avisa quantos foram ignorados', async () => {
    const fixture = criar();
    const app = fixture.componentInstance;
    const limite = app['limite'];
    const arquivos = Array.from({ length: limite + 2 }, (_, i) => arquivoFake(`extrato-${i}.csv`, CSV_A));

    await app.onArquivosSelecionados(eventoComArquivos(arquivos));

    expect(app['fila']().length).toBe(limite);
    expect(app['arquivosIgnorados']()).toBe(2);
  });

  it('anuncia o andamento (região aria-live) por arquivo e o resumo final', async () => {
    const fixture = criar();
    const app = fixture.componentInstance;

    await app.onArquivosSelecionados(eventoComArquivos([arquivoFake('a.csv', CSV_A)]));

    expect(app['anuncio']()).toContain('concluído');
    const regiao = fixture.nativeElement.querySelector('[data-testid="anuncio-lote"]');
    expect(regiao?.getAttribute('aria-live')).toBe('polite');
  });

  it('seleção vazia (cancelar o seletor do navegador sem escolher nada) não faz nada', async () => {
    const fixture = criar();
    const app = fixture.componentInstance;

    await app.onArquivosSelecionados(eventoComArquivos([]));

    expect(app['fila']().length).toBe(0);
  });
});
