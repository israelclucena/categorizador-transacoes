import { vi } from 'vitest';
import { escolherIdioma, idioma, idiomaInicial, iniciarIdioma, t, usarTextos } from './idioma';
import { PT } from './textos.pt';

const CHAVE = 'categorizador-transacoes:idioma';
const navegadorEm = (lingua: string) => vi.spyOn(navigator, 'language', 'get').mockReturnValue(lingua);

describe('idioma da tela', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    usarTextos('pt', PT);
  });

  it.each([
    ['pt-BR', 'pt'],
    ['pt-PT', 'pt'],
    ['pt', 'pt'],
    ['en-US', 'en'],
    ['de-DE', 'en'],
    ['es', 'en'],
  ])('1ª visita com o navegador em %s abre em %s', (lingua, esperado) => {
    navegadorEm(lingua);
    expect(idiomaInicial()).toBe(esperado);
  });

  it('a escolha salva vale mais que o navegador; valor estranho salvo é ignorado', () => {
    navegadorEm('en-US');
    localStorage.setItem(CHAVE, 'pt');
    expect(idiomaInicial()).toBe('pt');
    localStorage.setItem(CHAVE, 'klingon');
    expect(idiomaInicial()).toBe('en');
  });

  it('com o armazenamento bloqueado, segue o navegador e ainda troca de idioma', async () => {
    navegadorEm('en-US');
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('bloqueado');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('bloqueado');
    });
    expect(idiomaInicial()).toBe('en');
    expect(await escolherIdioma('en')).toBe(true);
    expect(idioma()).toBe('en');
  });

  it('abrir no idioma do navegador não conta como escolha: nada é salvo', async () => {
    navegadorEm('en-US');
    await iniciarIdioma();
    expect(t().lista.exportarCsv).toBe('Export CSV');
    expect(localStorage.getItem(CHAVE)).toBeNull();
  });

  it('escolher troca os textos, o título da aba e o idioma declarado da página, e lembra', async () => {
    await escolherIdioma('en');
    expect([document.title, document.documentElement.lang, localStorage.getItem(CHAVE)]).toEqual(['Transaction Categorizer', 'en-US', 'en']);
    await escolherIdioma('pt');
    expect([document.title, document.documentElement.lang, localStorage.getItem(CHAVE)]).toEqual(['Categorizador de Transações', 'pt-BR', 'pt']);
  });

  it('dois cliques seguidos: vale o último', async () => {
    await Promise.all([escolherIdioma('en'), escolherIdioma('pt')]);
    expect([idioma(), localStorage.getItem(CHAVE)]).toEqual(['pt', 'pt']);
  });
});
