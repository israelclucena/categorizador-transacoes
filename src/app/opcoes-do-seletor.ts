/**
 * O menu do seletor do Material marca a opção ativa com `tabindex` no `md-select-option`, um elemento sem papel
 * que envolve a opção de verdade (`role="option"`). Para o leitor de tela, a lista passa a ter filhos que não são
 * opções. Aqui a marca continua na propriedade, que é o que o Material lê, e o atributo vai para a opção de
 * verdade, lá dentro: só a ativa entra no Tab, como antes.
 */
export async function corrigirOpcoesDoSeletor(): Promise<void> {
  const Elemento = await customElements.whenDefined('md-select-option');
  type Opcao = HTMLElement & { updateComplete: Promise<unknown> };
  const ativas = new WeakMap<Opcao, number>();
  Object.defineProperty(Elemento.prototype, 'tabIndex', {
    configurable: true,
    get(this: Opcao) {
      return ativas.get(this) ?? -1;
    },
    set(this: Opcao, valor: number) {
      ativas.set(this, valor);
      void this.updateComplete.then(() => this.shadowRoot?.querySelector('#item')?.setAttribute('tabindex', String(ativas.get(this))));
    },
  });
}
