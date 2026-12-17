import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TemaService } from './tema.service';

function mockMatchMedia(prefereEscuro: boolean) {
  const listeners: Array<(evento: { matches: boolean }) => void> = [];
  const mql = {
    matches: prefereEscuro,
    addEventListener: (_: string, ouvinte: (evento: { matches: boolean }) => void) => {
      listeners.push(ouvinte);
    },
    removeEventListener: () => {},
  };
  vi.stubGlobal(
    'matchMedia',
    vi.fn().mockImplementation(() => mql),
  );
  return {
    disparar: (novoValor: boolean) => listeners.forEach((ouvinte) => ouvinte({ matches: novoValor })),
  };
}

describe('TemaService', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('sem preferência salva, segue o sistema quando ele prefere claro', () => {
    mockMatchMedia(false);
    const service = new TemaService();
    expect(service.tema()).toBe('claro');
  });

  it('sem preferência salva, segue o sistema quando ele prefere escuro', () => {
    mockMatchMedia(true);
    const service = new TemaService();
    expect(service.tema()).toBe('escuro');
  });

  it('sem preferência salva, reage em tempo real a uma mudança do sistema', () => {
    const sistema = mockMatchMedia(false);
    const service = new TemaService();
    expect(service.tema()).toBe('claro');

    sistema.disparar(true);
    expect(service.tema()).toBe('escuro');
  });

  it('alternar() troca o tema efetivo e passa a ignorar o sistema', () => {
    const sistema = mockMatchMedia(false);
    const service = new TemaService();

    service.alternar();
    expect(service.tema()).toBe('escuro');

    // preferência explícita agora manda, mesmo se o sistema mudar
    sistema.disparar(true);
    expect(service.tema()).toBe('escuro');

    service.alternar();
    expect(service.tema()).toBe('claro');
  });

  it('persiste a preferência explícita em localStorage entre instâncias (simula reload)', () => {
    mockMatchMedia(false);
    const service = new TemaService();
    service.alternar();
    expect(service.tema()).toBe('escuro');

    const novaInstancia = new TemaService();
    expect(novaInstancia.tema()).toBe('escuro');
  });

  it('preferência salva corrompida/inválida é ignorada: volta a seguir o sistema', () => {
    localStorage.setItem('categorizador-transacoes:tema', 'não-é-um-tema-válido');
    mockMatchMedia(true);

    const service = new TemaService();
    expect(service.tema()).toBe('escuro');
  });
});
