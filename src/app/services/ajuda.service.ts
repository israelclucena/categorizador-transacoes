import { Injectable, signal } from '@angular/core';

const CHAVE_AJUDA_VISTA = 'categorizador-transacoes:ajuda-vista';

/**
 * Controla se o painel "Como usar" já foi mostrado neste navegador.
 * `deveAbrirNaPrimeiraVisita` é calculado uma vez, na criação do serviço
 * (ou seja, uma vez por recarga de página) — decide se o App abre o
 * painel automaticamente ao iniciar. Depois da primeira vez, o painel só
 * reabre pelo botão de ajuda ou pelo atalho `?`.
 */
@Injectable({ providedIn: 'root' })
export class AjudaService {
  private readonly jaVisto = signal<boolean>(this.carregarVisto());

  readonly deveAbrirNaPrimeiraVisita = !this.jaVisto();

  marcarComoVisto(): void {
    if (this.jaVisto()) {
      return;
    }
    this.jaVisto.set(true);
    this.salvarVisto();
  }

  private carregarVisto(): boolean {
    try {
      return typeof localStorage === 'undefined' ? false : localStorage.getItem(CHAVE_AJUDA_VISTA) === '1';
    } catch {
      return false;
    }
  }

  private salvarVisto(): void {
    try {
      localStorage.setItem(CHAVE_AJUDA_VISTA, '1');
    } catch {
      // storage indisponível ou cota excedida: segue sem persistir a preferência.
    }
  }
}
