import { Injectable, computed, signal } from '@angular/core';

export type Tema = 'claro' | 'escuro';

const CHAVE_TEMA = 'categorizador-transacoes:tema';

/**
 * Tema claro/escuro via tokens M3 do ng-m3 (--md-sys-color-*).
 * Sem preferência salva, segue `prefers-color-scheme` do sistema (e
 * reage a mudanças dele em tempo real); ao alternar manualmente, a
 * escolha fica fixa e persiste em localStorage.
 */
@Injectable({ providedIn: 'root' })
export class TemaService {
  private readonly preferenciaSalva = signal<Tema | null>(this.carregarPreferencia());
  private readonly sistemaPrefereEscuro = signal(this.consultarSistema());

  constructor() {
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      const consulta = window.matchMedia('(prefers-color-scheme: dark)');
      consulta.addEventListener('change', (evento) => this.sistemaPrefereEscuro.set(evento.matches));
    }
  }

  readonly tema = computed<Tema>(() => this.preferenciaSalva() ?? (this.sistemaPrefereEscuro() ? 'escuro' : 'claro'));

  alternar(): void {
    const proximo: Tema = this.tema() === 'escuro' ? 'claro' : 'escuro';
    this.preferenciaSalva.set(proximo);
    this.salvarPreferencia(proximo);
  }

  /** Define o tema explicitamente (usado ao restaurar uma cópia de backup com preferências salvas). */
  definir(tema: Tema): void {
    this.preferenciaSalva.set(tema);
    this.salvarPreferencia(tema);
  }

  private carregarPreferencia(): Tema | null {
    try {
      const bruto = typeof localStorage === 'undefined' ? null : localStorage.getItem(CHAVE_TEMA);
      return bruto === 'claro' || bruto === 'escuro' ? bruto : null;
    } catch {
      return null;
    }
  }

  private salvarPreferencia(tema: Tema): void {
    try {
      localStorage.setItem(CHAVE_TEMA, tema);
    } catch {
      // cota excedida ou storage bloqueado: segue só em memória.
    }
  }

  private consultarSistema(): boolean {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return false;
    }
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  }
}
