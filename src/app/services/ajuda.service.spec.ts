import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AjudaService } from './ajuda.service';

/** Um aparelho: o que ele responde sobre ponteiro, largura e toque. */
function aparelho({ fino = true, toque = false, largo = true, pontosDeToque = 0 } = {}) {
  vi.stubGlobal('matchMedia', (consulta: string) => ({
    matches: consulta.includes('coarse') ? toque : fino && largo,
  }));
  vi.stubGlobal('navigator', { maxTouchPoints: pontosDeToque });
}

describe('AjudaService', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    localStorage.clear();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('sem chave salva, deve abrir na primeira visita', () => {
    aparelho();
    const service = new AjudaService();
    expect(service.deveAbrirNaPrimeiraVisita).toBe(true);
  });

  it.each([
    ['celular', { fino: false, toque: true, largo: false, pontosDeToque: 5 }],
    ['tablet com mouse', { toque: true, pontosDeToque: 10 }],
    ['tela de toque que se diz ponteiro fino', { pontosDeToque: 5 }],
    ['janela estreita, que o painel cobriria inteira', { largo: false }],
  ])('%s: não abre sozinho', (_, caracteristicas) => {
    aparelho(caracteristicas);
    expect(new AjudaService().deveAbrirNaPrimeiraVisita).toBe(false);
  });

  it('marcarComoVisto() faz a próxima instância não abrir automaticamente (simula reload)', () => {
    aparelho();
    const service = new AjudaService();
    service.marcarComoVisto();

    const novaInstancia = new AjudaService();
    expect(novaInstancia.deveAbrirNaPrimeiraVisita).toBe(false);
  });

  it('valor salvo diferente de "1" é tratado como não visto (abre de novo)', () => {
    aparelho();
    localStorage.setItem('categorizador-transacoes:ajuda-vista', 'qualquer-coisa-invalida');
    const service = new AjudaService();
    expect(service.deveAbrirNaPrimeiraVisita).toBe(true);
  });
});
