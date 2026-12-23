import { TestBed } from '@angular/core/testing';
import { SwUpdate, VersionEvent } from '@angular/service-worker';
import { Subject } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AtualizacaoService } from './atualizacao.service';

function configurar(isEnabled: boolean) {
  const versionUpdates = new Subject<VersionEvent>();
  TestBed.configureTestingModule({
    providers: [{ provide: SwUpdate, useValue: { isEnabled, versionUpdates } }],
  });
  return { service: TestBed.inject(AtualizacaoService), versionUpdates };
}

describe('AtualizacaoService', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('service worker desativado: disponivel nunca liga', () => {
    const { service, versionUpdates } = configurar(false);
    versionUpdates.next({ type: 'VERSION_READY' } as VersionEvent);
    expect(service.disponivel()).toBe(false);
  });

  it('VERSION_READY liga disponivel', () => {
    const { service, versionUpdates } = configurar(true);
    expect(service.disponivel()).toBe(false);

    versionUpdates.next({ type: 'VERSION_READY' } as VersionEvent);
    expect(service.disponivel()).toBe(true);
  });

  it('ignora eventos que não são VERSION_READY', () => {
    const { service, versionUpdates } = configurar(true);
    versionUpdates.next({ type: 'VERSION_DETECTED' } as VersionEvent);
    expect(service.disponivel()).toBe(false);
  });

  it('recarregar() chama location.reload()', () => {
    const { service } = configurar(true);
    const reload = vi.fn();
    vi.stubGlobal('document', { location: { reload } });

    service.recarregar();
    expect(reload).toHaveBeenCalledOnce();

    vi.unstubAllGlobals();
  });
});
