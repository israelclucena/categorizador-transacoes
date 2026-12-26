import { TestBed } from '@angular/core/testing';
import { CSV, falhasNasTrocas, Opcoes, TEMPO_LIMITE, TODOS } from './testes/trocas';

// Os casos sem troca entre os navegadores de trocas-entre-navegadores.spec.ts.
afterEach(() => {
  TestBed.resetTestingModule();
  localStorage.clear();
});

describe('extratos sorteados em dois navegadores', () => {
  it.each<[string, Opcoes]>([
    ['só CSV do banco', { trocar: false, formatos: CSV, editar: true }],
    ['só OFX', { trocar: false, formatos: ['ofx'], editar: true }],
    ['CSV e OFX misturados', { trocar: false, formatos: TODOS, editar: true }],
  ])(
    'saldo certo a cada passo: %s',
    async (_nome, opcoes) => {
      const falhas = await falhasNasTrocas(opcoes);
      expect(falhas.slice(0, 2), `${falhas.length} sequências falharam`).toEqual([]);
    },
    TEMPO_LIMITE,
  );
});
