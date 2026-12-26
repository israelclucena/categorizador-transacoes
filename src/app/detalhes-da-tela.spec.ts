import { ComponentFixture, DeferBlockBehavior, TestBed } from '@angular/core/testing';
import { App } from './app';

const CSV = `data,descricao,valor
2026-01-05,Mercado Exemplo,-100.00
2026-01-06,Cinema Exemplo,-40.00
2026-01-25,Pagamento Folha Salario,3000.00
2026-02-05,Mercado Exemplo,-150.00
2026-02-06,Cinema Exemplo,-20.00
2026-02-25,Pagamento Folha Salario,3500.00`;

describe('detalhes da tela', () => {
  let fixture: ComponentFixture<App>;
  let app: App;
  let tela: HTMLElement;

  const el = <T extends HTMLElement>(testid: string) => tela.querySelector<T>(`[data-testid="${testid}"]`)!;
  const atualizar = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };

  beforeEach(async () => {
    localStorage.clear();
    localStorage.setItem('categorizador-transacoes:ajuda-vista', '1');
    await TestBed.configureTestingModule({ imports: [App], deferBlockBehavior: DeferBlockBehavior.Playthrough }).compileComponents();
    fixture = TestBed.createComponent(App);
    app = fixture.componentInstance;
    tela = fixture.nativeElement;
    document.body.appendChild(tela);
    app.importarCsv(CSV, true, false, 'extrato.csv');
    await atualizar();
  });

  afterEach(() => {
    tela.remove();
    localStorage.clear();
  });

  it('dividir uma despesa: o valor digitado sem o menos é a parte dela', async () => {
    const mercado = app['transacoes']()[0];
    app.abrirDivisao(mercado.id);
    await atualizar();
    const campo = el<HTMLInputElement>('dividir-transacao-valor-0');
    campo.value = '30,50';
    campo.dispatchEvent(new Event('input'));
    await atualizar();
    expect(el('dividir-transacao-valor-resto').textContent!.replace(/\s/g, ' ').trim()).toBe('-R$ 69,50');
    for (const [testid, categoria] of [['dividir-transacao-categoria-0', 'Saúde'], ['dividir-transacao-categoria-resto', 'Lazer']]) {
      const seletor = el(testid).querySelector('md-outlined-select') as HTMLElement & { value: string };
      Object.defineProperty(seletor, 'value', { value: categoria });
      seletor.dispatchEvent(new Event('change', { bubbles: true }));
    }
    el('dividir-transacao-confirmar').querySelector<HTMLElement>('.iu-btn')!.click();
    await atualizar();
    expect(app['transacoes']()[0].partes!.map(({ categoria, valor }) => [categoria, valor])).toEqual([['Saúde', -30.5], ['Lazer', -69.5]]);
  });

  it('Ctrl+Z traz de volta a única importação desfeita, com o foco no campo de arquivo', async () => {
    app.desfazerImportacao(app['historico']().itens[0]);
    await atualizar();
    expect(app['transacoes']()).toEqual([]);
    expect(document.activeElement).toBe(el('input-csv'));
    document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true }));
    expect(app['transacoes']().length).toBe(6);
  });

  it('num campo de texto, Ctrl+Z continua sendo do campo', () => {
    app.corrigirCategoria(app['transacoes']()[0].id, 'Lazer');
    el('filtro-busca').dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true }));
    expect(app['transacoes']()[0].categoria).toBe('Lazer');
  });

  it('comparação com o mês anterior: gastar mais é ruim, receber mais é bom', async () => {
    app.abrirResumoImpressao();
    await atualizar();
    const linha = (categoria: string) =>
      [...tela.querySelectorAll('[data-testid="tabela-comparativo-categorias"] tbody tr')].find((tr) => tr.textContent!.includes(categoria))!.lastElementChild!;
    expect([linha('Alimentação').textContent!.trim(), linha('Alimentação').className]).toEqual(['▲ subiu', 'comparativo-ruim']);
    expect([linha('Lazer').textContent!.trim(), linha('Lazer').className]).toEqual(['▼ caiu', 'comparativo-bom']);
    expect([linha('Salário').textContent!.trim(), linha('Salário').className]).toEqual(['▲ subiu', 'comparativo-bom']);
    const altas = [...tela.querySelectorAll('[data-testid="comparativo-maiores-altas"] li')].map((li) => li.className);
    expect(altas).toEqual(['comparativo-bom', 'comparativo-ruim']);
  });

  it('o aviso do que foi desfeito concorda com a ação', () => {
    const { id, descricao } = app['transacoes']()[0];
    const desfazer = () => {
      app.desfazerUltimaAcao();
      return app['anuncio']();
    };
    app.corrigirCategoria(id, 'Lazer');
    expect(desfazer()).toBe(`Correção de categoria de "${descricao}" desfeita.`);
    const partes = [{ id: 'a', categoria: 'Lazer', valor: -60 }, { id: 'b', categoria: 'Saúde', valor: -40 }];
    app.confirmarDivisao(id, partes);
    expect(desfazer()).toBe(`Divisão de "${descricao}" desfeita.`);
    app.confirmarDivisao(id, partes);
    app.reverterDivisao(id);
    expect(desfazer()).toBe(`Remoção da divisão de "${descricao}" desfeita.`);
    app.adicionarEtiqueta(id, 'casa');
    expect(desfazer()).toBe('Inclusão da etiqueta "casa" desfeita.');
    app.atualizarNota(id, 'x');
    expect(desfazer()).toBe(`Edição da nota de "${descricao}" desfeita.`);
    app.renomearCategoria('Lazer', 'Passeios');
    expect(desfazer()).toBe('Renomeação da categoria "Lazer" desfeita.');
  });
});
