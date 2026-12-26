import { TestBed } from '@angular/core/testing';
import { App } from '../app';

const CSV = `data,descricao,valor
2026-01-02,Uber Exemplo,-18.40
2026-01-03,Mercado Exemplo,-152.30`;

describe('filtros marcados na tela', () => {
  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({ imports: [App] }).compileComponents();
  });
  afterEach(() => localStorage.clear());

  it.each(['filtro-categoria-Transporte', 'filtro-etiqueta-viagem', 'filtro-sem-categoria'])('%s marca e desmarca', async (testid) => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV);
    app.adicionarEtiqueta(app['transacoes']()[0].id, 'viagem');
    fixture.detectChanges();
    const caixa = fixture.nativeElement.querySelector(`[data-testid="${testid}"] md-checkbox`) as HTMLElement & { checked: boolean };
    const alternar = async (marcada: boolean) => {
      // Como o navegador faz: o Material muda `checked` e avisa com um evento que sobe pela página.
      caixa.checked = marcada;
      caixa.dispatchEvent(new Event('change', { bubbles: true }));
      fixture.detectChanges();
      return app['transacoesFiltradas']().length;
    };
    expect(await alternar(true)).toBeLessThan(2);
    expect(await alternar(false)).toBe(2);
  });
});
