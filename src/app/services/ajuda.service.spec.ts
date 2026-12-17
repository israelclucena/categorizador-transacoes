import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AjudaService } from './ajuda.service';

describe('AjudaService', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('sem chave salva, deve abrir na primeira visita', () => {
    const service = new AjudaService();
    expect(service.deveAbrirNaPrimeiraVisita).toBe(true);
  });

  it('marcarComoVisto() faz a próxima instância não abrir automaticamente (simula reload)', () => {
    const service = new AjudaService();
    service.marcarComoVisto();

    const novaInstancia = new AjudaService();
    expect(novaInstancia.deveAbrirNaPrimeiraVisita).toBe(false);
  });

  it('valor salvo diferente de "1" é tratado como não visto (abre de novo)', () => {
    localStorage.setItem('categorizador-transacoes:ajuda-vista', 'qualquer-coisa-invalida');
    const service = new AjudaService();
    expect(service.deveAbrirNaPrimeiraVisita).toBe(true);
  });
});
