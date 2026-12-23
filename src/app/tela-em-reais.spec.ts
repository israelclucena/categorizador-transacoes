import { ComponentFixture, DeferBlockBehavior, TestBed } from '@angular/core/testing';
import { App } from './app';
import { formatarMes } from './services/orcamento.service';

/** 2,054.60 (milhar com vírgula) ou 0.00 (duas casas depois de um ponto). */
const AMERICANO = /\d{1,3}(?:,\d{3})+(?:\.\d+)?(?![\d,])|(?<![\d.])\d+\.\d{2}(?!\d)/;
/** Duas casas depois da vírgula sem "R$" antes: dinheiro sem dizer a moeda. */
const DINHEIRO_SEM_MOEDA = /(?<!R\$\s?[\d.]*)(?<![\d.])\d[\d.]*,\d{2}(?!\d)/;

const hoje = new Date();
const mesAtual = formatarMes(hoje);
const mesPassado = formatarMes(new Date(hoje.getFullYear(), hoje.getMonth() - 1, 1));

const CSV = `data,descricao,valor
2025-01-05,Aluguel Exemplo,-1250.50
2025-01-10,Pagamento Folha Salario,4500.00
2025-02-05,Aluguel Exemplo,-1290.75
2025-02-07,Mercado Exemplo,-2300.10
2025-02-10,Pagamento Folha Salario,4500.00
${mesPassado}-01,Escola Exemplo,-1100.00
${mesAtual}-01,Escola Exemplo,-1150.00
${mesAtual}-01,Mercado Exemplo,-1234.56`;

/** Tudo o que a pessoa lê ou o leitor de tela fala: textos, rótulos, dicas e campos preenchidos. */
function textosDaTela(raiz: HTMLElement): { visiveis: string[]; campos: string[] } {
  const visiveis: string[] = [];
  const caminhador = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT);
  while (caminhador.nextNode()) {
    visiveis.push(caminhador.currentNode.textContent!.trim());
  }
  for (const elemento of raiz.querySelectorAll('*')) {
    for (const atributo of ['aria-label', 'aria-description', 'title', 'alt', 'placeholder']) {
      visiveis.push(elemento.getAttribute(atributo) ?? '');
    }
  }
  const campos = [...raiz.querySelectorAll('input')].filter((campo) => campo.type === 'text').map((campo) => campo.value);
  return { visiveis: visiveis.filter(Boolean), campos: campos.filter(Boolean) };
}

function conferirTela(fixture: ComponentFixture<App>, minimoDeValores: number): void {
  const { visiveis, campos } = textosDaTela(fixture.nativeElement);
  expect([...visiveis, ...campos].filter((texto) => AMERICANO.test(texto))).toEqual([]);
  expect(visiveis.filter((texto) => DINHEIRO_SEM_MOEDA.test(texto))).toEqual([]);
  expect(visiveis.filter((texto) => /R\$\s[\d.]+,\d{2}/.test(texto)).length).toBeGreaterThanOrEqual(minimoDeValores);
}

describe('nenhum valor em formato americano na tela', () => {
  let fixture: ComponentFixture<App>;
  let app: App;

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [App],
      deferBlockBehavior: DeferBlockBehavior.Playthrough,
    }).compileComponents();
    fixture = TestBed.createComponent(App);
    app = fixture.componentInstance;
  });

  afterEach(() => localStorage.clear());

  const mudar = (testid: string, valor: string): void => {
    const campo = (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>(`[data-testid="${testid}"]`)!;
    campo.value = valor;
    campo.dispatchEvent(new Event('change'));
    fixture.detectChanges();
  };

  it('a própria varredura reconhece os formatos errados e aceita os certos', () => {
    for (const errado of ['2,054.60', '-1,410.60', '0.00', 'total 98.32.', '1,000,000']) {
      expect(AMERICANO.test(errado), errado).toBe(true);
    }
    for (const certo of ['R$ 2.054,60', '-R$ 90,00', '64,8%', '05/01/2026', '1.234.567', 'R$ 1.200,00']) {
      expect(AMERICANO.test(certo), certo).toBe(false);
      expect(DINHEIRO_SEM_MOEDA.test(certo), certo).toBe(false);
    }
    expect(DINHEIRO_SEM_MOEDA.test('gastou 1.200,00 este mês')).toBe(true);
  });

  it('conferência antes de importar', () => {
    app.prepararImportacao(CSV);
    fixture.detectChanges();
    conferirTela(fixture, 5);
  });

  it('tela principal com orçamento, meta, etiqueta, cobrança que se repete e divisão aberta', async () => {
    app.importarCsv(CSV);
    fixture.detectChanges();
    mudar('orcamento-input', '3000.5');
    mudar('meta-input-Alimentação', '1500');
    const [primeira] = app['transacoes']();
    app.adicionarEtiqueta(primeira.id, 'casa');
    app.abrirDivisao(primeira.id);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const tela = fixture.nativeElement as HTMLElement;
    for (const testid of ['orcamento-estado', 'meta-estado-Alimentação', 'painel-recorrentes', 'painel-total-por-etiqueta', 'painel-dividir-transacao']) {
      expect(tela.querySelector(`[data-testid="${testid}"]`), testid).toBeTruthy();
    }
    expect(tela.querySelector<HTMLInputElement>('[data-testid="orcamento-input"]')!.value).toBe('3.000,50');
    conferirTela(fixture, 40);
  });

  it('resumo do mês para impressão, com comparação e metas', async () => {
    app.importarCsv(CSV);
    fixture.detectChanges();
    mudar('orcamento-input', '3000');
    mudar('meta-input-Alimentação', '1500');
    app.abrirResumoImpressao();
    app.atualizarMesResumo('2025-02');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const tela = fixture.nativeElement as HTMLElement;
    for (const testid of ['folha-resumo', 'tabela-comparativo-categorias', 'folha-resumo-metas']) {
      expect(tela.querySelector(`[data-testid="${testid}"]`), testid).toBeTruthy();
    }
    conferirTela(fixture, 20);
    const altas = tela.querySelector('[data-testid="comparativo-maiores-altas"]')!.textContent!.replace(/\s+/g, ' ');
    expect(altas).toContain('Alimentação: nova neste mês');
    expect(altas).not.toContain('subiu 0%');
  });
});

describe('resumo: maior gasto e mês do orçamento', () => {
  let fixture: ComponentFixture<App>;

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({ imports: [App] }).compileComponents();
    fixture = TestBed.createComponent(App);
  });

  afterEach(() => localStorage.clear());

  const texto = (testid: string): string | undefined =>
    (fixture.nativeElement as HTMLElement)
      .querySelector(`[data-testid="${testid}"]`)
      ?.textContent?.replace(/\s+/g, ' ')
      .trim();

  it('só com receita, diz que não houve gasto em vez de apontar o salário', () => {
    fixture.componentInstance.importarCsv('data,descricao,valor\n2025-01-10,Pagamento Folha Salario,4500.00');
    fixture.detectChanges();
    expect(fixture.componentInstance['maiorGasto']()).toBeNull();
    expect(texto('resumo-sem-gasto')).toBe('Nenhum gasto no que foi importado.');
  });

  it('sem transação no mês atual, diz qual é o mês e o que fazer, sem inventar "gasto R$ 0,00"', () => {
    fixture.componentInstance.importarCsv('data,descricao,valor\n2025-01-10,Mercado Exemplo,-45.00');
    fixture.componentInstance['orcamentoService'].definir(1000);
    fixture.detectChanges();
    expect(texto('orcamento-sem-dados')).toContain('vão até janeiro de 2025');
    expect(texto('orcamento-sem-dados')).toContain('Importe o extrato');
    expect(texto('orcamento-mes')).toMatch(/^Quanto ainda posso gastar em [a-zç]+ de \d{4}/);
    expect(texto('orcamento-gasto')).toBeUndefined();
  });

  it('com transação no mês atual, mostra o gasto e nenhum aviso', () => {
    fixture.componentInstance.importarCsv(`data,descricao,valor\n${mesAtual}-01,Mercado Exemplo,-45.00`);
    fixture.componentInstance['orcamentoService'].definir(1000);
    fixture.detectChanges();
    expect(texto('orcamento-sem-dados')).toBeUndefined();
    expect(texto('orcamento-gasto')).toContain('R$ 45,00');
  });

  it('"Importar vários arquivos" e "Seus dados" abrem vazios e se recolhem quando há transações', () => {
    fixture.detectChanges();
    const aberto = (testid: string) =>
      (fixture.nativeElement as HTMLElement).querySelector<HTMLDetailsElement>(`[data-testid="${testid}"]`)!.open;
    expect([aberto('painel-importar-lote'), aberto('painel-backup-dados')]).toEqual([true, true]);
    fixture.componentInstance.importarCsv('data,descricao,valor\n2025-01-10,Mercado Exemplo,-45.00');
    fixture.detectChanges();
    expect([aberto('painel-importar-lote'), aberto('painel-backup-dados')]).toEqual([false, false]);
  });
});
