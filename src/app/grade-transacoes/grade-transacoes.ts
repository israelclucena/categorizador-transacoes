import { DestroyRef, Directive, ElementRef, afterNextRender, inject, input, output } from '@angular/core';

const LINHA = 'tbody tr:not(.linha-divisao)';
/** Tudo que se edita ou aciona numa linha. */
const CONTROLES = 'input, .botao-categoria, md-outlined-select, md-outlined-button, md-input-chip';
/** Selos "editada" e "dividida": só informam, nunca param o Tab. */
const SELOS = 'md-assist-chip';
const LINHAS_POR_PAGINA = 10;

/**
 * Teclado da tabela de transações, no padrão de grade do WAI-ARIA APG: a tabela inteira é uma parada
 * de Tab. ↑/↓, Page Up/Down e Home/End andam entre as linhas; → entra nas células e ← volta para a
 * linha. Enter (ou F2) abre a edição da linha: só então os controles dela entram no Tab. Esc sai.
 *
 * A tabela só tem as linhas de uma página, mas as teclas andam pela lista inteira: passar da última linha
 * pede a página seguinte (`pedirLinha`) e o foco entra nela assim que é desenhada.
 *
 * O padrão põe o foco só em células. Aqui o Tab chega na linha inteira, que é lida de uma vez (data,
 * descrição, valor e categoria), e as células continuam alcançáveis pelas setas.
 *
 * Os controles são web components sem entrada para `tabindex`, por isso ele é escrito direto no DOM.
 * Com `tabindex="-1"` eles continuam recebendo clique, toque e leitor de tela.
 */
@Directive({
  selector: 'table[appGradeTransacoes]',
  host: {
    '(keydown)': 'aoTeclar($event)',
    '(focusin)': 'aoReceberFoco($event)',
    '(focusout)': 'aoPerderFoco($event)',
  },
})
export class GradeTransacoesDirective {
  private readonly tabela: HTMLTableElement =
    inject<ElementRef<HTMLTableElement>>(ElementRef).nativeElement;

  /** Posição, na lista inteira, da primeira linha que está na tabela. */
  readonly inicio = input(0);
  /** Quantas linhas a lista inteira tem. */
  readonly total = input(0);
  /** Pede que a linha desta posição da lista inteira venha para a tabela. */
  readonly pedirLinha = output<number>();

  /** Linha pedida que ainda não chegou, e a coluna que recebe o foco nela. */
  private esperada: { indice: number; coluna: number | null } | null = null;
  /** A linha que recebe o Tab. */
  private linha: HTMLTableRowElement | null = null;
  /** Posição dela, para escolher a vizinha quando a linha some da lista. */
  private posicao = 0;
  /** Célula em que as setas estão; null quando o foco é da linha inteira. */
  private coluna: number | null = null;
  private editando = false;
  /** Último elemento da tabela que teve o foco, e a célula dele. */
  private foco: HTMLElement | null = null;
  private celulaDoFoco: HTMLElement | null = null;

  constructor() {
    const observador = new MutationObserver(() => this.sincronizar());
    afterNextRender(() => {
      this.sincronizar();
      observador.observe(this.tabela, { childList: true, subtree: true });
    });
    inject(DestroyRef).onDestroy(() => observador.disconnect());
  }

  protected aoTeclar(event: KeyboardEvent): void {
    const alvo = event.target as HTMLElement;
    const linha = alvo.closest<HTMLTableRowElement>(LINHA);
    // Menu de categoria aberto trata as próprias teclas (inclusive o Esc que o fecha).
    if (!linha || event.defaultPrevented || event.isComposing) {
      return;
    }
    if (alvo !== linha && alvo.parentElement !== linha) {
      if (event.key === 'Escape' || event.key === 'F2') {
        event.preventDefault();
        const celula = alvo.closest<HTMLElement>('td');
        (this.coluna === null ? linha : (celula ?? linha)).focus();
      }
      return;
    }
    if (event.key === 'Enter' || event.key === 'F2') {
      event.preventDefault();
      this.editar(linha, event.key === 'Enter');
      return;
    }
    const destino = this.destino(event, linha);
    if (destino) {
      event.preventDefault();
      destino.focus();
    }
  }

  protected aoReceberFoco(event: FocusEvent): void {
    const alvo = event.target as HTMLElement;
    this.foco = alvo;
    this.celulaDoFoco = alvo.closest('td');
    const linha = alvo.closest<HTMLTableRowElement>(LINHA);
    if (!linha) {
      this.editando = false;
      this.marcar(this.linha);
      return;
    }
    const anterior = this.linha;
    const naLinha = alvo === linha;
    const naCelula = alvo.parentElement === linha;
    // Clicar ou tocar num controle também abre a edição da linha dele.
    this.editando = !naLinha && !naCelula;
    if (naCelula) {
      this.coluna = this.celulas(linha).indexOf(alvo);
    } else if (naLinha || linha !== anterior) {
      this.coluna = null;
    }
    this.linha = linha;
    this.posicao = this.linhas().indexOf(linha);
    if (anterior !== linha) {
      this.marcar(anterior);
    }
    this.marcar(linha);
  }

  protected aoPerderFoco(event: FocusEvent): void {
    const destino = event.relatedTarget as Node | null;
    if (destino) {
      if (!this.tabela.contains(destino)) {
        this.sair();
      }
      return;
    }
    // Sem destino: ou a pessoa clicou fora, ou o elemento com foco saiu da tela (ver `recuperarFoco`).
    queueMicrotask(() => {
      if (document.activeElement === document.body && this.foco?.isConnected) {
        this.sair();
      }
    });
  }

  private linhas(): HTMLTableRowElement[] {
    return Array.from(this.tabela.querySelectorAll<HTMLTableRowElement>(LINHA));
  }

  private celulas(linha: HTMLTableRowElement): HTMLElement[] {
    return Array.from(linha.children) as HTMLElement[];
  }

  /** Para onde a tecla leva; na borda, o próprio elemento. null quando a tecla não é da grade. */
  private destino(event: KeyboardEvent, linha: HTMLTableRowElement): HTMLElement | null {
    if (event.altKey || event.metaKey || event.shiftKey) {
      return null;
    }
    const coluna = this.coluna;
    const celulas = this.celulas(linha);
    const naBorda = event.key === 'Home' || event.key === 'End';
    if (event.ctrlKey && !naBorda) {
      return null;
    }
    if (naBorda && coluna !== null && !event.ctrlKey) {
      return celulas.at(event.key === 'Home' ? 0 : -1)!;
    }

    const linhas = this.linhas();
    const atual = linhas.indexOf(linha);
    const inicio = this.inicio();
    const total = Math.max(this.total(), linhas.length);
    const irPara = (indice: number, naColuna = coluna): HTMLElement => {
      const naLista = Math.max(0, Math.min(inicio + indice, total - 1));
      const alvo = linhas[naLista - inicio];
      if (!alvo) {
        this.esperada = { indice: naLista, coluna: naColuna };
        this.pedirLinha.emit(naLista);
        return naColuna === null ? linha : celulas[coluna ?? 0];
      }
      return naColuna === null ? alvo : this.celulas(alvo).at(naColuna)!;
    };
    switch (event.key) {
      case 'ArrowDown':
        return irPara(atual + 1);
      case 'ArrowUp':
        return irPara(atual - 1);
      case 'PageDown':
        return irPara(atual + LINHAS_POR_PAGINA);
      case 'PageUp':
        return irPara(atual - LINHAS_POR_PAGINA);
      case 'Home':
        return irPara(-inicio, coluna === null ? null : 0);
      case 'End':
        return irPara(total - 1 - inicio, coluna === null ? null : -1);
      case 'ArrowRight':
        return coluna === null ? celulas[0] : celulas[Math.min(coluna + 1, celulas.length - 1)];
      case 'ArrowLeft':
        return coluna === null || coluna === 0 ? linha : celulas[coluna - 1];
      default:
        return null;
    }
  }

  /** Põe os controles da linha no Tab e foca o da célula atual ou, sem um, o primeiro da linha. */
  private editar(linha: HTMLTableRowElement, abrirLista: boolean): void {
    const celula = this.coluna === null ? null : this.celulas(linha)[this.coluna];
    const controle =
      (celula && this.controleDe(celula)) ??
      this.controleDe(linha.querySelector('.coluna-categoria')!) ??
      this.controleDe(linha);
    if (!controle) {
      return;
    }
    this.editando = true;
    this.marcar(linha);
    controle.focus();
    if (abrirLista && controle.matches('.botao-categoria, md-outlined-select')) {
      controle.click();
    }
  }

  /** Nas etiquetas, o campo de digitar vem antes dos botões de remover. */
  private controleDe(raiz: HTMLElement): HTMLElement | null {
    return (
      (raiz.matches('td') && raiz.querySelector<HTMLElement>('input')) ||
      raiz.querySelector<HTMLElement>(CONTROLES)
    );
  }

  private sair(): void {
    this.coluna = null;
    this.editando = false;
    this.foco = null;
    this.celulaDoFoco = null;
    this.marcar(this.linha);
  }

  /** Linhas e controles entram e saem a cada correção, filtro ou importação. */
  private sincronizar(): void {
    const linhas = this.linhas();
    if (!this.linha?.isConnected) {
      this.linha = linhas[Math.min(this.posicao, linhas.length - 1)] ?? null;
      this.coluna = null;
      this.editando = false;
    }
    this.posicao = Math.max(0, this.linha ? linhas.indexOf(this.linha) : 0);
    linhas.forEach((linha) => this.marcar(linha));
    if (!this.focarEsperada(linhas)) {
      this.recuperarFoco();
    }
  }

  private focarEsperada(linhas: HTMLTableRowElement[]): boolean {
    const linha = this.esperada && linhas[this.esperada.indice - this.inicio()];
    if (!this.esperada || !linha) {
      return false;
    }
    const { coluna } = this.esperada;
    this.esperada = null;
    (coluna === null ? linha : this.celulas(linha).at(coluna)!).focus();
    return true;
  }

  /** O elemento com foco saiu da tela (painel "Dividir" fechado, etiqueta removida, linha que não
   * passa mais no filtro): o foco fica na mesma célula ou na linha, em vez de voltar ao topo. */
  private recuperarFoco(): void {
    if (!this.foco || this.foco.isConnected || document.activeElement !== document.body) {
      return;
    }
    const celula = this.editando && this.celulaDoFoco?.isConnected ? this.celulaDoFoco : null;
    ((celula && this.controleDe(celula)) ?? this.linha)?.focus();
  }

  private marcar(linha: HTMLTableRowElement | null): void {
    if (!linha) {
      return;
    }
    const ativa = linha === this.linha;
    const naLinha = this.coluna === null || this.editando;
    linha.tabIndex = ativa && naLinha ? 0 : -1;
    this.celulas(linha).forEach((celula, indice) => {
      celula.tabIndex = ativa && !naLinha && indice === this.coluna ? 0 : -1;
    });
    for (const controle of linha.querySelectorAll<HTMLElement>(`${CONTROLES}, ${SELOS}`)) {
      if (ativa && this.editando && !controle.matches(SELOS)) {
        controle.removeAttribute('tabindex');
      } else {
        controle.setAttribute('tabindex', '-1');
      }
    }
  }
}
