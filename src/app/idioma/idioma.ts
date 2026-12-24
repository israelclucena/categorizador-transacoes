import { Signal, computed, signal } from '@angular/core';
import type { Textos } from './textos.pt';

export type Idioma = 'pt' | 'en';

/** Como cada idioma escreve números e datas (e o `lang` da página). */
export const LOCALES: Record<Idioma, string> = { pt: 'pt-BR', en: 'en-US' };

const CHAVE_IDIOMA = 'categorizador-transacoes:idioma';

/** Cada idioma fica num arquivo próprio: só o que está em uso é baixado para abrir o app. O outro vem
 * depois, pelo service worker, e por isso trocar de idioma também funciona sem internet. */
const CARREGAR: Record<Idioma, () => Promise<Textos>> = {
  pt: () => import('./textos.pt').then(({ PT }) => PT),
  en: () => import('./textos.en').then(({ EN }) => EN),
};

const atual = signal<{ idioma: Idioma; textos: Textos } | null>(null);

/** Idioma em uso na tela. */
export const idioma: Signal<Idioma> = computed(() => atual()?.idioma ?? 'pt');

/** Textos do idioma em uso: `t().lista.exportarCsv`. */
export const t: Signal<Textos> = computed(() => {
  const emUso = atual();
  if (!emUso) {
    throw new Error('Nenhum idioma carregado: chame iniciarIdioma() antes de abrir o app.');
  }
  return emUso.textos;
});

/** Põe na tela textos já carregados e acerta o que é da página inteira: idioma, título da aba e manifesto. */
export function usarTextos(novo: Idioma, textos: Textos): void {
  atual.set({ idioma: novo, textos });
  document.documentElement.lang = LOCALES[novo];
  document.title = textos.app.titulo;
  document.querySelector('link[rel="manifest"]')?.setAttribute('href', textos.app.manifesto);
  document.querySelector('meta[name="apple-mobile-web-app-title"]')?.setAttribute('content', textos.app.nomeCurto);
}

/** O idioma escolhido antes ou, na 1ª visita, o do navegador: português para quem usa português, inglês
 * para todos os outros. */
export function idiomaInicial(): Idioma {
  try {
    const salvo = localStorage.getItem(CHAVE_IDIOMA);
    if (salvo === 'pt' || salvo === 'en') {
      return salvo;
    }
  } catch {
    // armazenamento bloqueado: vale o idioma do navegador.
  }
  return /^pt\b/i.test(navigator.language) ? 'pt' : 'en';
}

/** Carrega o idioma inicial antes de o app abrir. Se o arquivo dele não vier, tenta o outro: melhor o app
 * no outro idioma do que uma página em branco. */
export async function iniciarIdioma(): Promise<void> {
  const inicial = idiomaInicial();
  try {
    usarTextos(inicial, await CARREGAR[inicial]());
  } catch {
    const outro = inicial === 'pt' ? 'en' : 'pt';
    usarTextos(outro, await CARREGAR[outro]());
  }
}

let ultimoPedido: Idioma | null = null;

/** Troca o idioma e lembra a escolha neste navegador. Devolve false, sem mudar nada, se os textos não
 * puderam ser carregados. Com dois cliques seguidos, vale o último. */
export async function escolherIdioma(novo: Idioma): Promise<boolean> {
  ultimoPedido = novo;
  let textos: Textos;
  try {
    textos = await CARREGAR[novo]();
  } catch {
    return false;
  }
  if (ultimoPedido !== novo) {
    return true;
  }
  usarTextos(novo, textos);
  try {
    localStorage.setItem(CHAVE_IDIOMA, novo);
  } catch {
    // sem armazenamento: a escolha vale só enquanto a página estiver aberta.
  }
  return true;
}

/** Guarda uma mensagem como função, e não como texto pronto: enquanto está na tela, ela acompanha a troca
 * de idioma. */
export function mensagem<V extends string | null>(vazia: V): (() => string | V) & { set(nova: (() => string) | null): void } {
  const guardada = signal<(() => string) | null>(null);
  const lida = computed<string | V>(() => guardada()?.() ?? vazia);
  return Object.assign(() => lida(), { set: (nova: (() => string) | null) => guardada.set(nova) });
}
