import { DuplicatasService, LinhaImportavel, normalizarDescricao } from './duplicatas.service';
import { Transacao } from '../models/transaction';
import { LinhaCsv } from './csv-parser.service';

function transacao(parcial: Partial<Transacao> & Pick<Transacao, 'data' | 'descricao' | 'valor'>): Transacao {
  return { id: 'x', categoria: 'Outros', categoriaCorrigida: false, ...parcial };
}

describe('DuplicatasService', () => {
  const service = new DuplicatasService();

  it('sobreposição parcial: só as linhas que já estavam na lista são marcadas', () => {
    const existentes: Transacao[] = [
      transacao({ data: '2026-11-20', descricao: 'Farmacia Remedio', valor: -40 }),
      transacao({ data: '2026-11-25', descricao: 'Salario Mensal', valor: 3000 }),
    ];
    const novas: LinhaCsv[] = [
      { data: '2026-11-20', descricao: 'Farmacia Remedio', valor: -40 }, // repetida
      { data: '2026-12-01', descricao: 'Mercado Compras', valor: -210 }, // nova
      { data: '2026-12-10', descricao: 'Uber Corrida', valor: -25 }, // nova
    ];
    expect(service.detectarRepetidas(existentes, novas)).toEqual([true, false, false]);
  });

  it('arquivo idêntico: todas as linhas são marcadas como repetidas', () => {
    const existentes: Transacao[] = [
      transacao({ data: '2026-11-01', descricao: 'Mercado', valor: -200 }),
      transacao({ data: '2026-11-10', descricao: 'Uber', valor: -25 }),
    ];
    const novas: LinhaCsv[] = [
      { data: '2026-11-01', descricao: 'Mercado', valor: -200 },
      { data: '2026-11-10', descricao: 'Uber', valor: -25 },
    ];
    expect(service.detectarRepetidas(existentes, novas)).toEqual([true, true]);
  });

  it('duas compras iguais legítimas no MESMO arquivo não são tratadas como repetição uma da outra', () => {
    const existentes: Transacao[] = [];
    const novas: LinhaCsv[] = [
      { data: '2026-11-05', descricao: 'Padaria Pao', valor: -12 },
      { data: '2026-11-05', descricao: 'Padaria Pao', valor: -12 },
    ];
    expect(service.detectarRepetidas(existentes, novas)).toEqual([false, false]);
  });

  it('descrição com espaços e maiúsculas/minúsculas diferentes ainda conta como repetição', () => {
    const existentes: Transacao[] = [
      transacao({ data: '2026-11-03', descricao: 'Mercado Bom Preco', valor: -152.3 }),
    ];
    const novas: LinhaCsv[] = [{ data: '2026-11-03', descricao: '  MERCADO   bom   PRECO  ', valor: -152.3 }];
    expect(service.detectarRepetidas(existentes, novas)).toEqual([true]);
  });

  it('mesma descrição e valor em data diferente não é repetição', () => {
    const existentes: Transacao[] = [
      transacao({ data: '2026-11-10', descricao: 'Uber Corrida', valor: -25 }),
    ];
    const novas: LinhaCsv[] = [{ data: '2026-12-10', descricao: 'Uber Corrida', valor: -25 }];
    expect(service.detectarRepetidas(existentes, novas)).toEqual([false]);
  });

  it('normalizarDescricao colapsa espaços e minúsculas', () => {
    expect(normalizarDescricao('  Mercado   Bom  Preco ')).toBe('mercado bom preco');
  });

  it('mesmo identificador (FITID do OFX) marca repetição mesmo com descrição diferente', () => {
    const existentes: Transacao[] = [
      transacao({ data: '2026-11-20', descricao: 'Farmacia Remedio', valor: -40, identificador: 'FIT-1' }),
    ];
    const novas: LinhaImportavel[] = [
      { data: '2026-11-20', descricao: 'Farmacia Remedio LTDA', valor: -40, identificador: 'FIT-1' },
    ];
    expect(service.detectarRepetidas(existentes, novas)).toEqual([true]);
  });

  it('identificadores diferentes não bastam pra marcar repetição sem bater data+valor+descrição', () => {
    const existentes: Transacao[] = [
      transacao({ data: '2026-11-20', descricao: 'Farmacia Remedio', valor: -40, identificador: 'FIT-1' }),
    ];
    const novas: LinhaImportavel[] = [
      { data: '2026-12-01', descricao: 'Mercado Compras', valor: -210, identificador: 'FIT-2' },
    ];
    expect(service.detectarRepetidas(existentes, novas)).toEqual([false]);
  });

  it('OFX sobre CSV: linha sem identificador (CSV) ainda cai na heurística de data+valor+descrição contra uma transação que tem identificador (OFX)', () => {
    const existentes: Transacao[] = [
      transacao({ data: '2026-11-20', descricao: 'Farmacia Remedio', valor: -40, identificador: 'FIT-1' }),
    ];
    const novasCsv: LinhaCsv[] = [{ data: '2026-11-20', descricao: 'Farmacia Remedio', valor: -40 }];
    expect(service.detectarRepetidas(existentes, novasCsv)).toEqual([true]);
  });
});
