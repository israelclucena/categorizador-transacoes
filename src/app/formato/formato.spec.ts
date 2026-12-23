import { formatarData, formatarParaCampo, formatarPercentual, formatarReais, lerDecimal, mesPorExtenso } from './formato';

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
