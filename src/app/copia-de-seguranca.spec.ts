import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { App } from './app';
import { abrir, achar, baixarCopia, importar, lista, outroNavegador, restaurarCopia, saldo } from './testes/navegador';

const CSV = 'data,descricao,valor\n2026-01-05,Farmacia Central,-100.00\n2026-01-06,Uber Trip,-20.00';
const idCategoria = (app: App, nome: string) => app['categorias']().find((c) => c.nome === nome)!.id;

function abrirComExtrato(): App {
  const app = abrir();
  importar(app, CSV);
  return app;
}

beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.restoreAllMocks();
  TestBed.resetTestingModule();
  localStorage.clear();
});

describe('cópia de segurança', () => {
  it('no modo substituir devolve tudo igual, também depois de recarregar', async () => {
    const app = abrirComExtrato();
    app.confirmarDivisao(achar(app, 'Farmacia Central').id, [
      { id: 'p1', categoria: 'Alimentação', valor: -60 },
      { id: 'p2', categoria: 'Saúde', valor: -40 },
    ]);
    app.adicionarEtiqueta(achar(app, 'Uber Trip').id, 'viagem');
    app.atualizarNota(achar(app, 'Uber Trip').id, 'aeroporto');
    app.atualizarMeta('Lazer', '10');
    app['orcamentoService'].definir(2000);
    app['recorrenciaService'].dispensar('netflix');
    const json = baixarCopia(app);

    const outro = outroNavegador();
    await restaurarCopia(outro, json, 'substituir');
    expect(JSON.parse(baixarCopia(outro))).toEqual(JSON.parse(json));
    expect(JSON.parse(baixarCopia(abrir()))).toEqual(JSON.parse(json));
  });

  it('juntar traz o orçamento quando não há um definido', async () => {
    const app = abrirComExtrato();
    app['orcamentoService'].definir(2000);
    const json = baixarCopia(app);
    const outro = outroNavegador();
    expect(await restaurarCopia(outro, json, 'juntar')).toContain('O orçamento mensal da cópia será usado');
    expect(outro['orcamentoMensal']()).toBe(2000);
    expect(abrir()['orcamentoMensal']()).toBe(2000);
  });

  it('juntar mantém o orçamento atual quando ele é outro, e diz isso', async () => {
    const app = abrirComExtrato();
    app['orcamentoService'].definir(2000);
    const json = baixarCopia(app);
    app['orcamentoService'].definir(1500);
    expect(await restaurarCopia(app, json, 'juntar')).toContain('O orçamento mensal atual fica como está');
    expect(app['orcamentoMensal']()).toBe(1500);
  });

  it('juntar soma as cobranças marcadas como "Não é recorrente" às daqui', async () => {
    const app = abrirComExtrato();
    app['recorrenciaService'].dispensar('netflix');
    const json = baixarCopia(app);
    const outro = outroNavegador();
    outro['recorrenciaService'].dispensar('academia');
    await restaurarCopia(outro, json, 'juntar');
    expect([...outro['recorrentesDispensadas']()]).toEqual(['academia', 'netflix']);
  });

  it('cópia antiga, sem orçamento nem recorrentes, restaura e não apaga as recorrentes daqui', async () => {
    const copia = JSON.parse(baixarCopia(abrirComExtrato()));
    delete copia.preferencias.orcamentoMensal;
    delete copia.recorrentesDispensadas;
    const outro = outroNavegador();
    outro['recorrenciaService'].dispensar('academia');
    await restaurarCopia(outro, JSON.stringify(copia), 'substituir');
    expect([lista(outro).length, saldo(outro), outro['orcamentoMensal']()]).toEqual([2, -120, null]);
    expect([...outro['recorrentesDispensadas']()]).toEqual(['academia']);
  });

  it('juntar cópia de antes de renomear uma categoria não a duplica: o que entra usa o nome atual', async () => {
    const app = abrirComExtrato();
    app.corrigirCategoria(achar(app, 'Uber Trip').id, 'Saúde');
    app.atualizarMeta('Saúde', '50');
    const json = baixarCopia(app);

    const outro = outroNavegador();
    outro.renomearCategoria(idCategoria(outro, 'Saúde'), 'Bem-estar');
    expect(await restaurarCopia(outro, json, 'juntar')).toContain('O que está em "Saúde" na cópia entra em "Bem-estar"');

    const ids = outro['categorias']().map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(achar(outro, 'Uber Trip').categoria).toBe('Bem-estar');
    expect(outro['regras']().map((regra) => regra.categoria)).toEqual(['Bem-estar']);
    expect(outro['metas']()).toEqual({ 'Bem-estar': 50 });
  });

  it('juntar cópia de antes de editar uma regra não deixa duas regras com o mesmo id', async () => {
    const app = abrirComExtrato();
    app.corrigirCategoria(achar(app, 'Uber Trip').id, 'Lazer');
    const json = baixarCopia(app);
    app.atualizarPadraoRegra(app['regras']()[0].id, 'Uber');
    await restaurarCopia(app, json, 'juntar');
    expect(app['regras']().map((regra) => regra.padrao)).toEqual(['Uber', 'Uber Trip']);
    expect(new Set(app['regras']().map((regra) => regra.id)).size).toBe(2);
  });
});
