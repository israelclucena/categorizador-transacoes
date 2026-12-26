import { TestBed } from '@angular/core/testing';
import { CSV, falhasNasTrocas, Opcoes, TEMPO_LIMITE, TODOS } from './testes/trocas';

// Só os casos em que um navegador passa CSV exportado e cópia de segurança para o outro. Os que só importam
// extratos ficam em extratos-em-dois-navegadores.spec.ts: arquivos separados rodam ao mesmo tempo.
afterEach(() => {
  TestBed.resetTestingModule();
  localStorage.clear();
});

describe('trocas sorteadas entre dois navegadores', () => {
  it.each<[string, Opcoes]>([
    ['CSV, com CSV exportado e cópia entre os dois', { trocar: true, formatos: CSV, editar: false }],
    ['CSV e OFX, com CSV exportado e cópia entre os dois', { trocar: true, formatos: TODOS, editar: false }],
    ['CSV, com trocas e transações divididas', { trocar: true, formatos: CSV, editar: true }],
    ['CSV e OFX, com trocas e transações divididas', { trocar: true, formatos: TODOS, editar: true }],
  ])(
    'saldo certo a cada passo: %s',
    async (_nome, opcoes) => {
      const falhas = await falhasNasTrocas(opcoes);
      expect(falhas.slice(0, 2), `${falhas.length} sequências falharam`).toEqual([]);
    },
    TEMPO_LIMITE,
  );
});
