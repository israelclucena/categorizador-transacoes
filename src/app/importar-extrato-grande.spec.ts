import { ComponentFixture, TestBed } from '@angular/core/testing';
import { App } from './app';
import { exportarCsv } from './testes/navegador';

const LINHAS = 5000;
const POR_PAGINA = 50;

function extrato(quantidade: number): string {
  const linhas = Array.from({ length: quantidade }, (_, indice) => {
    const dia = String((indice % 28) + 1).padStart(2, '0');
    const mes = String((indice % 12) + 1).padStart(2, '0');
    const nome = indice % 2 === 0 ? 'Mercado' : 'Uber';
    return `2026-${mes}-${dia},${nome} numero ${indice},-1.00`;
  });
  return ['data,descricao,valor', ...linhas].join('\n');
}

// Isto roda junto de dezenas de outros arquivos de teste, às vezes numa máquina de CI fraca, então os limites
// são frouxos. Mesmo assim acusam a volta do problema: com um seletor do Material por linha, 5.000 linhas não
// terminavam em 3 minutos. O tempo que a pessoa sente é medido por scripts/e2e-extrato-grande.mjs.
const LIMITE_ABRIR_MS = 10_000;
const LIMITE_FILTRAR_MS = 5000;

describe('extrato de 5.000 linhas', () => {
  let fixture: ComponentFixture<App>;
  let app: App;
  let tela: HTMLElement;

  const cronometrar = (acao: () => void): number => {
    const inicio = performance.now();
    acao();
    fixture.detectChanges();
    return performance.now() - inicio;
  };
  const abrir = () => {
    fixture?.nativeElement.remove();
    fixture = TestBed.createComponent(App);
    app = fixture.componentInstance;
    tela = fixture.nativeElement;
    document.body.appendChild(tela);
  };
  const atualizar = async () => {
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
  };
  const linhas = () => [...tela.querySelectorAll<HTMLElement>('.tabela-transacoes tbody tr')];
  const apertar = async (key: string) => {
    document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    await atualizar();
  };
  const linhaComFoco = () => document.activeElement?.closest('tr')?.getAttribute('aria-rowindex');

  beforeEach(async () => {
    localStorage.clear();
    localStorage.setItem('categorizador-transacoes:ajuda-vista', '1');
    await TestBed.configureTestingModule({ imports: [App] }).compileComponents();
    abrir();
  });

  afterEach(() => {
    tela.remove();
    localStorage.clear();
  });

  it('importa, recarrega, busca e filtra sem travar', () => {
    expect(cronometrar(() => app.importarCsv(extrato(LINHAS)))).toBeLessThan(LIMITE_ABRIR_MS);
    expect(app['transacoes']().length).toBe(LINHAS);
    expect(cronometrar(abrir)).toBeLessThan(LIMITE_ABRIR_MS);
    expect(app['transacoes']().length).toBe(LINHAS);
    expect(linhas().length).toBe(POR_PAGINA);

    expect(cronometrar(() => app.atualizarBusca('numero 4321'))).toBeLessThan(LIMITE_FILTRAR_MS);
    expect(linhas().length).toBe(1);
    expect(cronometrar(() => app.atualizarBusca(''))).toBeLessThan(LIMITE_FILTRAR_MS);
    expect(cronometrar(() => app.atualizarFiltroCategoria({ categoria: 'Transporte', selecionada: true }))).toBeLessThan(LIMITE_FILTRAR_MS);
    expect(app['transacoesFiltradas']().length).toBe(LINHAS / 2);
  });

  it('contagem, soma, resumo e CSV são da lista inteira', () => {
    app.importarCsv(extrato(LINHAS));
    fixture.detectChanges();
    expect(app['totalFiltrado']()).toBe(-LINHAS);
    expect(app['resumoCategoriasRecorte']().reduce((soma, { quantidade }) => soma + quantidade, 0)).toBe(LINHAS);
    expect(tela.querySelector('.tabela-transacoes')!.getAttribute('aria-rowcount')).toBe(String(LINHAS + 1));
    expect(tela.querySelector('[data-testid="paginador-contagem"]')!.textContent!.trim()).toBe('1–50 de 5.000');
    expect(exportarCsv(app).trim().split('\n').length).toBe(LINHAS + 1);
  });

  it('as teclas andam pela lista inteira, não só pela página', async () => {
    app.importarCsv(extrato(120));
    await atualizar();
    linhas()[0].focus();
    await apertar('End');
    expect(linhaComFoco()).toBe('121');
    await apertar('Home');
    expect(linhaComFoco()).toBe('2');
    linhas().at(-1)!.focus();
    await apertar('ArrowDown');
    expect([linhaComFoco(), app['filtros'].pagina()]).toEqual(['52', 2]);
    await apertar('ArrowUp');
    expect([linhaComFoco(), app['filtros'].pagina()]).toEqual(['51', 1]);
    // Nas células, a coluna é mantida ao mudar de página.
    await apertar('ArrowRight');
    await apertar('ArrowRight');
    await apertar('PageDown');
    expect([linhaComFoco(), document.activeElement!.classList.contains('descricao')]).toEqual(['61', true]);
  });

  it('filtrar volta à primeira página; corrigir uma linha fica onde está', async () => {
    app.importarCsv(extrato(120));
    app['filtros'].irParaPagina(3);
    await atualizar();
    expect(linhas().length).toBe(20);
    app.corrigirCategoria(app['transacoes']()[110].id, 'Lazer');
    await atualizar();
    expect(app['filtros'].pagina()).toBe(3);
    app.atualizarBusca('mercado');
    expect(app['filtros'].pagina()).toBe(1);
  });

  it('a linha em edição que sai da tela volta sem o seletor', async () => {
    app.importarCsv(extrato(120));
    await atualizar();
    tela.querySelector<HTMLElement>('.botao-categoria')!.click();
    await atualizar();
    expect(tela.querySelectorAll('.tabela-transacoes md-outlined-select').length).toBe(1);
    app['filtros'].irParaPagina(2);
    await atualizar();
    app['filtros'].irParaPagina(1);
    await atualizar();
    expect(tela.querySelectorAll('.tabela-transacoes md-outlined-select').length).toBe(0);
  });
});
