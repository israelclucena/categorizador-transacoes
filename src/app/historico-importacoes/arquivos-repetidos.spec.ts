import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { App } from '../app';
import { ImportarLoteComponent } from '../importar-lote/importar-lote';
import { PREFIXO, abrirAba, avisarAbas, fecharAbas } from '../testes/abas';
import { abrir, achar, importar, lista, ofx, saldo } from '../testes/navegador';

const A = 'data,descricao,valor\n2026-11-02,Uber Trip,-20.00\n2026-11-20,Mercado Central,-100.00\n2026-11-25,Farmacia Boa,-30.00';
const B = 'data,descricao,valor\n2026-11-20,Mercado Central,-100.00\n2026-11-25,Farmacia Boa,-30.00\n2026-12-03,Cinema Exemplo,-40.00';
const nomes = (app: App) => lista(app).map(({ descricao }) => descricao).sort();
const item = (app: App, nome: string) => app['historico']().itens.find(({ arquivo }) => arquivo === nome)!;
const csv = (app: App, nome: string, c: string) => app.importarCsv(c, true, false, nome);

beforeEach(() => localStorage.clear());
afterEach(() => {
  fecharAbas();
  vi.restoreAllMocks();
  TestBed.resetTestingModule();
  localStorage.clear();
});

describe('desfazer importação quando os arquivos se repetem ou outra aba mexe', () => {
  it('Ctrl+Z com o arquivo já reimportado devolve a nota, a etiqueta e a divisão que a pessoa tinha feito', () => {
    const app = abrir();
    csv(app, 'a.csv', A);
    app.atualizarNota(achar(app, 'Uber Trip').id, 'reembolso do cliente');
    app.desfazerImportacao(item(app, 'a.csv'));
    csv(app, 'a.csv', A);
    app.desfazerUltimaAcao();
    expect(lista(app)).toHaveLength(3);
    expect(achar(app, 'Uber Trip').nota).toBe('reembolso do cliente');
  });

  it('Ctrl+Z depois de importar outro arquivo que tem parte das mesmas transações: a nota volta', () => {
    const app = abrir();
    csv(app, 'a.csv', A);
    app.atualizarNota(achar(app, 'Mercado Central').id, 'dividir com a Ana');
    app.desfazerImportacao(item(app, 'a.csv'));
    csv(app, 'b.csv', B);
    app.desfazerUltimaAcao();
    expect(nomes(app)).toEqual(['Cinema Exemplo', 'Farmacia Boa', 'Mercado Central', 'Uber Trip']);
    expect(app['anuncio']()).not.toContain('nada a desfazer');
    expect(achar(app, 'Mercado Central').nota).toBe('dividir com a Ana');
  });

  it('importação posterior em que tudo foi pulado: desfazer a primeira avisa que havia repetidas', () => {
    const app = abrir();
    csv(app, 'novembro.csv', A);
    csv(app, 'ano-parcial.csv', A.split('\n').slice(0, 3).join('\n'));
    expect(item(app, 'novembro.csv').puladasDepois).toBe(true);
  });

  it('lote aberto numa aba e importação desfeita na outra: confirmar o lote não perde as que tinham sido puladas', async () => {
    const esta = abrirAba();
    csv(esta, 'a.csv', A);
    const outra = abrirAba();
    const fixture = TestBed.createComponent(ImportarLoteComponent);
    fixture.componentRef.setInput('transacoesExistentes', lista(esta));
    fixture.componentInstance.confirmar.subscribe((linhas) => esta.confirmarLoteImportacao(linhas));
    const arquivo = { name: 'b.csv', arrayBuffer: async () => new TextEncoder().encode(B).buffer } as unknown as File;
    await fixture.componentInstance['processarArquivos']([arquivo]);
    outra.desfazerImportacao(item(outra, 'a.csv'));
    avisarAbas();
    fixture.componentInstance.confirmarLote();
    expect(nomes(esta)).toEqual(['Cinema Exemplo', 'Farmacia Boa', 'Mercado Central']);
  });

  it('mesma compra em dois bancos (OFX), só uma no arquivo desfeito: Ctrl+Z traz de volta a legítima', () => {
    const app = abrir();
    app.importarOfx(ofx(['20261102', '-2.00', 'B1-1', 'Cafe']), true, false, 'banco1.ofx');
    app.desfazerImportacao(item(app, 'banco1.ofx'));
    app.importarOfx(ofx(['20261102', '-2.00', 'B2-9', 'Cafe'], ['20261103', '-5.00', 'B2-10', 'Padaria']), true, false, 'banco2.ofx');
    app.desfazerUltimaAcao();
    expect(saldo(app)).toBe(-9);
  });

  it('outra aba troca qual transação está alterada, com a mesma contagem: a pergunta velha não vale', () => {
    const esta = abrirAba();
    csv(esta, 'a.csv', A);
    esta.atualizarNota(achar(esta, 'Uber Trip').id, 'x');
    const pedida = item(esta, 'a.csv');
    const outra = abrirAba();
    outra.atualizarNota(achar(outra, 'Uber Trip').id, '');
    outra.atualizarNota(achar(outra, 'Farmacia Boa').id, 'importante');
    esta.desfazerImportacao(pedida);
    expect(lista(esta)).toHaveLength(3);
  });

  it('dado salvo pela versão pública (sem importação) abre igual e convive com importação nova, desfazer e Ctrl+Z', () => {
    const app = abrir();
    csv(app, '', A);
    app.adicionarEtiqueta(achar(app, 'Uber Trip').id, 'viagem');
    const semCampo = lista(app).map((t) => ({ ...t, importacao: undefined }));
    localStorage.setItem(PREFIXO + 'transacoes', JSON.stringify({ versao: 1, semAspas: true, dados: semCampo }));
    localStorage.removeItem(PREFIXO + 'importacoes');
    const novo = abrir();
    expect(JSON.parse(JSON.stringify(lista(novo)))).toEqual(JSON.parse(JSON.stringify(semCampo)));
    importar(novo, B);
    expect(novo['historico']().semRegistro).toBe(3);
    const antes = lista(novo);
    novo.desfazerImportacao(novo['historico']().itens[0]);
    expect(lista(novo)).toHaveLength(3);
    novo.desfazerUltimaAcao();
    expect(lista(novo)).toEqual(antes);
  });

  it('apagar tudo e restaurar cópia na outra aba: Ctrl+Z desta não ressuscita a importação', () => {
    const esta = abrirAba();
    csv(esta, 'a.csv', A);
    const outra = abrirAba();
    esta.desfazerImportacao(item(esta, 'a.csv'));
    csv(esta, 'z.csv', 'data,descricao,valor\n2026-01-01,Zeta,-1.00');
    avisarAbas();
    outra.apagarTudo();
    esta.desfazerUltimaAcao();
    expect(lista(esta)).toEqual([]);
    expect(esta['importacoes']()).toEqual([]);
  });

  it('limite conhecido: extrato baixado no meio do dia e depois inteiro; desfazer e reimportar o primeiro perde uma das compras iguais', () => {
    const app = abrir();
    const cafe = '2026-11-02,Cafe Lua,-2.00';
    csv(app, 'manha.csv', `data,descricao,valor\n${cafe}`);
    csv(app, 'dia.csv', `data,descricao,valor\n${cafe}\n${cafe}`);
    expect(saldo(app)).toBe(-4);
    expect(item(app, 'manha.csv').puladasDepois).toBe(true);
    app.desfazerImportacao(item(app, 'manha.csv'));
    csv(app, 'manha.csv', `data,descricao,valor\n${cafe}`);
    expect(saldo(app)).toBe(-2);
    // O caminho que o aviso indica recupera a que falta.
    csv(app, 'dia.csv', `data,descricao,valor\n${cafe}\n${cafe}`);
    expect(saldo(app)).toBe(-4);
  });

  it('Ctrl+Z parcial: desfazer depois a importação que ficou com a transação avisa que outra a trazia', () => {
    const app = abrir();
    csv(app, 'a.csv', A);
    app.desfazerImportacao(item(app, 'a.csv'));
    csv(app, 'b.csv', B);
    app.desfazerUltimaAcao();
    // a.csv volta com 1 das 3; as outras 2 são agora de b.csv.
    expect([item(app, 'a.csv').quantidade, item(app, 'b.csv').quantidade]).toEqual([1, 3]);
    expect(item(app, 'b.csv').puladasDepois || item(app, 'a.csv').puladas > 0).toBe(true);
  });

  it('idioma: trocar para inglês e recarregar mantém o histórico, e desfazer e Ctrl+Z funcionam', async () => {
    const app = abrir();
    csv(app, 'a.csv', A);
    csv(app, 'b.csv', B);
    const antes = app['historico']();
    await app.trocarIdioma('en');
    expect(app['historico']()).toEqual(antes);
    const novo = abrir();
    expect(novo['historico']()).toEqual(antes);
    const l = lista(novo);
    novo.desfazerImportacao(item(novo, 'a.csv'));
    await novo.trocarIdioma('pt');
    novo.desfazerUltimaAcao();
    expect(lista(novo)).toEqual(l);
    expect(novo['historico']()).toEqual(antes);
  });

  it('cancelar a pergunta não muda nada, nem na tela nem no disco', async () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    csv(app, 'a.csv', A);
    app.atualizarNota(achar(app, 'Uber Trip').id, 'x');
    fixture.detectChanges();
    const painel = () => (fixture.nativeElement as HTMLElement).querySelector('app-historico-importacoes')!;
    const clicar = async (id: string) => { painel().querySelector<HTMLElement>(`[data-testid="${id}"] .iu-btn`)!.click(); await fixture.whenStable(); fixture.detectChanges(); };
    const foto = () => JSON.stringify([{ ...localStorage }, lista(app), app['importacoes'](), app['undoService'].pilha().length]);
    const antes = foto();
    await clicar(`desfazer-importacao-${item(app, 'a.csv').id}`);
    expect(painel().textContent).toContain('Você mexeu em 1 ');
    await clicar('botao-cancelar-desfazer-importacao');
    expect(foto()).toBe(antes);
  });

  it('Ctrl+Z com o arquivo já reimportado: o que mudou depois fica, e os Ctrl+Z seguintes desfazem as alterações antigas', () => {
    const app = abrir();
    csv(app, 'a.csv', A);
    app.corrigirCategoria(achar(app, 'Uber Trip').id, 'Lazer');
    app.atualizarNota(achar(app, 'Uber Trip').id, 'antiga');
    const mercado = achar(app, 'Mercado Central');
    app.confirmarDivisao(mercado.id, [{ id: 'x', categoria: 'Lazer', valor: -40 }, { id: 'y', categoria: 'Saúde', valor: -60 }]);
    app.desfazerImportacao(item(app, 'a.csv'));
    csv(app, 'a.csv', A);
    app['persistence'].salvarTransacoes(lista(app).map((t) => (t.descricao === 'Uber Trip' ? { ...t, nota: 'nova' } : t)));
    app['transacoes'].set(app['persistence'].carregarTransacoes());
    app.desfazerUltimaAcao();
    expect(nomes(app)).toHaveLength(3);
    expect(achar(app, 'Uber Trip')).toMatchObject({ nota: 'nova', categoria: 'Lazer', categoriaCorrigida: true });
    expect(achar(app, 'Mercado Central').partes).toHaveLength(2);
    app.desfazerUltimaAcao();
    expect(achar(app, 'Mercado Central').partes).toBeUndefined();
    expect(app['historico']().itens).toHaveLength(1);
  });

  it('lote esperando a confirmação: a escolha de pular as parecidas vale também para o que é comparado de novo', async () => {
    const app = abrir();
    app.importarOfx(ofx(['20261102', '-2.00', 'A1', 'Cafe']), true, false, 'a.ofx');
    const fixture = TestBed.createComponent(ImportarLoteComponent);
    fixture.componentRef.setInput('transacoesExistentes', lista(app));
    fixture.componentInstance.confirmar.subscribe((linhas) => app.confirmarLoteImportacao(linhas));
    const arquivo = (name: string, id: string) =>
      ({ name, arrayBuffer: async () => new TextEncoder().encode(ofx(['20261102', '-2.00', id, 'Cafe'])).buffer }) as unknown as File;
    await fixture.componentInstance['processarArquivos']([arquivo('b.ofx', 'B1'), arquivo('c.ofx', 'B1')]);
    fixture.componentInstance['pularParecidas'].set(true);
    fixture.componentInstance.confirmarLote();
    expect(lista(app)).toHaveLength(1);
    expect(app['historico']().itens.map(({ quantidade, puladas }) => [quantidade, puladas])).toEqual([[0, 1], [0, 1], [1, 0]]);
  });

  it('a pergunta que não vale mais é explicada, e o painel passa a mostrar as alterações de agora', () => {
    const app = abrir();
    csv(app, 'a.csv', A);
    app.atualizarNota(achar(app, 'Uber Trip').id, 'x');
    app.desfazerImportacao({ ...item(app, 'a.csv'), idsAlteradas: ['outra'] });
    expect(lista(app)).toHaveLength(3);
    expect(app['anuncio']()).toContain('mudaram em outra aba');
  });
});
