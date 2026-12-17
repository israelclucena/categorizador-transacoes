import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { App } from './app';
import { ExportService } from './services/export.service';
import { PersistenceService } from './services/persistence.service';

const CSV_EXEMPLO = `data,descricao,valor
2026-01-02,Uber Trip Centro,-18.40
2026-01-03,Mercado Bom Preco,-152.30
2026-01-10,Pagamento Folha Salario,4500.00`;

const SELETOR_BOTAO_MWC =
  'md-filled-button, md-outlined-button, md-text-button, md-elevated-button, md-filled-tonal-button';

/** iu-button (ng-m3) renderiza o <md-*-button> real como filho do host; o clique precisa ir nele. */
function clicarBotao(host: Element): void {
  const botaoReal = host.querySelector(SELETOR_BOTAO_MWC) ?? host;
  (botaoReal as HTMLElement).click();
}

describe('App — fluxo importar → categorizar → corrigir', () => {
  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [App],
    }).compileComponents();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('cria o componente', () => {
    const fixture = TestBed.createComponent(App);
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('importa CSV e categoriza automaticamente cada transação', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;

    app.importarCsv(CSV_EXEMPLO);

    const transacoes = app['transacoes']();
    expect(transacoes.length).toBe(3);
    expect(transacoes[0].categoria).toBe('Transporte');
    expect(transacoes[1].categoria).toBe('Alimentação');
    expect(transacoes[2].categoria).toBe('Salário');
    expect(transacoes.every((t) => !t.categoriaCorrigida)).toBe(true);
  });

  it('permite corrigir a categoria de uma transação específica', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;

    app.importarCsv(CSV_EXEMPLO);
    const [primeira] = app['transacoes']();

    app.corrigirCategoria(primeira.id, 'Lazer');

    const atualizada = app['transacoes']().find((t) => t.id === primeira.id);
    expect(atualizada?.categoria).toBe('Lazer');
    expect(atualizada?.categoriaCorrigida).toBe(true);
  });

  it('calcula o total geral e por categoria', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;

    app.importarCsv(CSV_EXEMPLO);

    const totalGeral = app['totalGeral']();
    expect(totalGeral).toBeCloseTo(-18.4 - 152.3 + 4500.0, 2);
  });

  it('sinaliza erro para CSV sem linhas válidas', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;

    app.importarCsv('data,descricao,valor');

    expect(app['erro']()).toContain('CSV vazio');
    expect(app['transacoes']().length).toBe(0);
  });

  it('renderiza a tabela de transações após importar', () => {
    const fixture = TestBed.createComponent(App);
    fixture.componentInstance.importarCsv(CSV_EXEMPLO);
    fixture.detectChanges();

    const linhas = fixture.nativeElement.querySelectorAll('.painel-tabela tbody tr');
    expect(linhas.length).toBe(3);
  });

  it('mostra o botão de exportar só depois de importar transações', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-testid="botao-exportar-csv"]')).toBeNull();

    fixture.componentInstance.importarCsv(CSV_EXEMPLO);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[data-testid="botao-exportar-csv"]')).toBeTruthy();
  });

  it('exportarCsv gera CSV com a categoria corrigida da transação', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    const [primeira] = app['transacoes']();
    app.corrigirCategoria(primeira.id, 'Lazer');

    const exportService = app['exportService'];
    const csv = exportService.gerarCsv(app['transacoes']());

    expect(csv).toContain('Lazer');
    expect(csv.split('\n').length).toBe(4);
  });

  it('cada select reflete a categoria real da transação (não só o modelo)', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.componentInstance.importarCsv(CSV_EXEMPLO);
    fixture.detectChanges();

    const selects = Array.from(
      fixture.nativeElement.querySelectorAll('.painel-tabela md-outlined-select'),
    ) as Array<HTMLElement & { value: string; updateComplete: Promise<boolean> }>;
    await Promise.all(selects.map((select) => select.updateComplete));

    expect(selects.map((select) => select.value)).toEqual(['Transporte', 'Alimentação', 'Salário']);
  });

  it('mostra o resumo com o número principal grande (total geral) após importar', () => {
    const fixture = TestBed.createComponent(App);
    fixture.componentInstance.importarCsv(CSV_EXEMPLO);
    fixture.detectChanges();

    const painel = fixture.nativeElement.querySelector('[data-testid="painel-resumo"]');
    const numero = fixture.nativeElement.querySelector('[data-testid="resumo-numero-total"]');
    expect(painel).toBeTruthy();
    expect(numero?.textContent?.trim()).toContain('4,329.30');
  });

  it('identifica a maior categoria (por valor absoluto) na frase de resumo', () => {
    const fixture = TestBed.createComponent(App);
    fixture.componentInstance.importarCsv(CSV_EXEMPLO);

    const maior = fixture.componentInstance['maiorCategoria']();
    expect(maior?.[0]).toBe('Salário');
  });

  it('não mostra o painel de resumo sem transações importadas', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[data-testid="painel-resumo"]')).toBeNull();
  });

  it('categoriasOrdenadas ordena por valor absoluto, maior primeiro', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);

    const itens = app['categoriasOrdenadas']();
    expect(itens.map((item: { categoria: string }) => item.categoria)).toEqual([
      'Salário',
      'Alimentação',
      'Transporte',
    ]);
  });

  it('categoriasOrdenadas calcula o percentual de cada categoria sobre o total absoluto (soma ~100%)', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);

    const itens = app['categoriasOrdenadas']();
    const somaPercentuais = itens.reduce((soma: number, item: { percentual: number }) => soma + item.percentual, 0);
    expect(somaPercentuais).toBeCloseTo(100, 5);
    expect(itens[0].percentual).toBeGreaterThan(itens[1].percentual);
  });

  it('categoriasOrdenadas dá largura 100 à maior categoria e proporcional às demais', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);

    const itens = app['categoriasOrdenadas']();
    expect(itens[0].largura).toBe(100);
    expect(itens[1].largura).toBeLessThan(100);
    expect(itens[1].largura).toBeGreaterThan(0);
  });

  it('categoriasOrdenadas retorna lista vazia quando não há transações (zero transações)', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;

    expect(app['categoriasOrdenadas']()).toEqual([]);
    expect(app['descricaoGraficoCategorias']()).toContain('nenhuma transação');
  });

  it('o painel de gráfico não aparece no DOM quando não há transações (zero transações)', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[data-testid="painel-grafico-categorias"]')).toBeNull();
  });

  it('categoria única: percentual é 100% e a barra tem largura 100', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(
      'data,descricao,valor\n2026-01-02,Uber Trip Centro,-18.40\n2026-01-03,Uber Outra Corrida,-20.00',
    );

    const itens = app['categoriasOrdenadas']();
    expect(itens.length).toBe(1);
    expect(itens[0].categoria).toBe('Transporte');
    expect(itens[0].percentual).toBeCloseTo(100, 5);
    expect(itens[0].largura).toBe(100);
  });

  it('renderiza uma barra por categoria no gráfico', () => {
    const fixture = TestBed.createComponent(App);
    fixture.componentInstance.importarCsv(CSV_EXEMPLO);
    fixture.detectChanges();

    const barras = fixture.nativeElement.querySelectorAll('[data-testid="grafico-barras"] .barra-linha');
    expect(barras.length).toBe(3);
  });

  it('o gráfico de barras tem role="img" e aria-label com o texto alternativo dos dados', () => {
    const fixture = TestBed.createComponent(App);
    fixture.componentInstance.importarCsv(CSV_EXEMPLO);
    fixture.detectChanges();

    const grafico = fixture.nativeElement.querySelector('[data-testid="grafico-barras"]');
    expect(grafico.getAttribute('role')).toBe('img');
    const altTexto = grafico.getAttribute('aria-label');
    expect(altTexto).toContain('Salário');
    expect(altTexto).toContain('Transporte');
    expect(altTexto).toContain('Alimentação');
  });

  it('existe uma tabela equivalente ao gráfico com categoria, valor e percentual', () => {
    const fixture = TestBed.createComponent(App);
    fixture.componentInstance.importarCsv(CSV_EXEMPLO);
    fixture.detectChanges();

    const tabela = fixture.nativeElement.querySelector('[data-testid="grafico-tabela"]');
    expect(tabela).toBeTruthy();
    const linhas = tabela.querySelectorAll('tbody tr');
    expect(linhas.length).toBe(3);
    expect(tabela.textContent).toContain('Salário');
    expect(tabela.textContent).toContain('%');
  });

  it('a barra de uma categoria com total negativo usa a classe "negativo"', () => {
    const fixture = TestBed.createComponent(App);
    fixture.componentInstance.importarCsv(CSV_EXEMPLO);
    fixture.detectChanges();

    const barraTransporte = fixture.nativeElement.querySelector('[data-testid="barra-Transporte"] .barra-fill');
    expect(barraTransporte.classList.contains('negativo')).toBe(true);
    const barraSalario = fixture.nativeElement.querySelector('[data-testid="barra-Salário"] .barra-fill');
    expect(barraSalario.classList.contains('negativo')).toBe(false);
  });

  it('clicar em Exportar CSV chama o ExportService com as transações atuais', () => {
    const fixture = TestBed.createComponent(App);
    fixture.componentInstance.importarCsv(CSV_EXEMPLO);
    fixture.detectChanges();

    const exportService = TestBed.inject(ExportService);
    const gerarCsvSpy = vi.spyOn(exportService, 'gerarCsv').mockReturnValue('csv-fake');
    const baixarCsvSpy = vi.spyOn(exportService, 'baixarCsv').mockImplementation(() => {});

    const botao = fixture.nativeElement.querySelector('[data-testid="botao-exportar-csv"]');
    clicarBotao(botao);

    expect(gerarCsvSpy).toHaveBeenCalledWith(fixture.componentInstance['transacoes']());
    expect(baixarCsvSpy).toHaveBeenCalledWith('csv-fake', 'transacoes-categorizadas.csv');
  });
});

describe('App — tela de conferência de colunas antes de importar', () => {
  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [App],
    }).compileComponents();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('prepararImportacao monta prévia sem importar as transações ainda', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;

    app.prepararImportacao(CSV_EXEMPLO);

    expect(app['transacoes']().length).toBe(0);
    expect(app['previaImportacao']()).not.toBeNull();
    expect(app['previaImportacao']()?.formato.separador).toBe(',');
    expect(app['previaImportacao']()?.totalLinhas).toBe(3);
  });

  it('confirmarImportacao efetiva as transações da prévia e limpa a prévia', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;

    app.prepararImportacao(CSV_EXEMPLO);
    app.confirmarImportacao();

    expect(app['transacoes']().length).toBe(3);
    expect(app['previaImportacao']()).toBeNull();
  });

  it('cancelarImportacao descarta a prévia sem importar nada', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;

    app.prepararImportacao(CSV_EXEMPLO);
    app.cancelarImportacao();

    expect(app['previaImportacao']()).toBeNull();
    expect(app['transacoes']().length).toBe(0);
  });

  it('CSV com separador ; e vírgula decimal mostra prévia correta e importa certo ao confirmar', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    const csvPontoVirgula = 'data;descricao;valor\n15/01/2026;Supermercado;-210,15';

    app.prepararImportacao(csvPontoVirgula);
    expect(app['previaImportacao']()?.formato.separador).toBe(';');
    expect(app['previaImportacao']()?.amostra[0].valor).toBe(-210.15);

    app.confirmarImportacao();
    expect(app['transacoes']()[0].data).toBe('2026-01-15');
    expect(app['transacoes']()[0].valor).toBe(-210.15);
  });

  it('CSV com débito/crédito separados importa valor com sinal correto ao confirmar', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    const csvDebitoCredito =
      'data,descricao,debito,credito\n2026-01-05,Aluguel,1200.00,\n2026-01-10,Salario,,4500.00';

    app.prepararImportacao(csvDebitoCredito);
    app.confirmarImportacao();

    expect(app['transacoes']()[0].valor).toBe(-1200);
    expect(app['transacoes']()[1].valor).toBe(4500);
  });

  it('arquivo inválido (colunas não reconhecidas) mostra erro claro e não monta prévia', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;

    app.prepararImportacao('coluna_a,coluna_b\nx,y');

    expect(app['previaImportacao']()).toBeNull();
    expect(app['erro']()).toContain('reconhecer as colunas');
    expect(app['transacoes']().length).toBe(0);
  });

  it('renderiza o painel de conferência na tela com a tabela de mapeamento e botões de ação', () => {
    const fixture = TestBed.createComponent(App);
    fixture.componentInstance.prepararImportacao(CSV_EXEMPLO);
    fixture.detectChanges();

    const painel = fixture.nativeElement.querySelector('[data-testid="painel-conferencia"]');
    expect(painel).toBeTruthy();
    expect(fixture.nativeElement.querySelector('[data-testid="tabela-mapeamento-colunas"]')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('[data-testid="botao-confirmar-importacao"]')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('[data-testid="botao-cancelar-importacao"]')).toBeTruthy();
  });

  it('clicar em confirmar no painel de conferência efetiva a importação e esconde o painel', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.prepararImportacao(CSV_EXEMPLO);
    fixture.detectChanges();

    const botao = fixture.nativeElement.querySelector('[data-testid="botao-confirmar-importacao"]');
    clicarBotao(botao);
    fixture.detectChanges();

    expect(app['transacoes']().length).toBe(3);
    expect(fixture.nativeElement.querySelector('[data-testid="painel-conferencia"]')).toBeNull();
  });

  it('clicar em cancelar no painel de conferência esconde o painel sem importar', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.prepararImportacao(CSV_EXEMPLO);
    fixture.detectChanges();

    const botao = fixture.nativeElement.querySelector('[data-testid="botao-cancelar-importacao"]');
    clicarBotao(botao);
    fixture.detectChanges();

    expect(app['transacoes']().length).toBe(0);
    expect(fixture.nativeElement.querySelector('[data-testid="painel-conferencia"]')).toBeNull();
  });
});

describe('App — regras aprendidas a partir de correções', () => {
  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [App],
    }).compileComponents();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('corrigir uma categoria cria uma regra visível em app["regras"]', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    const [primeira] = app['transacoes']();

    app.corrigirCategoria(primeira.id, 'Lazer');

    const regras = app['regras']();
    expect(regras.length).toBe(1);
    expect(regras[0].padrao).toBe(primeira.descricao);
    expect(regras[0].categoria).toBe('Lazer');
  });

  it('regra aprendida é aplicada numa importação seguinte com a mesma descrição', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    const [primeira] = app['transacoes']();
    app.corrigirCategoria(primeira.id, 'Lazer');

    app.importarCsv(CSV_EXEMPLO);

    const novaPrimeira = app['transacoes']()[0];
    expect(novaPrimeira.categoria).toBe('Lazer');
    expect(novaPrimeira.categoriaCorrigida).toBe(false);
  });

  it('remover a regra faz a próxima importação voltar à categoria automática original', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    const [primeira] = app['transacoes']();
    app.corrigirCategoria(primeira.id, 'Lazer');
    const [regra] = app['regras']();

    app.confirmarRemoverRegra(regra.id);
    app.importarCsv(CSV_EXEMPLO);

    expect(app['transacoes']()[0].categoria).toBe('Transporte');
  });

  it('editar o padrão da regra muda o que ela casa nas próximas importações', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    const [primeira] = app['transacoes']();
    app.corrigirCategoria(primeira.id, 'Lazer');
    const [regra] = app['regras']();

    app.atualizarPadraoRegra(regra.id, 'uber');
    app.importarCsv('data,descricao,valor\n2026-02-01,Uber Outra Corrida,-20.00');

    expect(app['transacoes']()[0].categoria).toBe('Lazer');
  });

  it('conflito entre regras: a de maior prioridade (criada depois) vence na próxima importação', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    const [uber, mercado] = app['transacoes']();
    app.corrigirCategoria(uber.id, 'Lazer');
    app.atualizarPadraoRegra(app['regras']()[0].id, 'trip');
    app.corrigirCategoria(mercado.id, 'Saúde');
    app.atualizarPadraoRegra(app['regras']()[0].id, 'bom preco');

    app.importarCsv(
      'data,descricao,valor\n2026-02-01,Uber Trip Bom Preco Loja,-50.00',
    );

    expect(app['transacoes']()[0].categoria).toBe('Saúde');
  });

  it('mover a regra perdedora para o topo inverte o resultado do conflito', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    const [uber, mercado] = app['transacoes']();
    app.corrigirCategoria(uber.id, 'Lazer');
    app.atualizarPadraoRegra(app['regras']()[0].id, 'trip');
    app.corrigirCategoria(mercado.id, 'Saúde');
    app.atualizarPadraoRegra(app['regras']()[0].id, 'bom preco');
    const regraTrip = app['regras']().find((r) => r.padrao === 'trip')!;

    app.moverRegraParaCima(regraTrip.id);
    app.importarCsv('data,descricao,valor\n2026-02-01,Uber Trip Bom Preco Loja,-50.00');

    expect(app['transacoes']()[0].categoria).toBe('Lazer');
  });

  it('renderiza o painel de regras na tela e permite remover uma regra pelo botão', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    const [primeira] = app['transacoes']();
    app.corrigirCategoria(primeira.id, 'Lazer');
    fixture.detectChanges();

    const painel = fixture.nativeElement.querySelector('[data-testid="painel-regras"]');
    expect(painel).toBeTruthy();
    const [regra] = app['regras']();
    const botaoRemover = fixture.nativeElement.querySelector(
      `[data-testid="regra-remover-${regra.id}"]`,
    );
    expect(botaoRemover).toBeTruthy();

    clicarBotao(botaoRemover);
    fixture.detectChanges();

    const botaoConfirmar = fixture.nativeElement.querySelector(
      `[data-testid="confirmar-remover-regra-${regra.id}"]`,
    );
    expect(botaoConfirmar).toBeTruthy();

    clicarBotao(botaoConfirmar);
    fixture.detectChanges();

    expect(app['regras']().length).toBe(0);
    expect(fixture.nativeElement.querySelector('.regras-vazio')).toBeTruthy();
  });

  it('o botão "Remover" de uma regra só pede confirmação; cancelar não remove nada', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    const [primeira] = app['transacoes']();
    app.corrigirCategoria(primeira.id, 'Lazer');
    fixture.detectChanges();

    const [regra] = app['regras']();
    const botaoRemover = fixture.nativeElement.querySelector(`[data-testid="regra-remover-${regra.id}"]`);
    clicarBotao(botaoRemover);
    fixture.detectChanges();

    const botaoCancelar = fixture.nativeElement.querySelector(
      `[data-testid="cancelar-remover-regra-${regra.id}"]`,
    );
    expect(botaoCancelar).toBeTruthy();

    clicarBotao(botaoCancelar);
    fixture.detectChanges();

    expect(app['regras']().length).toBe(1);
    expect(fixture.nativeElement.querySelector(`[data-testid="regra-remover-${regra.id}"]`)).toBeTruthy();
  });

  it('editar a categoria de uma regra reclassifica na hora a transação já importada que ela governava, sem precisar reimportar', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    const [primeira] = app['transacoes']();
    app.corrigirCategoria(primeira.id, 'Lazer');
    const [regra] = app['regras']();
    expect(app['transacoes']()[0].categoria).toBe('Lazer');

    app.atualizarCategoriaRegra(regra.id, 'Saúde');

    expect(app['transacoes']()[0].categoria).toBe('Saúde');
  });

  it('editar o padrão de uma regra reclassifica na hora a transação já importada que deixa de bater', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    const [primeira] = app['transacoes']();
    app.corrigirCategoria(primeira.id, 'Lazer');
    const [regra] = app['regras']();

    app.atualizarPadraoRegra(regra.id, 'texto que não bate em nada');

    expect(app['transacoes']()[0].categoria).toBe('Transporte');
  });

  it('apagar (com confirmação) uma regra reclassifica na hora as transações já importadas de volta à categoria automática', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    const [primeira] = app['transacoes']();
    app.corrigirCategoria(primeira.id, 'Lazer');
    const [regra] = app['regras']();
    expect(app['transacoes']()[0].categoria).toBe('Lazer');

    app.confirmarRemoverRegra(regra.id);

    expect(app['transacoes']()[0].categoria).toBe('Transporte');
    expect(app['transacoes']()[0].categoriaCorrigida).toBe(true);
  });

  it('transação corrigida manualmente pra uma categoria diferente da regra não é tocada ao editar a regra', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(
      'data,descricao,valor\n2026-02-01,Uber Trip Centro,-18.40\n2026-02-02,Uber Trip Centro Zona Sul,-22.00',
    );
    const [transacao1, transacao2] = app['transacoes']();
    app.corrigirCategoria(transacao1.id, 'Lazer');
    const regra1 = app['regras']().find((r) => r.padrao === transacao1.descricao)!;
    app.corrigirCategoria(transacao2.id, 'Salário');

    app.atualizarCategoriaRegra(regra1.id, 'Moradia');

    expect(app['transacoes']().find((t) => t.id === transacao1.id)?.categoria).toBe('Moradia');
    expect(app['transacoes']().find((t) => t.id === transacao2.id)?.categoria).toBe('Salário');
  });

  it('reclassificação por edição de regra persiste depois de recarregar a página', async () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    const [primeira] = app['transacoes']();
    app.corrigirCategoria(primeira.id, 'Lazer');
    const [regra] = app['regras']();
    app.atualizarCategoriaRegra(regra.id, 'Saúde');

    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({ imports: [App] }).compileComponents();
    const depoisDoReload = TestBed.createComponent(App).componentInstance;

    const transacaoRecarregada = depoisDoReload['transacoes']().find((t: { id: string }) => t.id === primeira.id);
    expect(transacaoRecarregada?.categoria).toBe('Saúde');
  });

  it('reclassificação por remoção de regra persiste depois de recarregar a página', async () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    const [primeira] = app['transacoes']();
    app.corrigirCategoria(primeira.id, 'Lazer');
    const [regra] = app['regras']();
    app.confirmarRemoverRegra(regra.id);

    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({ imports: [App] }).compileComponents();
    const depoisDoReload = TestBed.createComponent(App).componentInstance;

    const transacaoRecarregada = depoisDoReload['transacoes']().find((t: { id: string }) => t.id === primeira.id);
    expect(transacaoRecarregada?.categoria).toBe('Transporte');
    expect(depoisDoReload['regras']()).toEqual([]);
  });
});

describe('App — desfazer correção e desfazer regra (pilha em memória)', () => {
  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [App],
    }).compileComponents();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('desfazer uma correção de categoria restaura a categoria anterior da transação', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    const [primeira] = app['transacoes']();

    app.corrigirCategoria(primeira.id, 'Lazer');
    app.desfazerUltimaAcao();

    const restaurada = app['transacoes']().find((t) => t.id === primeira.id);
    expect(restaurada?.categoria).toBe('Transporte');
    expect(restaurada?.categoriaCorrigida).toBe(false);
  });

  it('desfazer uma correção de categoria também desfaz a regra aprendida por ela (mutação: se não restaurar a regra, isto falha)', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    const [primeira] = app['transacoes']();
    expect(app['regras']().length).toBe(0);

    app.corrigirCategoria(primeira.id, 'Lazer');
    expect(app['regras']().length).toBe(1);

    app.desfazerUltimaAcao();

    expect(app['regras']().length).toBe(0);
  });

  it('desfazer mostra o aviso "desfeito" na região anunciada ao leitor de tela', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    const [primeira] = app['transacoes']();
    app.corrigirCategoria(primeira.id, 'Lazer');

    app.desfazerUltimaAcao();

    expect(app['anuncio']()).toContain('desfeito');
  });

  it('desfazer a edição do padrão de uma regra restaura o texto anterior', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    const [primeira] = app['transacoes']();
    app.corrigirCategoria(primeira.id, 'Lazer');
    const [regra] = app['regras']();

    app.atualizarPadraoRegra(regra.id, 'uber');
    app.desfazerUltimaAcao();

    expect(app['regras']()[0].padrao).toBe(primeira.descricao);
  });

  it('desfazer a edição da categoria de uma regra restaura a categoria anterior da regra', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    const [primeira] = app['transacoes']();
    app.corrigirCategoria(primeira.id, 'Lazer');
    const [regra] = app['regras']();

    app.atualizarCategoriaRegra(regra.id, 'Saúde');
    expect(app['regras']()[0].categoria).toBe('Saúde');

    app.desfazerUltimaAcao();

    expect(app['regras']()[0].categoria).toBe('Lazer');
  });

  it('edição de regra inválida (padrão vazio) não empilha ação de desfazer', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    const [primeira] = app['transacoes']();
    app.corrigirCategoria(primeira.id, 'Lazer');
    const [regra] = app['regras']();
    app['undoService'].limpar(); // isola o teste da ação de desfazer já empilhada pela correção acima

    app.atualizarPadraoRegra(regra.id, '   ');

    expect(app['podeDesfazer']()).toBe(false);
  });

  it('desfazer múltiplas vezes segue a ordem inversa das ações (última ação primeiro)', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    const [primeira, segunda] = app['transacoes']();

    app.corrigirCategoria(primeira.id, 'Lazer');
    app.corrigirCategoria(segunda.id, 'Saúde');

    app.desfazerUltimaAcao();
    expect(app['transacoes']().find((t) => t.id === segunda.id)?.categoria).toBe('Alimentação');
    expect(app['transacoes']().find((t) => t.id === primeira.id)?.categoria).toBe('Lazer');

    app.desfazerUltimaAcao();
    expect(app['transacoes']().find((t) => t.id === primeira.id)?.categoria).toBe('Transporte');
  });

  it('desfazer sem nenhuma ação na pilha não lança erro e não altera nada', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);

    expect(() => app.desfazerUltimaAcao()).not.toThrow();
    expect(app['transacoes']().length).toBe(3);
  });

  it('botão "Desfazer" fica desabilitado sem ações e habilitado após uma correção; clicar nele desfaz', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    fixture.detectChanges();

    const botao = fixture.nativeElement.querySelector('[data-testid="botao-desfazer"]');
    const botaoReal = () => botao.querySelector(SELETOR_BOTAO_MWC);
    expect(botaoReal().disabled).toBe(true);

    const [primeira] = app['transacoes']();
    app.corrigirCategoria(primeira.id, 'Lazer');
    fixture.detectChanges();
    expect(botaoReal().disabled).toBe(false);

    clicarBotao(botao);
    fixture.detectChanges();

    expect(app['transacoes']().find((t) => t.id === primeira.id)?.categoria).toBe('Transporte');
  });

  it('atalho Ctrl+Z desfaz a última ação quando o foco não está num campo editável', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    const [primeira] = app['transacoes']();
    app.corrigirCategoria(primeira.id, 'Lazer');
    fixture.detectChanges();

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }));

    expect(app['transacoes']().find((t) => t.id === primeira.id)?.categoria).toBe('Transporte');
  });

  it('atalho Cmd+Z (metaKey) também desfaz a última ação', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    const [primeira] = app['transacoes']();
    app.corrigirCategoria(primeira.id, 'Lazer');
    fixture.detectChanges();

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', metaKey: true, bubbles: true }));

    expect(app['transacoes']().find((t) => t.id === primeira.id)?.categoria).toBe('Transporte');
  });

  it('atalho Ctrl+Z com o foco num input de texto não interfere (deixa o undo nativo do campo agir)', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    const [primeira] = app['transacoes']();
    app.corrigirCategoria(primeira.id, 'Lazer');
    fixture.detectChanges();

    const input = document.createElement('input');
    document.body.appendChild(input);
    input.focus();
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }));

    expect(app['transacoes']().find((t) => t.id === primeira.id)?.categoria).toBe('Lazer');
    input.remove();
  });

  it('limite da pilha de desfazer: correções além do limite esquecem a mais antiga', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    const linhas = Array.from(
      { length: 25 },
      (_, i) => `2026-03-${String((i % 28) + 1).padStart(2, '0')},Transacao ${i},-10.00`,
    ).join('\n');
    app.importarCsv(`data,descricao,valor\n${linhas}`);
    const transacoes = app['transacoes']();

    for (const transacao of transacoes) {
      app.corrigirCategoria(transacao.id, 'Lazer');
    }

    for (let i = 0; i < transacoes.length; i++) {
      app.desfazerUltimaAcao();
    }

    const primeiraTransacao = app['transacoes']().find((t) => t.id === transacoes[0].id);
    expect(primeiraTransacao?.categoria).toBe('Lazer');
    expect(primeiraTransacao?.categoriaCorrigida).toBe(true);

    const ultimaTransacao = app['transacoes']().find((t) => t.id === transacoes[transacoes.length - 1].id);
    expect(ultimaTransacao?.categoriaCorrigida).toBe(false);
  });
});

describe('App — persistência local e "apagar tudo"', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('recarregar a página (nova instância do componente) mantém as transações importadas', async () => {
    await TestBed.configureTestingModule({ imports: [App] }).compileComponents();
    const primeiraInstancia = TestBed.createComponent(App).componentInstance;
    primeiraInstancia.importarCsv(CSV_EXEMPLO);

    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({ imports: [App] }).compileComponents();
    const depoisDoReload = TestBed.createComponent(App).componentInstance;

    expect(depoisDoReload['transacoes']().length).toBe(3);
    expect(depoisDoReload['transacoes']()[0].categoria).toBe('Transporte');
  });

  it('recarregar a página mantém a correção de categoria feita antes', async () => {
    await TestBed.configureTestingModule({ imports: [App] }).compileComponents();
    const primeiraInstancia = TestBed.createComponent(App).componentInstance;
    primeiraInstancia.importarCsv(CSV_EXEMPLO);
    const [primeira] = primeiraInstancia['transacoes']();
    primeiraInstancia.corrigirCategoria(primeira.id, 'Lazer');

    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({ imports: [App] }).compileComponents();
    const depoisDoReload = TestBed.createComponent(App).componentInstance;

    const transacaoRecarregada = depoisDoReload['transacoes']().find((t: { id: string }) => t.id === primeira.id);
    expect(transacaoRecarregada?.categoria).toBe('Lazer');
    expect(transacaoRecarregada?.categoriaCorrigida).toBe(true);
  });

  it('botão "Apagar tudo" pede confirmação antes de apagar', async () => {
    await TestBed.configureTestingModule({ imports: [App] }).compileComponents();
    const fixture = TestBed.createComponent(App);
    fixture.componentInstance.importarCsv(CSV_EXEMPLO);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[data-testid="confirmacao-apagar-tudo"]')).toBeNull();
    fixture.nativeElement.querySelector('[data-testid="botao-apagar-tudo"]').click();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[data-testid="confirmacao-apagar-tudo"]')).toBeTruthy();
    expect(fixture.componentInstance['transacoes']().length).toBe(3);
  });

  it('cancelar a confirmação mantém os dados intactos', async () => {
    await TestBed.configureTestingModule({ imports: [App] }).compileComponents();
    const fixture = TestBed.createComponent(App);
    fixture.componentInstance.importarCsv(CSV_EXEMPLO);
    fixture.detectChanges();

    fixture.nativeElement.querySelector('[data-testid="botao-apagar-tudo"]').click();
    fixture.detectChanges();
    fixture.nativeElement.querySelector('[data-testid="botao-cancelar-apagar-tudo"]').click();
    fixture.detectChanges();

    expect(fixture.componentInstance['transacoes']().length).toBe(3);
    expect(fixture.nativeElement.querySelector('[data-testid="botao-apagar-tudo"]')).toBeTruthy();
  });

  it('confirmar "Apagar tudo" limpa transações e regras, na tela e na persistência', async () => {
    await TestBed.configureTestingModule({ imports: [App] }).compileComponents();
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    const [primeira] = app['transacoes']();
    app.corrigirCategoria(primeira.id, 'Lazer');
    fixture.detectChanges();

    fixture.nativeElement.querySelector('[data-testid="botao-apagar-tudo"]').click();
    fixture.detectChanges();
    fixture.nativeElement.querySelector('[data-testid="botao-confirmar-apagar-tudo"]').click();
    fixture.detectChanges();

    expect(app['transacoes']()).toEqual([]);
    expect(app['regras']()).toEqual([]);
    expect(fixture.nativeElement.querySelector('.estado-vazio')).toBeTruthy();

    const persistencia = TestBed.inject(PersistenceService);
    expect(persistencia.carregarTransacoes()).toEqual([]);
    expect(persistencia.carregarRegras()).toEqual([]);
  });

  it('armazenamento indisponível não impede o app de funcionar em memória (importar continua funcionando)', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('SecurityError: localStorage bloqueado');
    });

    await TestBed.configureTestingModule({ imports: [App] }).compileComponents();
    const fixture = TestBed.createComponent(App);

    expect(() => fixture.componentInstance.importarCsv(CSV_EXEMPLO)).not.toThrow();
    expect(fixture.componentInstance['transacoes']().length).toBe(3);

    vi.restoreAllMocks();
  });
});

describe('App — buscar e filtrar transações (descrição, categoria, mês)', () => {
  const CSV_DOIS_MESES = `data,descricao,valor
2026-01-02,Uber Trip Centro,-18.40
2026-01-03,Mercado Bom Preco,-152.30
2026-01-10,Pagamento Folha Salario,4500.00
2026-02-05,Uber Aeroporto,-45.00
2026-02-20,Farmacia Popular,-30.00`;

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [App],
    }).compileComponents();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('busca por descrição filtra por substring, sem diferenciar maiúsculas/minúsculas', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);

    app.atualizarBusca('UBER');

    const filtradas = app['transacoesFiltradas']();
    expect(filtradas.length).toBe(1);
    expect(filtradas[0].descricao).toBe('Uber Trip Centro');
  });

  it('busca vazia (string em branco) não filtra nada', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);

    app.atualizarBusca('   ');

    expect(app['transacoesFiltradas']().length).toBe(3);
  });

  it('filtro por categoria mostra só as transações daquela categoria', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);

    app.atualizarFiltroCategoria('Alimentação');

    const filtradas = app['transacoesFiltradas']();
    expect(filtradas.length).toBe(1);
    expect(filtradas[0].categoria).toBe('Alimentação');
  });

  it('filtro de categoria "todas" (padrão) mostra todas as categorias', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);

    app.atualizarFiltroCategoria('Lazer');
    app.atualizarFiltroCategoria('todas');

    expect(app['transacoesFiltradas']().length).toBe(3);
  });

  it('filtro por mês mostra só as transações daquele mês (aaaa-mm)', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_DOIS_MESES);

    app.atualizarFiltroMes('2026-02');

    const filtradas = app['transacoesFiltradas']();
    expect(filtradas.length).toBe(2);
    expect(filtradas.every((t) => t.data.startsWith('2026-02'))).toBe(true);
  });

  it('filtro de mês "todos" (padrão) mostra todos os meses', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_DOIS_MESES);

    app.atualizarFiltroMes('2026-01');
    app.atualizarFiltroMes('todos');

    expect(app['transacoesFiltradas']().length).toBe(5);
  });

  it('mesesDisponiveis extrai os meses únicos das transações importadas, ordenados', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_DOIS_MESES);

    expect(app['mesesDisponiveis']()).toEqual(['2026-01', '2026-02']);
  });

  it('busca, categoria e mês combinados aplicam E lógico (interseção), não OU', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_DOIS_MESES);

    app.atualizarBusca('uber');
    app.atualizarFiltroCategoria('Transporte');
    app.atualizarFiltroMes('2026-02');

    const filtradas = app['transacoesFiltradas']();
    expect(filtradas.length).toBe(1);
    expect(filtradas[0].descricao).toBe('Uber Aeroporto');
  });

  it('total do recorte soma só os valores das transações filtradas, não o total geral', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_DOIS_MESES);

    app.atualizarFiltroMes('2026-02');

    expect(app['totalFiltrado']()).toBeCloseTo(-45.0 - 30.0, 2);
    expect(app['totalGeral']()).not.toBeCloseTo(app['totalFiltrado'](), 2);
  });

  it('recorte vazio: busca sem nenhuma correspondência zera contagem e total do recorte', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);

    app.atualizarBusca('inexistente-xyz');

    expect(app['transacoesFiltradas']()).toEqual([]);
    expect(app['totalFiltrado']()).toBe(0);
  });

  it('recorte vazio no DOM: mostra a mensagem dedicada e não renderiza linhas da tabela', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    app.atualizarBusca('inexistente-xyz');
    fixture.detectChanges();

    const vazio = fixture.nativeElement.querySelector('[data-testid="estado-vazio-filtro"]');
    expect(vazio).toBeTruthy();
    expect(vazio.textContent).toContain('Nenhuma transação encontrada');
    expect(fixture.nativeElement.querySelectorAll('.painel-tabela tbody tr').length).toBe(0);
  });

  it('a região de resumo do filtro (aria-live) mostra contagem e total do recorte no DOM', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    app.atualizarFiltroCategoria('Salário');
    fixture.detectChanges();

    const resumo = fixture.nativeElement.querySelector('[data-testid="filtros-resumo"]');
    expect(resumo.getAttribute('role')).toBe('status');
    expect(resumo.getAttribute('aria-live')).toBe('polite');
    expect(resumo.textContent).toContain('1 transação');
    expect(resumo.textContent).toContain('4,500.00');
  });

  it('importar um novo CSV reseta busca e filtros aplicados anteriormente', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    app.atualizarBusca('uber');
    app.atualizarFiltroCategoria('Transporte');
    app.atualizarFiltroMes('2026-01');

    app.importarCsv(CSV_DOIS_MESES);

    expect(app['buscaDescricao']()).toBe('');
    expect(app['filtroCategoria']()).toBe('todas');
    expect(app['filtroMes']()).toBe('todos');
    expect(app['transacoesFiltradas']().length).toBe(5);
  });

  it('"Apagar tudo" reseta busca e filtros junto com as transações', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    app.atualizarBusca('uber');
    app.atualizarFiltroCategoria('Transporte');

    app.apagarTudo();

    expect(app['buscaDescricao']()).toBe('');
    expect(app['filtroCategoria']()).toBe('todas');
    expect(app['filtroMes']()).toBe('todos');
  });

  it('o filtro de categoria rotula a categoria "Outros" como "Sem categoria" no select', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv('data,descricao,valor\n2026-01-02,Compra Aleatoria,-10.00');
    fixture.detectChanges();

    const filtroCategoria = fixture.nativeElement.querySelector('[data-testid="filtro-categoria"]');
    expect(filtroCategoria.textContent).toContain('Sem categoria');
    expect(filtroCategoria.textContent).not.toContain('Outros');
  });

  it('digitar no campo de busca atualiza o filtro em tempo real (evento input)', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    fixture.detectChanges();

    const input = fixture.nativeElement.querySelector('[data-testid="filtro-busca"]') as HTMLInputElement;
    input.value = 'mercado';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();

    expect(app['buscaDescricao']()).toBe('mercado');
    expect(app['transacoesFiltradas']().length).toBe(1);
    expect(app['transacoesFiltradas']()[0].descricao).toBe('Mercado Bom Preco');
  });

  it('o painel de filtros não aparece sem transações importadas', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[data-testid="painel-filtros"]')).toBeNull();
  });
});

describe('App — resumo por categoria abaixo da tabela de transações', () => {
  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [App],
    }).compileComponents();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('resumoCategoriasRecorte traz total, quantidade e percentual por categoria do recorte', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);

    const resumo = app['resumoCategoriasRecorte']() as Array<{
      categoria: string;
      valor: number;
      quantidade: number;
      percentual: number;
    }>;

    expect(resumo.length).toBe(3);
    const salario = resumo.find((item) => item.categoria === 'Salário');
    expect(salario?.valor).toBeCloseTo(4500, 2);
    expect(salario?.quantidade).toBe(1);
    const somaPercentual = resumo.reduce((soma, item) => soma + item.percentual, 0);
    expect(somaPercentual).toBeCloseTo(100, 1);
  });

  it('resumoCategoriasRecorte soma valor e quantidade de transações da mesma categoria', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(`data,descricao,valor
2026-01-02,Uber Trip Centro,-18.40
2026-01-05,Uber Aeroporto,-45.00`);

    const resumo = app['resumoCategoriasRecorte']() as Array<{ categoria: string; valor: number; quantidade: number }>;
    expect(resumo.length).toBe(1);
    expect(resumo[0].categoria).toBe('Transporte');
    expect(resumo[0].quantidade).toBe(2);
    expect(resumo[0].valor).toBeCloseTo(-63.4, 2);
  });

  it('corrigir a categoria de uma transação atualiza o resumo por categoria (move quantidade e total entre categorias)', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    const uber = app['transacoes']().find((t) => t.descricao === 'Uber Trip Centro')!;

    app.corrigirCategoria(uber.id, 'Lazer');

    const resumo = app['resumoCategoriasRecorte']() as Array<{ categoria: string; valor: number; quantidade: number }>;
    const transporte = resumo.find((item) => item.categoria === 'Transporte');
    const lazer = resumo.find((item) => item.categoria === 'Lazer');
    expect(transporte).toBeUndefined();
    expect(lazer?.quantidade).toBe(1);
    expect(lazer?.valor).toBeCloseTo(-18.4, 2);
  });

  it('desfazer a correção de categoria restaura o resumo por categoria ao estado anterior', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    const uber = app['transacoes']().find((t) => t.descricao === 'Uber Trip Centro')!;
    app.corrigirCategoria(uber.id, 'Lazer');

    app.desfazerUltimaAcao();

    const resumo = app['resumoCategoriasRecorte']() as Array<{ categoria: string; valor: number; quantidade: number }>;
    expect(resumo.find((item) => item.categoria === 'Lazer')).toBeUndefined();
    const transporte = resumo.find((item) => item.categoria === 'Transporte');
    expect(transporte?.quantidade).toBe(1);
    expect(transporte?.valor).toBeCloseTo(-18.4, 2);
  });

  it('recorte vazio (filtro sem correspondência) mostra a mensagem de "nenhuma transação" em vez da tabela', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    app.atualizarBusca('nao existe nenhuma transacao assim');
    fixture.detectChanges();

    expect(app['resumoCategoriasRecorte']().length).toBe(0);
    expect(fixture.nativeElement.querySelector('[data-testid="resumo-mes-categoria-vazio"]')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('[data-testid="tabela-resumo-mes-categoria"]')).toBeNull();
  });

  it('renderiza a tabela de resumo por categoria abaixo da tabela de transações, com caption e cabeçalhos acessíveis', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    fixture.detectChanges();

    const tabela = fixture.nativeElement.querySelector('[data-testid="tabela-resumo-mes-categoria"]') as HTMLTableElement;
    expect(tabela).toBeTruthy();
    expect(tabela.querySelector('caption')?.textContent?.trim().length).toBeGreaterThan(0);
    const cabecalhos = Array.from(tabela.querySelectorAll('thead th')).map((th) => th.textContent?.trim());
    expect(cabecalhos).toEqual(['Categoria', 'Total', 'Quantidade', '% do recorte']);

    const linhaSalario = fixture.nativeElement.querySelector('[data-testid="resumo-mes-categoria-linha-Salário"]');
    expect(linhaSalario?.textContent).toContain('Salário');
    expect(linhaSalario?.textContent).toContain('1');
  });

  it('transação com valor negativo no resumo mostra o sinal de menos no texto, não só a cor', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    fixture.detectChanges();

    const linhaTransporte = fixture.nativeElement.querySelector(
      '[data-testid="resumo-mes-categoria-linha-Transporte"]',
    ) as HTMLElement;
    expect(linhaTransporte.textContent).toContain('-18.40');
  });

  it('o painel de resumo por categoria não aparece sem transações importadas', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[data-testid="painel-resumo-mes-categoria"]')).toBeNull();
  });
});

describe('App — resumo mensal para impressão', () => {
  const CSV_DOIS_MESES = `data,descricao,valor
2026-01-02,Uber Trip Centro,-18.40
2026-01-03,Mercado Bom Preco,-152.30
2026-01-10,Pagamento Folha Salario,4500.00
2026-02-05,Uber Aeroporto,-45.00
2026-02-06,Aluguel Apartamento,-1200.00
2026-02-20,Farmacia Popular,-30.00
2026-02-25,Pagamento Folha Salario,4500.00`;

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({ imports: [App] }).compileComponents();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('abrirResumoImpressao mostra a página de resumo e esconde a tela principal', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_DOIS_MESES);
    fixture.detectChanges();

    app.abrirResumoImpressao();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[data-testid="pagina-resumo-impressao"]')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('[data-testid="painel-resumo"]')).toBeNull();
  });

  it('fecharResumoImpressao volta a mostrar a tela principal', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_DOIS_MESES);
    app.abrirResumoImpressao();
    fixture.detectChanges();

    app.fecharResumoImpressao();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[data-testid="pagina-resumo-impressao"]')).toBeNull();
    expect(fixture.nativeElement.querySelector('[data-testid="painel-resumo"]')).toBeTruthy();
  });

  it('mesResumoEfetivo começa no mês mais recente das transações importadas', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_DOIS_MESES);
    app.abrirResumoImpressao();

    expect(app['mesResumoEfetivo']()).toBe('2026-02');
  });

  it('atualizarMesResumo troca o mês do resumo e recalcula o total', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_DOIS_MESES);
    app.abrirResumoImpressao();

    app.atualizarMesResumo('2026-01');

    expect(app['mesResumoEfetivo']()).toBe('2026-01');
    expect(app['totalMesResumo']()).toBeCloseTo(4329.3, 2);
  });

  it('totalMesResumo soma só as transações do mês selecionado, não o total geral', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_DOIS_MESES);
    app.abrirResumoImpressao();

    expect(app['mesResumoEfetivo']()).toBe('2026-02');
    expect(app['totalMesResumo']()).toBeCloseTo(3225.0, 2);
    expect(app['totalMesResumo']()).not.toBeCloseTo(app['totalGeral'](), 2);
  });

  it('categoriasMesResumo ordena por valor absoluto e soma 100% do mês', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_DOIS_MESES);
    app.abrirResumoImpressao();

    const categorias = app['categoriasMesResumo']() as Array<{ categoria: string; valor: number; percentual: number }>;
    expect(categorias[0].categoria).toBe('Salário');
    const somaPercentual = categorias.reduce((soma: number, item) => soma + item.percentual, 0);
    expect(somaPercentual).toBeCloseTo(100, 1);
  });

  it('maioresGastosMesResumo traz só despesas (valor negativo), da maior para a menor, no máximo 8', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_DOIS_MESES);
    app.abrirResumoImpressao();

    const maiores = app['maioresGastosMesResumo']() as Array<{ valor: number }>;
    expect(maiores.every((t) => t.valor < 0)).toBe(true);
    expect(maiores[0].valor).toBeCloseTo(-1200.0, 2);
    expect(maiores.length).toBeLessThanOrEqual(8);
  });

  it('sem transações, mesResumoEfetivo é null e o resumo mostra a mensagem de mês vazio', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.abrirResumoImpressao();
    fixture.detectChanges();

    expect(app['mesResumoEfetivo']()).toBeNull();
    expect(fixture.nativeElement.querySelector('[data-testid="folha-resumo-mes"]')?.textContent?.trim()).toBe(
      'Sem transações importadas',
    );
  });

  it('o botão "Imprimir" chama window.print', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_DOIS_MESES);
    app.abrirResumoImpressao();
    const print = vi.spyOn(window, 'print').mockImplementation(() => {});

    app.imprimirResumo();

    expect(print).toHaveBeenCalledTimes(1);
    print.mockRestore();
  });

  it('o botão de abrir o resumo para impressão só aparece com transações importadas', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-testid="botao-abrir-resumo-impressao"]')).toBeNull();

    fixture.componentInstance.importarCsv(CSV_DOIS_MESES);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-testid="botao-abrir-resumo-impressao"]')).toBeTruthy();
  });
});

describe('App — criar, renomear e arquivar categorias', () => {
  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({ imports: [App] }).compileComponents();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('criarCategoria adiciona uma categoria nova, disponível pra corrigir uma transação', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);

    app.criarCategoria('Pets');

    expect(app['categorias']().map((c: { nome: string }) => c.nome)).toContain('Pets');
    expect(app.opcoesCategoria('Transporte')).toContain('Pets');
    expect(app['erro']()).toBeNull();
  });

  it('criarCategoria com nome vazio ou já existente sinaliza erro e não duplica', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    const totalAntes = app['categorias']().length;

    app.criarCategoria('   ');
    expect(app['erro']()).not.toBeNull();

    app.criarCategoria('Transporte');
    expect(app['erro']()).not.toBeNull();
    expect(app['categorias']().length).toBe(totalAntes);
  });

  it('renomear uma categoria propaga o nome novo pras transações e regras que já usavam o nome antigo', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    const [transacaoTransporte] = app['transacoes']();
    app.corrigirCategoria(transacaoTransporte.id, 'Transporte');
    const [categoriaTransporte] = app['categorias']().filter((c: { nome: string }) => c.nome === 'Transporte');

    app.renomearCategoria(categoriaTransporte.id, 'Mobilidade');

    expect(app['categorias']().some((c: { nome: string }) => c.nome === 'Mobilidade')).toBe(true);
    expect(app['transacoes']().find((t: { id: string }) => t.id === transacaoTransporte.id)?.categoria).toBe(
      'Mobilidade',
    );
    expect(app['regras']().some((r: { categoria: string }) => r.categoria === 'Mobilidade')).toBe(true);
    expect(app['regras']().some((r: { categoria: string }) => r.categoria === 'Transporte')).toBe(false);
  });

  it('renomear pra um nome já usado por outra categoria é ignorado (nenhuma mudança)', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    const [primeira, segunda] = app['categorias']();

    app.renomearCategoria(primeira.id, segunda.nome);

    expect(app['categorias']()[0].nome).toBe(primeira.nome);
  });

  it('arquivar uma categoria some ela do seletor, mas a transação que já usava o nome mantém a categoria (histórico)', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    const transacaoTransporte = app['transacoes']().find((t: { categoria: string }) => t.categoria === 'Transporte')!;
    const [categoriaTransporte] = app['categorias']().filter((c: { nome: string }) => c.nome === 'Transporte');

    app.arquivarCategoria(categoriaTransporte.id);

    expect(app.opcoesCategoria('Alimentação')).not.toContain('Transporte');
    expect(app['transacoes']().find((t: { id: string }) => t.id === transacaoTransporte.id)?.categoria).toBe(
      'Transporte',
    );
    expect(app.opcoesCategoria('Transporte')).toContain('Transporte');
  });

  it('não permite arquivar a última categoria ativa: sinaliza erro e não altera nada', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    for (const categoria of app['categorias']().slice(1)) {
      app.arquivarCategoria(categoria.id);
    }
    const [ultimaAtiva] = app['categorias']().filter((c: { arquivada: boolean }) => !c.arquivada);

    app.arquivarCategoria(ultimaAtiva.id);

    expect(app['erro']()).not.toBeNull();
    expect(app.opcoesCategoria('Outros')).toContain(ultimaAtiva.nome);
  });

  it('desarquivarCategoria devolve a categoria ao seletor', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    const [categoria] = app['categorias']();
    app.arquivarCategoria(categoria.id);

    app.desarquivarCategoria(categoria.id);

    expect(app.opcoesCategoria('Outros')).toContain(categoria.nome);
  });

  it('desfazer uma renomeação de categoria restaura o nome anterior na categoria, na transação e na regra', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    const transacaoTransporte = app['transacoes']().find((t: { categoria: string }) => t.categoria === 'Transporte')!;
    app.corrigirCategoria(transacaoTransporte.id, 'Transporte');
    const [categoriaTransporte] = app['categorias']().filter((c: { nome: string }) => c.nome === 'Transporte');
    app.renomearCategoria(categoriaTransporte.id, 'Mobilidade');

    app.desfazerUltimaAcao();

    expect(app['categorias']().some((c: { nome: string }) => c.nome === 'Transporte')).toBe(true);
    expect(app['transacoes']().find((t: { id: string }) => t.id === transacaoTransporte.id)?.categoria).toBe(
      'Transporte',
    );
    expect(app['regras']().some((r: { categoria: string }) => r.categoria === 'Transporte')).toBe(true);
  });

  it('desfazer um arquivamento de categoria devolve ela pro seletor', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    const [categoria] = app['categorias']();
    app.arquivarCategoria(categoria.id);

    app.desfazerUltimaAcao();

    expect(app.opcoesCategoria('Outros')).toContain(categoria.nome);
  });

  it('renderiza a seção de categorias com o formulário de criação e uma linha por categoria', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();

    const painel = fixture.nativeElement.querySelector('[data-testid="painel-categorias"]');
    expect(painel).toBeTruthy();
    expect(fixture.nativeElement.querySelector('[data-testid="input-nova-categoria"]')).toBeTruthy();
    expect(fixture.nativeElement.querySelectorAll('.tabela-categorias tbody tr').length).toBe(
      fixture.componentInstance['categorias']().length,
    );
  });

  it('"Apagar tudo" também restaura as categorias personalizadas para a lista padrão', async () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.criarCategoria('Pets');
    const [categoriaPadrao] = app['categorias']();
    app.arquivarCategoria(categoriaPadrao.id);
    fixture.detectChanges();

    fixture.nativeElement.querySelector('[data-testid="botao-apagar-tudo"]').click();
    fixture.detectChanges();
    fixture.nativeElement.querySelector('[data-testid="botao-confirmar-apagar-tudo"]').click();
    fixture.detectChanges();

    expect(app['categorias']().some((c: { nome: string }) => c.nome === 'Pets')).toBe(false);
    expect(app['categorias']().every((c: { arquivada: boolean }) => !c.arquivada)).toBe(true);

    const persistencia = TestBed.inject(PersistenceService);
    expect(persistencia.carregarCategorias()).toEqual([]);
  });

  it('estado vazio mostra o guia "Como funciona" (iu-list do ng-m3) e ele some depois de importar', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    fixture.detectChanges();

    const guia = fixture.nativeElement.querySelector('[data-testid="painel-como-funciona"]');
    expect(guia).toBeTruthy();
    expect(guia.querySelector('iu-list')).toBeTruthy();
    expect(guia.querySelectorAll('iu-list-item').length).toBe(3);

    app.importarCsv(CSV_EXEMPLO);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-testid="painel-como-funciona"]')).toBeNull();
  });
});

describe('App — os 4 estados da tela (vazio, carregando, erro, com dados)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('estado vazio: explica o que fazer e oferece um botão para carregar dados de exemplo', async () => {
    await TestBed.configureTestingModule({ imports: [App] }).compileComponents();
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();

    const painel = fixture.nativeElement.querySelector('[data-testid="estado-vazio"]');
    expect(painel).toBeTruthy();
    expect(painel.textContent).toContain('data,descricao,valor');
    expect(fixture.nativeElement.querySelector('[data-testid="botao-carregar-exemplo"]')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('[data-testid="estado-carregando"]')).toBeNull();
  });

  it('estado carregando: aparece durante o fetch do CSV de exemplo e some depois, com os dados importados', async () => {
    await TestBed.configureTestingModule({ imports: [App] }).compileComponents();
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;

    let resolverFetch!: (resposta: { ok: boolean; status: number; text: () => Promise<string> }) => void;
    vi.spyOn(globalThis, 'fetch').mockImplementation(
      () => new Promise((resolve) => (resolverFetch = resolve)) as unknown as Promise<Response>,
    );

    const promessa = app.carregarExemplo();
    fixture.detectChanges();

    expect(app['carregando']()).toBe(true);
    expect(fixture.nativeElement.querySelector('[data-testid="estado-carregando"]')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('[data-testid="estado-vazio"]')).toBeNull();

    resolverFetch({ ok: true, status: 200, text: async () => CSV_EXEMPLO });
    await promessa;
    fixture.detectChanges();

    expect(app['carregando']()).toBe(false);
    expect(fixture.nativeElement.querySelector('[data-testid="estado-carregando"]')).toBeNull();
    expect(app['transacoes']().length).toBe(3);
  });

  it('estado erro: fetch do CSV de exemplo falhando mostra mensagem acionável e sai do estado de carregando', async () => {
    await TestBed.configureTestingModule({ imports: [App] }).compileComponents();
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));

    await app.carregarExemplo();
    fixture.detectChanges();

    expect(app['carregando']()).toBe(false);
    expect(app['erro']()).toContain('Baixar CSV de exemplo');
    const mensagem = fixture.nativeElement.querySelector('.mensagem-erro');
    expect(mensagem).toBeTruthy();
    expect(mensagem.getAttribute('role')).toBe('alert');
  });

  it('estado erro: resposta HTTP não-ok do fetch do exemplo também mostra mensagem acionável', async () => {
    await TestBed.configureTestingModule({ imports: [App] }).compileComponents();
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: false, status: 404 } as Response);

    await app.carregarExemplo();

    expect(app['erro']()).toContain('Baixar CSV de exemplo');
    expect(app['transacoes']().length).toBe(0);
  });

  it('clicar em "Carregar dados de exemplo" chama carregarExemplo()', async () => {
    await TestBed.configureTestingModule({ imports: [App] }).compileComponents();
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();

    const spy = vi.spyOn(fixture.componentInstance, 'carregarExemplo').mockResolvedValue(undefined);
    const botao = fixture.nativeElement.querySelector('[data-testid="botao-carregar-exemplo"]');
    clicarBotao(botao);

    expect(spy).toHaveBeenCalled();
  });

  it('erro de leitura de arquivo sai do estado de carregando e mostra mensagem acionável', async () => {
    await TestBed.configureTestingModule({ imports: [App] }).compileComponents();
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;

    const arquivoQuebrado = {
      text: () => Promise.reject(new Error('leitura falhou')),
    } as unknown as File;
    const evento = { target: { files: [arquivoQuebrado], value: '' } } as unknown as Event;

    await app.onArquivoSelecionado(evento);

    expect(app['carregando']()).toBe(false);
    expect(app['erro']()).toContain('arquivo de texto (.csv)');
  });

  it('estado com dados permanece visível mesmo com estado vazio/carregando ausentes (regra aditiva)', async () => {
    await TestBed.configureTestingModule({ imports: [App] }).compileComponents();
    const fixture = TestBed.createComponent(App);
    fixture.componentInstance.importarCsv(CSV_EXEMPLO);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[data-testid="painel-resumo"]')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('[data-testid="estado-vazio"]')).toBeNull();
    expect(fixture.nativeElement.querySelector('[data-testid="estado-carregando"]')).toBeNull();
  });
});

describe('App — painel de ajuda ("Como usar") e atalhos de teclado', () => {
  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [App],
    }).compileComponents();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('abre sozinho na primeira visita (sem chave salva) e renderiza os 4 passos e os atalhos', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    fixture.detectChanges();

    expect(app['ajudaAberta']()).toBe(true);
    const painel = fixture.nativeElement.querySelector('[data-testid="painel-ajuda"]');
    expect(painel).toBeTruthy();
    expect(painel.textContent).toContain('1. Importe');
    expect(painel.textContent).toContain('2. Confira');
    expect(painel.textContent).toContain('3. Corrija');
    expect(painel.textContent).toContain('4. Exporte');
    const atalhos = fixture.nativeElement.querySelector('[data-testid="tabela-atalhos"]');
    expect(atalhos.textContent).toContain('Ctrl');
    expect(atalhos.textContent).toContain('Desfazer');
  });

  it('não abre sozinho quando a ajuda já foi vista antes (chave salva)', () => {
    localStorage.setItem('categorizador-transacoes:ajuda-vista', '1');
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    fixture.detectChanges();

    expect(app['ajudaAberta']()).toBe(false);
    expect(fixture.nativeElement.querySelector('[data-testid="painel-ajuda"]')).toBeNull();
  });

  it('fecharAjuda() esconde o painel e marca como visto (não reabre numa recarga simulada)', async () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;

    app.fecharAjuda();
    expect(app['ajudaAberta']()).toBe(false);
    expect(localStorage.getItem('categorizador-transacoes:ajuda-vista')).toBe('1');

    // Simula um reload real: injetor novo, lendo a chave que acabou de ser salva.
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({ imports: [App] }).compileComponents();
    const novaInstancia = TestBed.createComponent(App).componentInstance;
    expect(novaInstancia['ajudaAberta']()).toBe(false);
  });

  it('botão "Ajuda" do cabeçalho reabre o painel depois de fechado', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.fecharAjuda();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-testid="painel-ajuda"]')).toBeNull();

    const botao = fixture.nativeElement.querySelector('[data-testid="botao-ajuda"]');
    clicarBotao(botao);
    fixture.detectChanges();

    expect(app['ajudaAberta']()).toBe(true);
    expect(fixture.nativeElement.querySelector('[data-testid="painel-ajuda"]')).toBeTruthy();
  });

  it('atalho "?" abre o painel quando o foco não está num campo editável', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.fecharAjuda();
    fixture.detectChanges();

    document.dispatchEvent(new KeyboardEvent('keydown', { key: '?', bubbles: true }));

    expect(app['ajudaAberta']()).toBe(true);
  });

  it('atalho "?" com o painel já aberto fecha de novo (toggle)', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    fixture.detectChanges();
    expect(app['ajudaAberta']()).toBe(true);

    document.dispatchEvent(new KeyboardEvent('keydown', { key: '?', bubbles: true }));

    expect(app['ajudaAberta']()).toBe(false);
  });

  it('atalho "?" com o foco num input de texto não abre o painel (não interfere na digitação)', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.fecharAjuda();
    fixture.detectChanges();

    const input = document.createElement('input');
    document.body.appendChild(input);
    input.focus();
    input.dispatchEvent(new KeyboardEvent('keydown', { key: '?', bubbles: true }));

    expect(app['ajudaAberta']()).toBe(false);
    input.remove();
  });

  it('atalho "Esc" fecha o painel de ajuda quando aberto', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    fixture.detectChanges();
    expect(app['ajudaAberta']()).toBe(true);

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

    expect(app['ajudaAberta']()).toBe(false);
  });

  it('clicar no fundo (fora do painel) fecha a ajuda; clicar dentro do painel não fecha', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();

    const painel = fixture.nativeElement.querySelector('[data-testid="painel-ajuda"]') as HTMLElement;
    painel.click();
    fixture.detectChanges();
    expect(fixture.componentInstance['ajudaAberta']()).toBe(true);

    const fundo = fixture.nativeElement.querySelector('[data-testid="fundo-ajuda"]') as HTMLElement;
    fundo.click();
    fixture.detectChanges();
    expect(fixture.componentInstance['ajudaAberta']()).toBe(false);
  });

  it('botão "Fechar ajuda" dentro do painel fecha a ajuda', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    fixture.detectChanges();

    const botaoFechar = fixture.nativeElement.querySelector('[data-testid="botao-fechar-ajuda"]') as HTMLElement;
    botaoFechar.click();
    fixture.detectChanges();

    expect(app['ajudaAberta']()).toBe(false);
  });

  it('ao abrir, o foco vai para o painel', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();

    const painel = fixture.nativeElement.querySelector('[data-testid="painel-ajuda"]') as HTMLElement;
    expect(document.activeElement).toBe(painel);
  });

  it('Tab/Shift+Tab circulam só dentro do painel — não escapam para o input de CSV', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    fixture.detectChanges();

    const painel = fixture.nativeElement.querySelector('[data-testid="painel-ajuda"]') as HTMLElement;
    const focaveis = Array.from(painel.querySelectorAll<HTMLElement>('button, [href]'));
    const primeiro = focaveis[0];
    const ultimo = focaveis[focaveis.length - 1];

    // Tab a partir do painel (foco inicial) vai para o primeiro focável dentro dele.
    let evento = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    painel.dispatchEvent(evento);
    expect(evento.defaultPrevented).toBe(true);
    primeiro.focus();
    expect(document.activeElement).toBe(primeiro);

    // Shift+Tab no primeiro item volta pro último (não escapa pro resto da página).
    evento = new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true });
    primeiro.dispatchEvent(evento);
    expect(evento.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(ultimo);

    // Tab no último item volta pro primeiro (não escapa pro input de CSV, fora do painel).
    evento = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    ultimo.dispatchEvent(evento);
    expect(evento.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(primeiro);

    const inputCsv = fixture.nativeElement.querySelector('[data-testid="input-csv"]');
    expect(document.activeElement).not.toBe(inputCsv);
    expect(app['ajudaAberta']()).toBe(true);
  });

  it('Esc fecha o painel e devolve o foco ao botão "Ajuda"', async () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    fixture.detectChanges();
    // O botão "Ajuda" é um `md-outlined-button` (Material Web/Lit): seu primeiro render do
    // shadow DOM é agendado async, então esperamos um tick antes de depender do `focus()` dele
    // delegar pro <button> interno (sem isso o shadow root ainda está vazio neste ponto do teste).
    await new Promise((resolve) => setTimeout(resolve));

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));

    expect(app['ajudaAberta']()).toBe(false);
    const botaoAjuda = fixture.nativeElement
      .querySelector('[data-testid="botao-ajuda"]')
      ?.querySelector('.iu-btn');
    expect(document.activeElement).toBe(botaoAjuda);
  });
});
