import { ComponentFixture, TestBed } from '@angular/core/testing';
import { App } from '../app';

const CSV = `data,descricao,valor
2026-01-02,Uber Exemplo,-18.40
2026-01-03,Mercado Exemplo,-152.30
2026-01-10,Pagamento Exemplo,4500.00`;

describe('teclado da tabela de transações', () => {
  let fixture: ComponentFixture<App>;

  beforeEach(async () => {
    localStorage.clear();
    localStorage.setItem('categorizador-transacoes:ajuda-vista', '1');
    await TestBed.configureTestingModule({ imports: [App] }).compileComponents();
    fixture = TestBed.createComponent(App);
    document.body.appendChild(fixture.nativeElement);
    fixture.componentInstance.importarCsv(CSV);
    await atualizar();
  });

  afterEach(() => {
    fixture.nativeElement.remove();
    localStorage.clear();
  });

  /** Desenha a tela e espera a grade perceber o que entrou e saiu dela. */
  async function atualizar(): Promise<void> {
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
  }

  const tabela = () => fixture.nativeElement.querySelector('.tabela-transacoes') as HTMLElement;
  const linhas = () => [...tabela().querySelectorAll<HTMLElement>('tbody tr:not(.linha-divisao)')];
  const controles = (linha: HTMLElement) => [
    ...linha.querySelectorAll<HTMLElement>('input, .botao-categoria, md-outlined-select, md-outlined-button'),
  ];
  const noTab = (elementos: HTMLElement[]) =>
    elementos.filter((elemento) => elemento.getAttribute('tabindex') !== '-1');
  const apertar = (key: string) =>
    document.activeElement!.dispatchEvent(
      new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }),
    );

  it('só a primeira linha entra no Tab; nenhum controle entra', () => {
    expect(linhas().map((linha) => linha.tabIndex)).toEqual([0, -1, -1]);
    expect(linhas().map((linha) => controles(linha).length)).toEqual([4, 4, 4]);
    expect(noTab(linhas().flatMap(controles))).toEqual([]);
  });

  it('Enter põe no Tab os controles da linha e só dela; Esc tira', () => {
    linhas()[1].focus();
    apertar('F2');
    expect(noTab(linhas().flatMap(controles))).toEqual(controles(linhas()[1]));

    linhas()[1].querySelector<HTMLElement>('.coluna-nota input')!.focus();
    apertar('Escape');
    expect(document.activeElement).toBe(linhas()[1]);
    expect(noTab(linhas().flatMap(controles))).toEqual([]);
  });

  it('clicar num campo já abre a edição da linha dele', () => {
    linhas()[2].querySelector<HTMLElement>('.coluna-nota input')!.focus();
    expect(linhas().map((linha) => linha.tabIndex)).toEqual([-1, -1, 0]);
    expect(noTab(linhas().flatMap(controles))).toEqual(controles(linhas()[2]));
  });

  it('as setas pulam o painel "Dividir" aberto', async () => {
    const app = fixture.componentInstance;
    app.abrirDivisao(app['transacoes']()[0].id);
    await atualizar();
    expect(tabela().querySelector('.linha-divisao')).toBeTruthy();
    linhas()[0].focus();
    apertar('ArrowDown');
    expect(document.activeElement).toBe(linhas()[1]);
    apertar('ArrowUp');
    expect(document.activeElement).toBe(linhas()[0]);
  });

  it('voltar a página com Alt+← não é da grade', () => {
    linhas()[1].focus();
    const voltar = new KeyboardEvent('keydown', {
      key: 'ArrowLeft',
      altKey: true,
      bubbles: true,
      cancelable: true,
    });
    document.activeElement!.dispatchEvent(voltar);
    expect(voltar.defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(linhas()[1]);
  });

  it('a linha em foco some com o filtro: o foco vai para a vizinha', async () => {
    linhas()[1].focus();
    fixture.componentInstance.atualizarBusca('exemplo');
    fixture.componentInstance.atualizarFiltroValorMax('-1');
    fixture.componentInstance.atualizarFiltroValorMin('-20');
    await atualizar();
    expect(linhas().length).toBe(1);
    expect(document.activeElement).toBe(linhas()[0]);
  });
});
