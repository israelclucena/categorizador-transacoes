import { DuplicatasService, LinhaImportavel, normalizarDescricao } from './duplicatas.service';
import { Transacao } from '../models/transaction';
import { LinhaCsv } from './csv-parser.service';

function transacao(parcial: Partial<Transacao> & Pick<Transacao, 'data' | 'descricao' | 'valor'>): Transacao {
  return { id: 'x', categoria: 'Outros', categoriaCorrigida: false, ...parcial };
}

const detectarRepetidas = (...listas: Parameters<DuplicatasService['classificar']>) =>
  new DuplicatasService().classificar(...listas).map((situacao) => situacao === 'repetida');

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
    expect(detectarRepetidas(existentes, novas)).toEqual([true, false, false]);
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
    expect(detectarRepetidas(existentes, novas)).toEqual([true, true]);
  });

  it('duas compras iguais legítimas no MESMO arquivo não são tratadas como repetição uma da outra', () => {
    const existentes: Transacao[] = [];
    const novas: LinhaCsv[] = [
      { data: '2026-11-05', descricao: 'Padaria Pao', valor: -12 },
      { data: '2026-11-05', descricao: 'Padaria Pao', valor: -12 },
    ];
    expect(detectarRepetidas(existentes, novas)).toEqual([false, false]);
  });

  it('descrição com espaços e maiúsculas/minúsculas diferentes ainda conta como repetição', () => {
    const existentes: Transacao[] = [
      transacao({ data: '2026-11-03', descricao: 'Mercado Bom Preco', valor: -152.3 }),
    ];
    const novas: LinhaCsv[] = [{ data: '2026-11-03', descricao: '  MERCADO   bom   PRECO  ', valor: -152.3 }];
    expect(detectarRepetidas(existentes, novas)).toEqual([true]);
  });

  it('mesma descrição e valor em data diferente não é repetição', () => {
    const existentes: Transacao[] = [
      transacao({ data: '2026-11-10', descricao: 'Uber Corrida', valor: -25 }),
    ];
    const novas: LinhaCsv[] = [{ data: '2026-12-10', descricao: 'Uber Corrida', valor: -25 }];
    expect(detectarRepetidas(existentes, novas)).toEqual([false]);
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
    expect(detectarRepetidas(existentes, novas)).toEqual([true]);
  });

  it('identificadores diferentes não bastam pra marcar repetição sem bater data+valor+descrição', () => {
    const existentes: Transacao[] = [
      transacao({ data: '2026-11-20', descricao: 'Farmacia Remedio', valor: -40, identificador: 'FIT-1' }),
    ];
    const novas: LinhaImportavel[] = [
      { data: '2026-12-01', descricao: 'Mercado Compras', valor: -210, identificador: 'FIT-2' },
    ];
    expect(detectarRepetidas(existentes, novas)).toEqual([false]);
  });

  it('OFX sobre CSV: linha sem identificador (CSV) ainda cai na heurística de data+valor+descrição contra uma transação que tem identificador (OFX)', () => {
    const existentes: Transacao[] = [
      transacao({ data: '2026-11-20', descricao: 'Farmacia Remedio', valor: -40, identificador: 'FIT-1' }),
    ];
    const novasCsv: LinhaCsv[] = [{ data: '2026-11-20', descricao: 'Farmacia Remedio', valor: -40 }];
    expect(detectarRepetidas(existentes, novasCsv)).toEqual([true]);
  });

  it('sem identificador, compara por quantidade: 1 na lista e 2 no arquivo deixa entrar a segunda', () => {
    const padaria = { data: '2026-11-05', descricao: 'Padaria Pao', valor: -12 };
    expect(detectarRepetidas([transacao(padaria)], [padaria, padaria])).toEqual([true, false]);
    expect(detectarRepetidas([transacao(padaria), transacao(padaria)], [padaria, padaria])).toEqual([true, true]);
  });

  it('mesma compra com identificadores diferentes dos dois lados não é repetição', () => {
    const padaria = { data: '2026-11-05', descricao: 'Padaria Pao', valor: -12 };
    const existentes = [transacao({ ...padaria, identificador: 'FIT-1' })];
    expect(detectarRepetidas(existentes, [{ ...padaria, identificador: 'FIT-2' }])).toEqual([false]);
  });

  it.each([
    ['data', { data: '2026-12-05', valor: -12 }],
    ['valor', { data: '2026-11-05', valor: -15 }],
  ])('identificador igual com %s diferente não é repetição', (_campo, mudanca) => {
    const existentes = [transacao({ data: '2026-11-05', descricao: 'Padaria Pao', valor: -12, identificador: 'FIT-1' })];
    const nova = { descricao: 'Padaria Pao', identificador: 'FIT-1', ...mudanca };
    expect(detectarRepetidas(existentes, [nova])).toEqual([false]);
  });

  it('identificador criado pelo próprio app não conta como identificador do banco', () => {
    const padaria = { data: '2026-11-05', descricao: 'Padaria Pao', valor: -12 };
    const existentes = [transacao({ ...padaria, identificador: '1767600000000-0-abc123' })];
    expect(detectarRepetidas(existentes, [{ ...padaria, identificador: 'FIT-1' }])).toEqual([true]);
  });

  it('sem certeza, a linha é marcada como parecida; compra que o arquivo mostra ao lado da outra, não', () => {
    const padaria = { data: '2026-11-05', descricao: 'Padaria Pao', valor: -12 };
    const existentes = [transacao({ ...padaria, identificador: 'FIT-1' })];
    const comId = (identificador: string, valor = -12) => ({ ...padaria, valor, identificador });
    expect(service.classificar(existentes, [comId('FIT-2')])).toEqual(['parecida']);
    expect(service.classificar(existentes, [comId('FIT-1', -15)])).toEqual(['parecida']);
    expect(service.classificar(existentes, [comId('FIT-1'), comId('FIT-2')])).toEqual(['repetida', 'nova']);
    expect(service.classificar(existentes, [{ ...comId('FIT-1'), data: '2026-12-05' }])).toEqual(['nova']);
  });
});
