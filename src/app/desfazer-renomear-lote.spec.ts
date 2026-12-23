import { TestBed } from '@angular/core/testing';
import { App } from './app';
import { CATEGORIAS, Transacao } from './models/transaction';
import { ImportarLoteService } from './services/importar-lote.service';

const PREFIXO = 'categorizador-transacoes:';
const CSV = 'data,descricao,valor\n2026-01-05,Mercado com farmacia,-100.00\n2026-01-06,Uber Trip,-20.00';

function abrir(): App {
  TestBed.resetTestingModule();
  return TestBed.createComponent(App).componentInstance;
}

const achar = (app: App, descricao: string): Transacao => app['transacoes']().find((item) => item.descricao === descricao)!;

function renomear(app: App, de: string, para: string): void {
  app.renomearCategoria(app['categorias']().find((item) => item.nome === de)!.id, para);
}

function dividir(app: App): void {
  app.confirmarDivisao(achar(app, 'Mercado com farmacia').id, [
    { id: 'p1', categoria: 'Alimentação', valor: -60 },
    { id: 'p2', categoria: 'Saúde', valor: -40 },
  ]);
}

function gravado<T>(dominio: string): T | null {
  return JSON.parse(localStorage.getItem(PREFIXO + dominio) ?? 'null')?.dados ?? null;
}

function gravar(dominio: string, dados: unknown): void {
  localStorage.setItem(PREFIXO + dominio, JSON.stringify({ versao: 1, dados }));
}

/** A outra aba muda um dado gravado, e o navegador avisa esta. */
function outraAba<T>(dominio: string, mudar: (dados: T) => T): void {
  gravar(dominio, mudar(gravado<T>(dominio)!));
  window.dispatchEvent(new StorageEvent('storage', { key: PREFIXO + dominio, storageArea: localStorage }));
}

/** A outra aba só renomeia a categoria, como faria uma aba fechada antes de atualizar as transações. */
function outraAbaRenomeia(de: string, para: string): void {
  if (!gravado('categorias')) {
    gravar('categorias', CATEGORIAS.map((nome) => ({ id: nome, nome, arquivada: false })));
  }
  outraAba<{ nome: string }[]>('categorias', (lista) => lista.map((item) => (item.nome === de ? { ...item, nome: para } : item)));
}

/** Nomes usados por transação, parte, regra ou meta que não estão na lista de categorias. */
function inexistentes(app: App): string[] {
  const nomes = new Set(app['categorias']().map((item) => item.nome));
  const usados = [...app['transacoes'](), ...app['transacoesExpandidas'](), ...app['regras']()].map((item) => item.categoria);
  return [...usados, ...Object.keys(app['metas']())].filter((nome) => !nomes.has(nome));
}

beforeEach(() => localStorage.clear());
afterEach(() => {
  TestBed.resetTestingModule();
  localStorage.clear();
});

describe('Desfazer depois de renomear categoria', () => {
  it('dividir, renomear outra categoria e desfazer as duas volta a transação inteira', () => {
    const app = abrir();
    app.importarCsv(CSV);
    dividir(app);
    renomear(app, 'Lazer', 'Diversão');

    app.desfazerUltimaAcao();
    app.desfazerUltimaAcao();

    expect(achar(app, 'Mercado com farmacia').partes).toBeUndefined();
    expect(app['anuncio']()).toContain('desfeito');
  });

  it('dividir, renomear duas categorias e desfazer as duas devolve os nomes das partes', () => {
    const app = abrir();
    app.importarCsv(CSV);
    dividir(app);
    renomear(app, 'Saúde', 'Bem-estar');
    renomear(app, 'Lazer', 'Diversão');

    app.desfazerUltimaAcao();
    app.desfazerUltimaAcao();

    expect(achar(app, 'Mercado com farmacia').partes!.map((parte) => parte.categoria)).toEqual(['Alimentação', 'Saúde']);
    expect(inexistentes(app)).toEqual([]);
  });

  it('só anuncia "desfeito" quando algo mudou', () => {
    const app = abrir();
    app.importarCsv(CSV);
    app.atualizarNota(achar(app, 'Uber Trip').id, 'aeroporto');
    outraAba<Transacao[]>('transacoes', (lista) => lista.map((item) => ({ ...item, nota: 'outra aba' })));

    app.desfazerUltimaAcao();

    expect(achar(app, 'Uber Trip').nota).toBe('outra aba');
    expect(app['anuncio']()).toContain('nada a desfazer');
    expect(app['anuncio']()).not.toContain('desfeito');
  });
});

describe('Desfazer com a categoria mexida em outra aba', () => {
  it('desfazer a renomeação leva junto a transação que a outra aba pôs na categoria', () => {
    const app = abrir();
    app.importarCsv(CSV);
    renomear(app, 'Saúde', 'Bem-estar');
    outraAba<Transacao[]>('transacoes', (lista) =>
      lista.map((item) => (item.descricao === 'Uber Trip' ? { ...item, categoria: 'Bem-estar', categoriaCorrigida: true } : item)),
    );

    app.desfazerUltimaAcao();

    expect(achar(app, 'Uber Trip').categoria).toBe('Saúde');
    expect(inexistentes(app)).toEqual([]);
  });

  it('desfazer uma correção usa o nome que a outra aba deu à categoria antiga', () => {
    const app = abrir();
    app.importarCsv(CSV);
    app.corrigirCategoria(achar(app, 'Uber Trip').id, 'Lazer');
    outraAbaRenomeia('Transporte', 'Mobilidade');

    app.desfazerUltimaAcao();

    expect(achar(app, 'Uber Trip').categoria).toBe('Mobilidade');
    expect(inexistentes(app)).toEqual([]);
  });

  it('se a outra aba renomeou de novo, desfazer mantém o nome dela e diz que não havia o que desfazer', () => {
    const app = abrir();
    app.importarCsv(CSV);
    renomear(app, 'Transporte', 'Mobilidade');
    outraAbaRenomeia('Mobilidade', 'Carro');
    outraAba<Transacao[]>('transacoes', (lista) =>
      lista.map((item) => (item.categoria === 'Mobilidade' ? { ...item, categoria: 'Carro' } : item)),
    );

    app.desfazerUltimaAcao();

    expect(achar(app, 'Uber Trip').categoria).toBe('Carro');
    expect(inexistentes(app)).toEqual([]);
    expect(app['anuncio']()).toContain('nada a desfazer');
  });

  it('desfazer não junta a categoria com outra que já existia e ficou com o nome antigo', () => {
    const app = abrir();
    app.importarCsv(CSV);
    renomear(app, 'Lazer', 'Diversão');
    outraAbaRenomeia('Transporte', 'Lazer');

    app.desfazerUltimaAcao();

    expect(app['categorias']().map((item) => item.nome)).toEqual(expect.arrayContaining(['Diversão', 'Lazer']));
    expect(app['categorias']()).toHaveLength(CATEGORIAS.length);
    expect(achar(app, 'Uber Trip').categoria).toBe('Lazer');
  });
});

describe('Nada aponta para categoria inexistente', () => {
  it('importar depois de renomear uma categoria padrão usa o nome novo', () => {
    const app = abrir();
    renomear(app, 'Transporte', 'Mobilidade');
    renomear(app, 'Outros', 'Diversos');
    app.importarCsv(`${CSV}\n2026-01-07,Coisa Qualquer,-5.00`);

    expect(achar(app, 'Uber Trip').categoria).toBe('Mobilidade');
    expect(inexistentes(app)).toEqual([]);
    app.atualizarFiltroSemCategoria(true);
    expect(app['transacoesFiltradas']().map((item) => item.descricao)).toEqual(['Coisa Qualquer']);
  });

  it('dado já salvo com nome antigo ou desconhecido é acertado ao abrir, sem gravar', () => {
    const linha = { data: '2026-01-02', descricao: 'Compra', valor: -10, categoriaCorrigida: false };
    gravar('categorias', CATEGORIAS.map((nome) => ({ id: nome, nome: nome === 'Transporte' ? 'Mobilidade' : nome, arquivada: false })));
    gravar('transacoes', [{ ...linha, id: 'a', categoria: 'Transporte' }, { ...linha, id: 'b', categoria: 'Pets' }]);
    gravar('metas', { Transporte: 50 });
    const antes = JSON.stringify(localStorage);

    const app = abrir();

    expect(app['transacoes']().map((item) => item.categoria)).toEqual(['Mobilidade', 'Pets']);
    expect(app['metas']()).toEqual({ Mobilidade: 50 });
    expect(inexistentes(app)).toEqual([]);
    expect(JSON.stringify(localStorage)).toBe(antes);

    app.atualizarNota('a', 'x');
    expect(gravado<{ nome: string }[]>('categorias')!.map((item) => item.nome)).toContain('Pets');
    expect(gravado<Transacao[]>('transacoes')![0].categoria).toBe('Mobilidade');
  });

  it('regras de arquivo com categoria que não existe aqui criam a categoria', () => {
    const app = abrir();
    app['previaCarregarRegras'].set([
      { id: 'r1', padrao: 'racao', categoria: 'Pets' },
      { id: 'r2', padrao: 'veterinario', categoria: 'pets' },
    ]);
    app.confirmarCarregarRegras();

    expect(app['regras']().map((regra) => regra.categoria)).toEqual(['Pets', 'Pets']);
    expect(app['categorias']().filter((item) => item.nome === 'Pets')).toHaveLength(1);
  });
});

describe('Lote esperando confirmação', () => {
  const DUAS_IGUAIS = 'data,descricao,valor\n2026-01-05,Padaria,-10.00\n2026-01-05,Padaria,-10.00';
  const processar = (app: App, csv: string) =>
    TestBed.inject(ImportarLoteService).processarArquivo('a.csv', csv, app['transacoes'](), []).linhasNovas;

  it('o que entrou por outro caminho enquanto isso não entra de novo, e a tela avisa', () => {
    const app = abrir();
    const novas = processar(app, `${CSV}\n2026-01-07,Cinema,-30.00`);
    app.importarCsv(CSV);

    app.confirmarLoteImportacao(novas);

    expect(app['transacoes']().map((item) => item.descricao)).toEqual(['Mercado com farmacia', 'Uber Trip', 'Cinema']);
    expect(app['anuncio']()).toContain('2 transação(ões) do lote não entraram de novo');
  });

  it('vale também para o que outra aba gravou sem esta ter sido avisada', () => {
    const app = abrir();
    const novas = processar(app, 'data,descricao,valor\n2026-01-05,Padaria,-10.00');
    gravar('transacoes', [{ id: 'b', data: '2026-01-05', descricao: 'Padaria', valor: -10, categoria: 'Alimentação', categoriaCorrigida: false }]);

    app.confirmarLoteImportacao(novas);

    expect(gravado('transacoes')).toHaveLength(1);
  });

  it('a segunda de duas compras iguais continua entrando quando a primeira já estava na lista', () => {
    const app = abrir();
    app.importarCsv('data,descricao,valor\n2026-01-05,Padaria,-10.00');

    app.confirmarLoteImportacao(processar(app, DUAS_IGUAIS));

    expect(app['transacoes']()).toHaveLength(2);
  });
});

describe('Orçamento do mês', () => {
  const agora = new Date();
  const mes = `${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, '0')}`;

  it('salário não entra como gasto, na tela e no resumo do mês', () => {
    const app = abrir();
    app['orcamentoService'].definir(2500);
    app.importarCsv(`data,descricao,valor\n${mes}-01,Salario,5000.00\n${mes}-02,Mercado,-2000.00`);

    expect(app['progressoOrcamento']()).toMatchObject({ gasto: 2000, estado: 'dentro' });
    expect(app['progressoOrcamentoMesResumo']()).toMatchObject({ gasto: 2000, estado: 'dentro' });
  });

  it('transação dividida conta pelas partes', () => {
    const app = abrir();
    app.importarCsv(`data,descricao,valor\n${mes}-02,Mercado com farmacia,-100.00\n${mes}-03,Farmacia estorno,15.00`);
    dividir(app);

    expect(app['gastoMesAtual']()).toBe(85);
  });
});
