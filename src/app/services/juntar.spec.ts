import { juntar, reaproveitar } from './juntar';

const item = (id: string, extra: Record<string, unknown> = {}) => ({ id, ...extra });
const ids = (lista: { id: string }[]) => lista.map(({ id }) => id).join('');

describe('juntar', () => {
  it('só um lado mudou: vale esse lado, inteiro', () => {
    const base = [item('a')];
    const nova = [item('a'), item('b')];
    expect(juntar(base, nova, [item('a')])).toBe(nova);
    expect(juntar(base, [item('a')], nova)).toBe(nova);
  });

  it('inclusões dos dois lados ficam: no topo quando entraram no topo, no fim quando entraram no fim', () => {
    const base = [item('a'), item('b')];
    expect(ids(juntar(base, [item('x'), ...base], [item('y'), ...base]))).toBe('yxab');
    expect(ids(juntar(base, [...base, item('x')], [...base, item('y')]))).toBe('abyx');
  });

  it('apagar vence editar, venha de que lado vier', () => {
    const base = [item('a'), item('b')];
    const editada = [item('a', { nota: 'n' }), item('b')];
    expect(ids(juntar(base, [item('b')], editada))).toBe('b');
    expect(ids(juntar(base, editada, [item('b')]))).toBe('b');
  });

  it('mesmo item: campos diferentes se somam, no mesmo campo vence o mais recente, campo apagado some', () => {
    const base = [item('a', { categoria: 'x', nota: 'n', valor: 1 })];
    const anterior = [item('a', { categoria: 'y', valor: 2 })];
    const recente = [item('a', { categoria: 'z', nota: 'n', valor: 1 })];
    expect(juntar(base, anterior, recente)).toEqual([{ id: 'a', categoria: 'z', valor: 2 }]);
  });

  it('identidade repetida não faz item sumir', () => {
    const base = [item('a', { valor: 1 }), item('a', { valor: 2 })];
    const resultado = juntar(base, [...base, item('b')], [...base, item('c')]);
    expect(resultado).toHaveLength(4);
    expect(resultado.slice(0, 2)).toEqual(base);
  });

  it('valor simples: vence quem mudou, e o mais recente quando os dois mudaram', () => {
    expect(juntar<number | null>(1, null, 1)).toBeNull();
    expect(juntar(1, 2, 3)).toBe(3);
  });
});

describe('reaproveitar', () => {
  it('mantém a referência do que não mudou e troca só o resto', () => {
    const atual = [item('a', { etiquetas: ['x'], nota: 'antiga' }), item('b', { etiquetas: ['y'] })];
    const novo = [item('c'), item('a', { etiquetas: ['x'], nota: 'nova' }), item('b', { etiquetas: ['y'] })];
    const resultado = reaproveitar<Record<string, unknown>[]>(atual, novo);
    expect(resultado).toEqual(novo);
    expect(resultado[1]['etiquetas']).toBe((atual[0] as Record<string, unknown>)['etiquetas']);
    expect(resultado[2]).toBe(atual[1]);
    expect(reaproveitar(atual, structuredClone(atual))).toBe(atual);
  });
});
