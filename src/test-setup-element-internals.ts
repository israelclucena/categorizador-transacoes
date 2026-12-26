/**
 * jsdom (usado pelo runner de testes) implementa só a parte ARIA de
 * ElementInternals — as APIs de form-association (setFormValue,
 * setValidity, states, …) não existem, e os componentes @material/web
 * (iu-select/iu-button do ng-m3) chamam essas APIs no construtor. Sem
 * este polyfill, instanciar esses custom elements em teste lança
 * `TypeError: this[internals].setFormValue is not a function`.
 */
interface ElementInternalsFormPolyfill {
  setFormValue: () => void;
  setValidity: () => void;
  checkValidity: () => boolean;
  reportValidity: () => boolean;
  states: Set<string>;
  willValidate: boolean;
  validity: ValidityState;
  validationMessage: string;
  form: HTMLFormElement | null;
}

const proto = (
  globalThis as unknown as {
    ElementInternals?: { prototype: Partial<ElementInternalsFormPolyfill> };
  }
).ElementInternals?.prototype;

if (proto && typeof proto.setFormValue !== 'function') {
  proto.setFormValue = function (): void {};
  proto.setValidity = function (): void {};
  proto.checkValidity = function (): boolean {
    return true;
  };
  proto.reportValidity = function (): boolean {
    return true;
  };
  proto.states = new Set();
  proto.willValidate = true;
  proto.validity = {} as ValidityState;
  proto.validationMessage = '';
  proto.form = null;
}

/** O jsdom também não tem animações. O menu do Material espera o fim da animação para abrir e fechar: aqui
 * ela termina na hora. */
if (typeof Element.prototype.animate !== 'function') {
  Element.prototype.animate = function (): Animation {
    const animacao = Object.assign(new EventTarget(), { cancel: () => undefined });
    queueMicrotask(() => animacao.dispatchEvent(new Event('finish')));
    return animacao as unknown as Animation;
  };
}

/** Nem responde a media queries. Os testes rodam como num computador: ponteiro fino e tela larga. */
if (typeof window.matchMedia !== 'function') {
  window.matchMedia = ((consulta: string) => ({
    matches: consulta.includes('pointer: fine'),
    media: consulta,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  })) as unknown as typeof window.matchMedia;
}
