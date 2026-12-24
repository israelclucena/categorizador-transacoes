import { EnvironmentInjector, Type, createComponent, createEnvironmentInjector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { App } from './app';
import { CategoriesService } from './services/categories.service';
import { CategorizerService } from './services/categorizer.service';
import { MetasService } from './services/metas.service';
import { OrcamentoService } from './services/orcamento.service';
import { PersistenceService } from './services/persistence.service';
import { RecorrenciaService } from './services/recorrencia.service';
import { RulesService } from './services/rules.service';
import { UndoService } from './services/undo.service';
import { abrir, achar, baixarCopia, importar, lista, restaurarCopia, saldo } from './testes/navegador';

const CSV = 'data,descricao,valor\n2026-01-05,Mercado,-100.00\n2026-01-06,Uber,-20.00\n2026-01-07,Cinema,-5.00';
const PREFIXO = 'categorizador-transacoes:';
const DOMINIOS = ['nomes-antigos', 'categorias', 'transacoes', 'regras', 'metas', 'orcamento-mensal'];
const COM_ESTADO: Type<unknown>[] = [
  PersistenceService,
  RulesService,
  CategoriesService,
  CategorizerService,
  MetasService,
  OrcamentoService,
  RecorrenciaService,
  UndoService,
];

/** Uma aba: o app com serviços próprios sobre o mesmo localStorage. */
function abrirAba(): App {
  const injetor = createEnvironmentInjector(
    COM_ESTADO.map((servico) => ({ provide: servico, useClass: servico })),
    TestBed.inject(EnvironmentInjector),
  );
  return createComponent(App, { environmentInjector: injetor }).instance;
}

function avisarAbas(): void {
  for (const dominio of DOMINIOS) {
    window.dispatchEvent(new StorageEvent('storage', { key: PREFIXO + dominio, storageArea: localStorage }));
  }
}

const foto = (app: App) => JSON.parse(JSON.stringify([lista(app), app['regras'](), app['categorias'](), app['metas']()]));
const categoriasDaLista = (app: App) => lista(app).map((transacao) => transacao.categoria);

function renomear(app: App, de: string, para: string): void {
  app.renomearCategoria(app['categorias']().find((categoria) => categoria.nome === de)!.id, para);
}

beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.restoreAllMocks();
  TestBed.resetTestingModule();
  localStorage.clear();
});

describe('trocar o nome de duas categorias entre si', () => {
  function comNomesTrocados(): { app: App; antes: unknown } {
    const app = abrir();
    importar(app, CSV);
    app.atualizarMeta('Lazer', '10');
    app.atualizarMeta('Transporte', '20');
    app.corrigirCategoria(achar(app, 'Uber').id, 'Transporte');
    const antes = foto(app);
    renomear(app, 'Lazer', 'Temporária');
    renomear(app, 'Transporte', 'Lazer');
    renomear(app, 'Temporária', 'Transporte');
    return { app, antes };
  }

  it('transações, metas e regras acompanham, também depois de recarregar', () => {
    const { app } = comNomesTrocados();
    expect(categoriasDaLista(app)).toEqual(['Alimentação', 'Lazer', 'Transporte']);
    expect(app['metas']()).toEqual({ Transporte: 10, Lazer: 20 });

    const recarregado = abrir();
    expect(categoriasDaLista(recarregado)).toEqual(['Alimentação', 'Lazer', 'Transporte']);
    importar(recarregado, 'data,descricao,valor\n2026-02-01,Uber dois,-1.00');
    expect(achar(recarregado, 'Uber dois').categoria).toBe('Lazer');
  });

  it('desfazer as três renomeações volta ao começo', () => {
    const { app, antes } = comNomesTrocados();
    for (let vez = 0; vez < 3; vez++) {
      app.desfazerUltimaAcao();
    }
    expect(foto(app)).toEqual(antes);
  });
});

describe('desfazer depois de outra mudança', () => {
  it('meta definida depois da renomeação volta para o nome antigo junto com a categoria', () => {
    const app = abrir();
    importar(app, CSV);
    renomear(app, 'Lazer', 'LAZER');
    app.atualizarMeta('LAZER', '9');
    app.desfazerUltimaAcao();
    expect(achar(app, 'Cinema').categoria).toBe('Lazer');
    expect(app['metas']()).toEqual({ Lazer: 9 });
  });

  it('restaurar uma cópia encerra o que havia para desfazer', async () => {
    const app = abrir();
    importar(app, CSV);
    const copia = baixarCopia(app);
    app.corrigirCategoria(lista(app)[0].id, 'Lazer');
    await restaurarCopia(app, copia, 'substituir');
    const antes = foto(app);
    app.desfazerUltimaAcao();
    expect(foto(app)).toEqual(antes);
  });

  it('carregar regras de um arquivo, editar regra e renomear: tudo volta', () => {
    const app = abrir();
    importar(app, CSV);
    app.corrigirCategoria(achar(app, 'Uber').id, 'Lazer');
    app.atualizarMeta('Lazer', '7');
    const antes = foto(app);
    renomear(app, 'Lazer', 'Diversão');
    app.atualizarCategoriaRegra(app['regras']()[0].id, 'Saúde');
    app['previaCarregarRegras'].set([{ id: 'nova', padrao: 'x', categoria: 'Categoria Nova' }]);
    app['previaCarregarMetas'] = { 'Categoria Nova': 3 };
    app.confirmarCarregarRegras();
    for (let vez = 0; vez < 3; vez++) {
      app.desfazerUltimaAcao();
    }
    const depois = foto(app);
    // A categoria criada para as regras do arquivo fica: pode já estar em uso.
    depois[2] = depois[2].filter((categoria: { nome: string }) => categoria.nome !== 'Categoria Nova');
    expect(depois).toEqual(antes);
  });

  it('outra aba restaurou uma cópia: desfazer aqui não estraga saldo nem categoria', () => {
    const [esta, outra] = [abrirAba(), abrirAba()];
    importar(esta, CSV);
    avisarAbas();
    renomear(esta, 'Lazer', 'Diversão');
    avisarAbas();
    esta.corrigirCategoria(achar(esta, 'Uber').id, 'Diversão');
    avisarAbas();

    const nomeNaCopia = (nome: string) => (nome === 'Diversão' ? 'Lazer' : nome);
    outra.restaurarBackup({
      modo: 'substituir',
      pularParecidas: false,
      transacoes: lista(outra).map((transacao) => ({ ...transacao, categoria: nomeNaCopia(transacao.categoria) })),
      regras: [],
      categorias: outra['categorias']().map((categoria) => ({ ...categoria, nome: nomeNaCopia(categoria.nome) })),
      metas: { Lazer: 5 },
      preferencias: { filtroMes: 'todos', tema: 'claro', orcamentoMensal: 9 },
      orcamentoMensal: null,
      recorrentesDispensadas: null,
      importacoes: [],
      resumo: {} as never,
    });
    avisarAbas();
    for (let vez = 0; vez < 2; vez++) {
      esta.desfazerUltimaAcao();
      avisarAbas();
    }

    expect(foto(esta)).toEqual(foto(outra));
    const nomes = esta['categorias']().map((categoria) => categoria.nome);
    expect(categoriasDaLista(esta).filter((categoria) => !nomes.includes(categoria))).toEqual([]);
    expect(saldo(esta)).toBe(-125);
  });
});
