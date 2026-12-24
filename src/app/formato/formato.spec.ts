import { usarTextos } from '../idioma/idioma';
import { EN } from '../idioma/textos.en';
import { PT } from '../idioma/textos.pt';
import { formatarData, formatarParaCampo, formatarPercentual, formatarReais, lerDecimal, mesPorExtenso, rotuloMes } from './formato';

/** O Intl separa "R$" do número com espaço que não quebra linha. */
const semEspacoDuro = (texto: string) => texto.replace(/\u00a0/g, ' ');

describe('formato brasileiro', () => {
  it.each([
    [2054.6, 'R$ 2.054,60'],
    [-1410.6, '-R$ 1.410,60'],
    [1234567.891, 'R$ 1.234.567,89'],
    [0, 'R$ 0,00'],
    [-0.001, 'R$ 0,00'],
    [-0.01, '-R$ 0,01'],
  ])('%d vira %s', (valor, esperado) => {
    expect(semEspacoDuro(formatarReais(valor))).toBe(esperado);
  });

  it('percentual usa vírgula e no máximo uma casa', () => {
    expect([64.83, 50, 0.04, 1234.5].map(formatarPercentual)).toEqual(['64,8', '50', '0', '1.234,5']);
  });

  it('data e mês saem por extenso do jeito que se lê aqui', () => {
    expect(formatarData('2026-01-05')).toBe('05/01/2026');
    expect(mesPorExtenso('2026-01')).toBe('janeiro de 2026');
    expect(mesPorExtenso('2026-12')).toBe('dezembro de 2026');
  });

  it.each([
    ['1.234,56', 1234.56],
    ['1234,5', 1234.5],
    ['333.33', 333.33],
    ['1.500', 1500],
    ['1.234.567', 1234567],
    ['0.125', 0.13],
    ['12,345', 12.35],
    ['-33,335', -33.34],
    ['1e3', null],
    ['0x10', null],
    ['1.23.4,5', null],
    ['1,234.56', 1234.56],
    ['-100', -100],
    ['R$ 2.054,60', 2054.6],
    ['', null],
    ['   ', null],
    ['abc', null],
    ['1,2,3', null],
  ])('lê "%s" como %s', (texto, esperado) => {
    expect(lerDecimal(texto)).toBe(esperado);
  });

  it('o que o campo mostra volta igual quando lido', () => {
    for (const valor of [1000, 0.01, 333.33, 1234567.89]) {
      expect(lerDecimal(formatarParaCampo(valor))).toBe(valor);
    }
    expect(formatarParaCampo(null)).toBe('');
  });
});

describe('formato em inglês', () => {
  beforeEach(() => usarTextos('en', EN));
  afterEach(() => usarTextos('pt', PT));

  it('a moeda continua sendo o real, com o número escrito em inglês', () => {
    expect([2054.6, -1410.6, 1234567.891, 0, -0.001].map(formatarReais)).toEqual([
      'R$2,054.60',
      '-R$1,410.60',
      'R$1,234,567.89',
      'R$0.00',
      'R$0.00',
    ]);
    expect([64.83, 50, 1234.5].map(formatarPercentual)).toEqual(['64.8', '50', '1,234.5']);
  });

  it('data e mês', () => {
    expect(formatarData('2026-01-05')).toBe('Jan 5, 2026');
    expect(formatarData('2026-12-31')).toBe('Dec 31, 2026');
    expect(formatarData('sem data')).toBe('sem data');
    expect(rotuloMes('2026-01')).toBe('Jan 2026');
    expect(mesPorExtenso('2026-01')).toBe('January 2026');
  });

  it.each([
    ['1,234.56', 1234.56],
    ['1,500', 1500],
    ['1.500', 1.5],
    ['1,234,567', 1234567],
    ['12.345', 12.35],
    ['0,125', 0.13],
    ['45,90', 45.9],
    ['1.234,56', 1234.56],
    ['R$2,054.60', 2054.6],
    ['-33.335', -33.34],
    ['1e3', null],
    ['1.234.567', null],
    ['', null],
    ['abc', null],
  ])('lê "%s" como %s', (texto, esperado) => {
    expect(lerDecimal(texto)).toBe(esperado);
  });
});

describe('ler e escrever um valor nos dois idiomas', () => {
  const VALORES = [0.01, 0.1, 1, 1.5, 12.34, 333.33, 999.99, 1000, 1500, 1234.56, 100000, 1234567.89, -45.9, -1500];

  it.each(['pt', 'en'] as const)('o que o campo mostra em %s vale o mesmo quando lido', (em) => {
    for (const valor of VALORES) {
      expect(lerDecimal(formatarParaCampo(valor, em), em)).toBe(valor);
    }
  });

  it('o mesmo texto pode valer coisas diferentes: por isso o campo é reescrito na troca', () => {
    expect([lerDecimal('1.500', 'pt'), lerDecimal('1.500', 'en')]).toEqual([1500, 1.5]);
    expect([lerDecimal('1,500', 'pt'), lerDecimal('1,500', 'en')]).toEqual([1.5, 1500]);
  });
});
