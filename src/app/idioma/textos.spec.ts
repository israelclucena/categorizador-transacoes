import { acharPortugues, frases, palavrasSoDoPortugues } from '../testes/portugues-na-tela';
import { CATEGORIAS } from '../models/transaction';
import { EN } from './textos.en';
import { PT } from './textos.pt';

/** Texto igual nos dois idiomas de propósito. */
const IGUAIS = ['categorias.status', 'comum.total', 'lote.total'];

describe('textos em português e em inglês', () => {
  const [pt, en] = [frases(PT), frases(EN)];
  const chaves = (lista: typeof pt) => lista.map(({ chave, tipo }) => `${chave} (${tipo})`).sort();

  it('têm exatamente as mesmas chaves, do mesmo tipo', () => {
    expect(chaves(en)).toEqual(chaves(pt));
    expect(pt.length).toBeGreaterThan(300);
  });

  it('a comparação percebe chave que só existe de um lado', () => {
    expect(chaves(frases({ ...EN, sobrando: 'x' }))).not.toEqual(chaves(pt));
    expect(chaves(frases({ ...EN, lista: { ...EN.lista, titulo: undefined } }))).not.toEqual(chaves(pt));
  });

  it('nenhum texto está vazio nem mostra "undefined"', () => {
    const ruins = [...pt, ...en].filter(({ textos }) => textos.some((texto) => !texto.trim() || /undefined|NaN|\[object/.test(texto)));
    expect(ruins).toEqual([]);
  });

  it('o inglês não tem português, e só repete o português onde é de propósito', () => {
    const soDoPortugues = palavrasSoDoPortugues(PT, EN);
    expect(acharPortugues(en.filter(({ chave }) => chave !== 'filtros.exemplo').flatMap(({ textos }) => textos), soDoPortugues, [])).toEqual([]);
    const repetidos = en.filter(({ textos }, indice) => textos.join() === pt[indice].textos.join()).map(({ chave }) => chave);
    expect(repetidos.sort()).toEqual(IGUAIS);
  });

  it('a busca de português acha palavra esquecida e ignora o que é da pessoa', () => {
    const soDoPortugues = palavrasSoDoPortugues(PT, EN);
    expect(acharPortugues(['Exportar CSV', 'Export CSV', 'média', 'Split Aluguel Exemplo'], soDoPortugues, ['Aluguel Exemplo'])).toEqual([
      'Exportar CSV',
      'média',
    ]);
  });

  it('toda categoria de fábrica tem nome nos dois idiomas, e em português é o próprio nome guardado', () => {
    expect(Object.keys(EN.categoriasPadrao).sort()).toEqual([...CATEGORIAS].sort());
    expect(Object.entries(PT.categoriasPadrao).every(([guardado, mostrado]) => guardado === mostrado)).toBe(true);
    expect(new Set(Object.values(EN.categoriasPadrao)).size).toBe(CATEGORIAS.length);
  });
});
