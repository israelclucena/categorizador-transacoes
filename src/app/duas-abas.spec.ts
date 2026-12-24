import { Injector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { App } from './app';
import { Transacao } from './models/transaction';
import { CategoriesService } from './services/categories.service';
import { MetasService } from './services/metas.service';
import { OrcamentoService } from './services/orcamento.service';
import { PersistenceService } from './services/persistence.service';
import { RecorrenciaService } from './services/recorrencia.service';
import { RulesService } from './services/rules.service';

const PREFIXO = 'categorizador-transacoes:';
const CSV_JANEIRO = 'data,descricao,valor\n2026-01-02,Uber Trip Centro,-18.40\n2026-01-03,Mercado Bom Preco,-152.30';
const CSV_FEVEREIRO = 'data,descricao,valor\n2026-02-04,Farmacia Exemplo,-31.00\n2026-02-05,Cinema Exemplo,-42.00';

/** Outra aba: instâncias próprias dos serviços sobre o mesmo localStorage. */
function abrirOutraAba() {
  const injector = Injector.create({
    providers: [PersistenceService, RulesService, CategoriesService, MetasService, OrcamentoService, RecorrenciaService].map(
      (servico) => ({ provide: servico, useClass: servico as never }),
    ),
  });
  return {
    persistencia: injector.get(PersistenceService),
    regras: injector.get(RulesService),
    categorias: injector.get(CategoriesService),
    metas: injector.get(MetasService),
    orcamento: injector.get(OrcamentoService),
    recorrencia: injector.get(RecorrenciaService),
  };
}

/** O navegador só avisa as OUTRAS abas; no teste o aviso chega a todas, e a que gravou não muda nada. */
function avisarAbas(...dominios: string[]): void {
  for (const dominio of dominios) {
    window.dispatchEvent(new StorageEvent('storage', { key: PREFIXO + dominio, storageArea: localStorage }));
  }
}

function gravado<T>(dominio: string): T {
  return JSON.parse(localStorage.getItem(PREFIXO + dominio) ?? '{"dados":null}').dados;
}

function transacao(id: string, extra: Partial<Transacao> = {}): Transacao {
  return { id, data: '2026-01-02', descricao: `Compra ${id}`, valor: -10, categoria: 'Lazer', categoriaCorrigida: false, ...extra };
}

/** Simula a outra aba gravando a lista de transações a partir do que está no disco. */
function outraAbaGrava(mudar: (lista: Transacao[]) => Transacao[]): void {
  localStorage.setItem(PREFIXO + 'transacoes', JSON.stringify({ versao: 1, dados: mudar(gravado<Transacao[]>('transacoes') ?? []) }));
}

function criarApp() {
  const fixture = TestBed.createComponent(App);
  return { fixture, app: fixture.componentInstance };
}

const descricoes = (lista: Transacao[]) => lista.map((item) => item.descricao).sort();

beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.restoreAllMocks();
  TestBed.resetTestingModule();
  localStorage.clear();
});

describe('Duas abas — transações', () => {
  for (const comAviso of [true, false]) {
    it(`importação de uma aba fica quando a outra edita uma etiqueta (${comAviso ? 'com' : 'sem'} aviso do navegador)`, () => {
      const { app } = criarApp();
      app.importarCsv(CSV_JANEIRO);
      const [primeira] = app['transacoes']();
      outraAbaGrava((lista) => [...lista, transacao('b1', { descricao: 'Importada na outra aba' })]);
      if (comAviso) {
        avisarAbas('transacoes');
        expect(app['transacoes']()).toHaveLength(3);
      }

      app.adicionarEtiqueta(primeira.id, 'viagem');

      const disco = gravado<Transacao[]>('transacoes');
      expect(descricoes(disco)).toEqual(['Importada na outra aba', 'Mercado Bom Preco', 'Uber Trip Centro']);
      expect(disco.find((item) => item.id === primeira.id)?.etiquetas).toEqual(['viagem']);
      expect(app['transacoes']()).toEqual(disco);
    });
  }

  it('importar nas duas abas soma as duas importações', () => {
    const { app } = criarApp();
    outraAbaGrava(() => [transacao('b1', { descricao: 'Importada na outra aba' })]);
    app.importarCsv(CSV_JANEIRO);
    expect(gravado<Transacao[]>('transacoes')).toHaveLength(3);
  });

  it('a mesma transação editada nas duas: campos diferentes ficam, no mesmo campo vence a última', () => {
    const { app } = criarApp();
    app.importarCsv(CSV_JANEIRO);
    const [primeira, segunda] = app['transacoes']();
    outraAbaGrava((lista) => lista.map((item) => ({ ...item, nota: 'nota da outra aba', etiquetas: ['da outra aba'] })));

    app.adicionarEtiqueta(primeira.id, 'desta aba');

    const disco = gravado<Transacao[]>('transacoes');
    expect(disco[0]).toMatchObject({ nota: 'nota da outra aba', etiquetas: ['desta aba'] });
    expect(disco[1]).toMatchObject({ id: segunda.id, nota: 'nota da outra aba', etiquetas: ['da outra aba'] });
  });

  it('o que a outra aba apagou não volta quando esta grava, nem se esta editou o item', () => {
    const { app } = criarApp();
    app.importarCsv(CSV_JANEIRO);
    const [primeira, segunda] = app['transacoes']();
    outraAbaGrava((lista) => lista.filter((item) => item.id !== primeira.id));

    app.atualizarNota(primeira.id, 'nota tardia');

    expect(gravado<Transacao[]>('transacoes').map((item) => item.id)).toEqual([segunda.id]);
    expect(app['transacoes']().map((item) => item.id)).toEqual([segunda.id]);
  });

  it('receber mudança não grava nada (as abas não ficam respondendo uma à outra)', () => {
    const { app } = criarApp();
    app.importarCsv(CSV_JANEIRO);
    abrirOutraAba();
    outraAbaGrava((lista) => [...lista, transacao('b1')]);
    const setItem = vi.spyOn(Storage.prototype, 'setItem');

    avisarAbas('transacoes', 'regras', 'categorias', 'metas', 'orcamento-mensal', 'recorrentes-dispensadas', 'filtro-mes');

    expect(app['transacoes']()).toHaveLength(3);
    expect(setItem).not.toHaveBeenCalled();
  });

  it('voltar para uma aba que perdeu o aviso também atualiza a tela', () => {
    const { app } = criarApp();
    app.importarCsv(CSV_JANEIRO);
    outraAbaGrava((lista) => [...lista, transacao('b1')]);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(app['transacoes']()).toHaveLength(3);
  });
});

describe('Duas abas — "Apagar tudo"', () => {
  it('apagar em outra aba limpa esta, e a próxima gravação não traz nada de volta', () => {
    const { app } = criarApp();
    app.importarCsv(CSV_JANEIRO);
    const [primeira] = app['transacoes']();
    app.corrigirCategoria(primeira.id, 'Lazer');
    app.atualizarMeta('Lazer', '300');
    app['orcamentoService'].definir(2000);
    app.criarCategoria('Pets');
    app.atualizarFiltroMes('2026-01');
    const outra = abrirOutraAba();

    outra.persistencia.apagarTudo();
    avisarAbas('transacoes', 'regras', 'categorias', 'metas', 'orcamento-mensal');

    expect(app['transacoes']()).toEqual([]);
    expect(app['regras']()).toEqual([]);
    expect(app['metas']()).toEqual({});
    expect(app['orcamentoMensal']()).toBeNull();
    expect(app['categorias']().some((item) => item.nome === 'Pets')).toBe(false);
    expect(app['categorias']()).toHaveLength(7);
    expect(app['filtroMes']()).toBe('todos');
    expect(app['podeDesfazer']()).toBe(false);

    app.importarCsv(CSV_FEVEREIRO);
    expect(descricoes(gravado('transacoes'))).toEqual(['Cinema Exemplo', 'Farmacia Exemplo']);
  });

  it('localStorage.clear() em outra aba (aviso sem chave) também limpa esta', () => {
    const { app } = criarApp();
    app.importarCsv(CSV_JANEIRO);
    localStorage.clear();
    window.dispatchEvent(new StorageEvent('storage', { key: null, storageArea: localStorage }));
    expect(app['transacoes']()).toEqual([]);
  });

  it('editar antes de o aviso chegar não ressuscita o que a outra aba apagou', () => {
    const { app } = criarApp();
    app.importarCsv(CSV_JANEIRO);
    const [primeira] = app['transacoes']();
    abrirOutraAba().persistencia.apagarTudo();
    app.adicionarEtiqueta(primeira.id, 'viagem');
    expect(gravado('transacoes')).toEqual([]);
    expect(app['transacoes']()).toEqual([]);
  });

  it('apagar nesta aba apaga também o que a outra acabou de gravar', () => {
    const { app } = criarApp();
    app.importarCsv(CSV_JANEIRO);
    abrirOutraAba().regras.aprender('padaria', 'Lazer');
    app.apagarTudo();
    expect(app['regras']()).toEqual([]);
    expect(localStorage.getItem(PREFIXO + 'regras')).toBeNull();
  });
});

describe('Duas abas — desfazer na aba que recebeu a atualização', () => {
  it('desfaz a própria etiqueta e mantém o que veio da outra aba', () => {
    const { app } = criarApp();
    app.importarCsv(CSV_JANEIRO);
    const [primeira] = app['transacoes']();
    app.adicionarEtiqueta(primeira.id, 'viagem');
    outraAbaGrava((lista) => [...lista.map((item) => ({ ...item, nota: 'outra aba' })), transacao('b1')]);
    avisarAbas('transacoes');

    app.desfazerUltimaAcao();

    const disco = gravado<Transacao[]>('transacoes');
    expect(disco).toHaveLength(3);
    expect(disco[0].etiquetas).toBeUndefined();
    expect(disco[0].nota).toBe('outra aba');
  });

  it('desfazer correção ou divisão não passa por cima da mudança mais nova da outra aba', () => {
    const { app } = criarApp();
    app.importarCsv(CSV_JANEIRO);
    const [primeira, segunda] = app['transacoes']();
    app.corrigirCategoria(primeira.id, 'Lazer');
    app.confirmarDivisao(segunda.id, [
      { id: 'p1', categoria: 'Lazer', valor: -100 },
      { id: 'p2', categoria: 'Outros', valor: -52.3 },
    ]);
    outraAbaGrava((lista) =>
      lista.map((item) => (item.id === primeira.id ? { ...item, categoria: 'Saúde' } : { ...item, partes: undefined })),
    );
    avisarAbas('transacoes');

    app.desfazerUltimaAcao();
    app.desfazerUltimaAcao();

    const disco = gravado<Transacao[]>('transacoes');
    expect(disco[0].categoria).toBe('Saúde');
    expect(disco[1].partes).toBeUndefined();
  });

  it('desfazer mudança de regra mantém a regra criada na outra aba', () => {
    const { app } = criarApp();
    app.importarCsv(CSV_JANEIRO);
    const [primeira] = app['transacoes']();
    app.corrigirCategoria(primeira.id, 'Lazer');
    const outra = abrirOutraAba();
    outra.regras.aprender('padaria', 'Alimentação');
    avisarAbas('regras');
    expect(app['regras']()).toHaveLength(2);

    app.desfazerUltimaAcao();

    expect(gravado<{ padrao: string }[]>('regras').map((regra) => regra.padrao)).toEqual(['padaria']);
  });

  it('desfazer "carregar regras de arquivo" mantém a meta definida na outra aba', () => {
    const { app } = criarApp();
    app.atualizarMeta('Lazer', '100');
    app['previaCarregarRegras'].set([{ id: 'r1', padrao: 'uber', categoria: 'Transporte' }]);
    app['previaCarregarMetas'] = { Transporte: 50 };
    app.confirmarCarregarRegras();
    abrirOutraAba().metas.definir('Saúde', 70);
    avisarAbas('metas');

    app.desfazerUltimaAcao();

    expect(gravado('metas')).toEqual({ Lazer: 100, 'Saúde': 70 });
  });
});

describe('Duas abas — regras, categorias, metas, orçamento e recorrentes', () => {
  for (const comAviso of [true, false]) {
    it(`cada aba muda uma coisa e as duas ficam (${comAviso ? 'com' : 'sem'} aviso do navegador)`, () => {
      const semente = abrirOutraAba();
      semente.categorias.criar('Pets');
      semente.regras.aprender('uber', 'Transporte');
      const a = abrirOutraAba();
      const b = abrirOutraAba();

      a.regras.aprender('mercado', 'Alimentação');
      a.categorias.criar('Viagem');
      a.metas.definir('Lazer', 100);
      a.orcamento.definir(3000);
      a.recorrencia.dispensar('netflix');
      if (comAviso) {
        avisarAbas('regras', 'categorias', 'metas', 'orcamento-mensal', 'recorrentes-dispensadas');
        expect(b.regras.regras()).toEqual(a.regras.regras());
        expect(b.metas.metas()).toEqual({ Lazer: 100 });
        expect(b.orcamento.orcamento()).toBe(3000);
      }
      b.regras.aprender('padaria', 'Alimentação');
      b.categorias.criar('Presentes');
      b.metas.definir('Saúde', 50);
      b.recorrencia.dispensar('academia');

      expect(gravado<{ padrao: string }[]>('regras').map((regra) => regra.padrao)).toEqual(['padaria', 'mercado', 'uber']);
      expect(b.categorias.nomesAtivos()).toEqual(expect.arrayContaining(['Pets', 'Viagem', 'Presentes']));
      expect(gravado('metas')).toEqual({ Lazer: 100, 'Saúde': 50 });
      expect(gravado('orcamento-mensal')).toBe(3000);
      expect(gravado<string[]>('recorrentes-dispensadas').sort()).toEqual(['academia', 'netflix']);
      avisarAbas('regras', 'categorias', 'metas', 'recorrentes-dispensadas');
      expect(a.regras.regras()).toEqual(b.regras.regras());
      expect(a.categorias.categorias()).toEqual(b.categorias.categorias());
    });
  }

  it('regra, meta e orçamento removidos em uma aba não voltam pela outra', () => {
    const a = abrirOutraAba();
    const regra = a.regras.aprender('uber', 'Transporte')!;
    a.metas.definir('Lazer', 100);
    a.orcamento.definir(3000);
    const b = abrirOutraAba();

    a.regras.remover(regra.id);
    a.metas.remover('Lazer');
    a.orcamento.remover();
    b.regras.aprender('padaria', 'Alimentação');
    b.metas.definir('Saúde', 50);

    expect(gravado<{ padrao: string }[]>('regras').map((item) => item.padrao)).toEqual(['padaria']);
    expect(gravado('metas')).toEqual({ 'Saúde': 50 });
    avisarAbas('orcamento-mensal');
    expect(b.orcamento.orcamento()).toBeNull();
  });

  it('a ordem de prioridade das regras mudada em uma aba fica quando a outra cria regra', () => {
    const a = abrirOutraAba();
    a.regras.aprender('primeira', 'Lazer');
    const segunda = a.regras.aprender('segunda', 'Saúde')!;
    const b = abrirOutraAba();
    a.regras.moverParaBaixo(segunda.id);
    b.regras.aprender('terceira', 'Outros');
    expect(b.regras.regras().map((regra) => regra.padrao)).toEqual(['terceira', 'primeira', 'segunda']);
  });
});

describe('Dado que esta versão não sabe ler', () => {
  const copias = () =>
    Object.keys(localStorage)
      .filter((chave) => chave.startsWith(PREFIXO) && chave.includes(':copia-'))
      .map((chave) => localStorage.getItem(chave));
  const futuro = JSON.stringify({ versao: 99, dados: { formato: 'novo' } });

  for (const [nome, bruto] of [
    ['de versão futura', futuro],
    ['ilegível', '{isso não é json'],
    ['de forma desconhecida', JSON.stringify({ sem: 'envelope' })],
    ['com um item inválido', JSON.stringify({ versao: 1, dados: [transacao('ok'), { id: 'quebrada' }] })],
  ]) {
    it(`${nome}: vai para outra chave antes da primeira gravação`, () => {
      localStorage.setItem(PREFIXO + 'transacoes', bruto);
      const { app } = criarApp();
      expect(localStorage.getItem(PREFIXO + 'transacoes')).toBe(bruto);

      app.importarCsv(CSV_JANEIRO);
      app.importarCsv(CSV_FEVEREIRO);

      expect(copias()).toEqual([bruto]);
      expect(gravado<Transacao[]>('transacoes').length).toBeGreaterThanOrEqual(4);
    });
  }

  it('versão futura gravada por outra aba com esta aberta também é preservada', () => {
    const { app } = criarApp();
    app.importarCsv(CSV_JANEIRO);
    localStorage.setItem(PREFIXO + 'transacoes', futuro);
    avisarAbas('transacoes');
    expect(app['transacoes']()).toHaveLength(2);
    app.importarCsv(CSV_FEVEREIRO);
    expect(copias()).toEqual([futuro]);
    expect(gravado('transacoes')).toHaveLength(4);
  });

  it('sem espaço para a cópia, não grava por cima', () => {
    localStorage.setItem(PREFIXO + 'transacoes', futuro);
    const { app } = criarApp();
    const original = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, chave: string, valor: string) {
      if (chave.includes(':copia-')) {
        throw new Error('QuotaExceededError');
      }
      original.call(this, chave, valor);
    });
    app.importarCsv(CSV_JANEIRO);
    expect(localStorage.getItem(PREFIXO + 'transacoes')).toBe(futuro);
    expect(app['avisoArmazenamento']()).toContain('Não foi possível salvar');
  });

  it('"Apagar tudo" leva junto as cópias guardadas', () => {
    localStorage.setItem(PREFIXO + 'transacoes', futuro);
    const { app } = criarApp();
    app.importarCsv(CSV_JANEIRO);
    app.apagarTudo();
    expect(copias()).toEqual([]);
  });
});

describe('Armazenamento cheio', () => {
  const botao = (elemento: HTMLElement) => elemento.querySelector('[data-testid="botao-baixar-copia-armazenamento"]');

  function encherArmazenamento() {
    const original = Storage.prototype.setItem;
    return vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, chave: string, valor: string) {
      if (chave !== PREFIXO + 'filtro-mes') {
        throw new Error('QuotaExceededError');
      }
      original.call(this, chave, valor);
    });
  }

  it('mostra o botão "Baixar cópia", que baixa tudo o que está na tela', async () => {
    const { fixture, app } = criarApp();
    app.importarCsv(CSV_JANEIRO);
    fixture.detectChanges();
    expect(botao(fixture.nativeElement)).toBeNull();

    encherArmazenamento();
    app.importarCsv(CSV_FEVEREIRO);
    app.corrigirCategoria(app['transacoes']()[0].id, 'Lazer');
    app.atualizarMeta('Lazer', '300');
    app['orcamentoService'].definir(2000);
    app.criarCategoria('Pets');
    fixture.detectChanges();
    expect(gravado('transacoes')).toHaveLength(2);

    let baixado: Blob | undefined;
    URL.createObjectURL = vi.fn((blob: Blob) => ((baixado = blob), 'blob:copia')) as never;
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    (botao(fixture.nativeElement) as HTMLElement).click();

    const copia = JSON.parse(await baixado!.text());
    expect(copia.transacoes).toEqual(JSON.parse(JSON.stringify(app['transacoes']())));
    expect(copia.transacoes).toHaveLength(4);
    expect(copia.regras).toEqual(app['regras']());
    expect(copia.regras).toHaveLength(1);
    expect(copia.categorias).toEqual(app['categorias']());
    expect(copia.metas).toEqual({ Lazer: 300 });
    expect(copia.preferencias.orcamentoMensal).toBe(2000);
  });

  it('o que não coube continua na tela quando a outra aba grava, e o aviso só sai quando tudo foi salvo', () => {
    const { fixture, app } = criarApp();
    app.importarCsv(CSV_JANEIRO);
    const cheio = encherArmazenamento();
    app.importarCsv(CSV_FEVEREIRO);
    cheio.mockRestore();

    outraAbaGrava((lista) => [...lista, transacao('b1')]);
    avisarAbas('transacoes');
    expect(app['transacoes']()).toHaveLength(5);
    const cheioAinda = encherArmazenamento();
    app.atualizarFiltroMes('2026-01'); // esse coube, o resto não
    fixture.detectChanges();
    expect(botao(fixture.nativeElement)).toBeTruthy();
    cheioAinda.mockRestore();

    app.adicionarEtiqueta('b1', 'viagem');
    fixture.detectChanges();
    expect(gravado('transacoes')).toHaveLength(5);
    expect(botao(fixture.nativeElement)).toBeNull();
    expect(app['avisoArmazenamento']()).toBeNull();
    expect(gravado('importacoes')).toHaveLength(2);
  });
});
