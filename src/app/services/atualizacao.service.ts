import { Injectable, inject, signal } from '@angular/core';
import { SwUpdate, VersionReadyEvent } from '@angular/service-worker';
import { filter } from 'rxjs/operators';

/**
 * Observa o service worker do Angular (ngsw) por uma versão nova já
 * baixada e pronta -- liga `disponivel` pra oferecer um recarregar
 * discreto. Sem service worker ativo (dev, build sem SW, navegador sem
 * suporte), `SwUpdate.isEnabled` é falso e `disponivel` nunca liga.
 * `optional: true` porque testes montam o componente sem
 * `provideServiceWorker()` -- sem isso, a injeção derrubaria todo spec
 * que monta `App`, não só os deste serviço.
 */
@Injectable({ providedIn: 'root' })
export class AtualizacaoService {
  private readonly swUpdate = inject(SwUpdate, { optional: true });

  readonly disponivel = signal(false);

  constructor() {
    if (this.swUpdate?.isEnabled) {
      this.swUpdate.versionUpdates
        .pipe(filter((evento): evento is VersionReadyEvent => evento.type === 'VERSION_READY'))
        .subscribe(() => this.disponivel.set(true));
    }
  }

  recarregar(): void {
    document.location.reload();
  }
}
