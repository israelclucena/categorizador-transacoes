import { Injectable, signal } from '@angular/core';

const CHAVE_AJUDA_VISTA = 'categorizador-transacoes:ajuda-vista';

/**
 * Controla se o painel "Como usar" já foi mostrado neste navegador.
 * `deveAbrirNaPrimeiraVisita` é calculado uma vez, na criação do serviço
 * (ou seja, uma vez por recarga de página) — decide se o App abre o
 * painel automaticamente ao iniciar. Depois da primeira vez, o painel só
 * reabre pelo botão de ajuda ou pelo atalho `?`.
 *
 * Só abre sozinho onde os atalhos servem: ponteiro fino, sem tela de toque e com espaço para o painel não cobrir
 * tudo. No celular e no tablet, a primeira visita começa pelo app; o botão "Ajuda" continua lá.
 */
@Injectable({ providedIn: 'root' })
export class AjudaService {
  private readonly jaVisto = signal<boolean>(this.carregarVisto());

  readonly deveAbrirNaPrimeiraVisita = !this.jaVisto() && this.temTecladoFisico();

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

  private temTecladoFisico(): boolean {
    try {
      const vale = (consulta: string) => window.matchMedia(consulta).matches;
      return !(navigator.maxTouchPoints > 0) && !vale('(any-pointer: coarse)') && vale('(pointer: fine) and (min-width: 641px)');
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
