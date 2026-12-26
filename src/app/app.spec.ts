import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { App } from './app';
import { ParteTransacao, Transacao } from './models/transaction';
import { PlanoRestauracao } from './services/backup.service';
import { ExportService } from './services/export.service';
import { MetasService } from './services/metas.service';
import { PersistenceService } from './services/persistence.service';
import { TEXTOS_IMPRESSAO } from './idioma/textos-impressao';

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

  it('cada linha mostra a categoria real; o seletor só existe na linha em edição e abre com a dela', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.componentInstance.importarCsv(CSV_EXEMPLO);
    fixture.detectChanges();
    const nomes = () =>
      [...fixture.nativeElement.querySelectorAll('.botao-categoria')].map((botao) => (botao as HTMLElement).textContent!.trim());
    const seletores = () =>
      [...fixture.nativeElement.querySelectorAll('.painel-tabela md-outlined-select')] as (HTMLElement & {
        value: string;
        updateComplete: Promise<boolean>;
      })[];

    expect(nomes()).toEqual(['Transporte', 'Alimentação', 'Salário']);
    expect(seletores()).toEqual([]);

    for (const [linha, categoria, outras] of [
      [1, 'Alimentação', ['Transporte', 'Salário']],
      [0, 'Transporte', ['Alimentação', 'Salário']],
    ] as const) {
      fixture.nativeElement.querySelectorAll('.celula-categoria')[linha].querySelector('.botao-categoria').click();
      fixture.detectChanges();
      expect(seletores().length).toBe(1);
      await seletores()[0].updateComplete;
      expect(seletores()[0].value).toBe(categoria);
      expect(nomes()).toEqual(outras);
    }
  });

  it('mostra o resumo com o número principal grande (total geral) após importar', () => {
    const fixture = TestBed.createComponent(App);
    fixture.componentInstance.importarCsv(CSV_EXEMPLO);
    fixture.detectChanges();

    const painel = fixture.nativeElement.querySelector('[data-testid="painel-resumo"]');
    const numero = fixture.nativeElement.querySelector('[data-testid="resumo-numero-total"]');
    expect(painel).toBeTruthy();
    expect(numero?.textContent?.trim()).toContain('4.329,30');
  });

  it('o destaque do resumo é o maior gasto, mesmo com uma receita maior que ele', () => {
    const fixture = TestBed.createComponent(App);
    fixture.componentInstance.importarCsv(CSV_EXEMPLO);

    const maior = fixture.componentInstance['maiorGasto']();
    expect(maior).toEqual({ categoria: 'Alimentação', valor: 152.3, quantidade: 1 });
  });

  it('não mostra o painel de resumo sem transações importadas', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[data-testid="painel-resumo"]')).toBeNull();
  });

  it('resumoCategoriasRecorte ordena por valor absoluto, maior primeiro', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);

    const itens = app['resumoCategoriasRecorte']();
    expect(itens.map((item: { categoria: string }) => item.categoria)).toEqual([
      'Salário',
      'Alimentação',
      'Transporte',
    ]);
  });

  it('resumoCategoriasRecorte calcula o percentual de cada categoria sobre o total absoluto (soma ~100%)', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);

    const itens = app['resumoCategoriasRecorte']();
    const somaPercentuais = itens.reduce((soma: number, item: { percentual: number }) => soma + item.percentual, 0);
    expect(somaPercentuais).toBeCloseTo(100, 5);
    expect(itens[0].percentual).toBeGreaterThan(itens[1].percentual);
  });

  it('resumoCategoriasRecorte dá largura 100 à maior categoria e proporcional às demais', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);

    const itens = app['resumoCategoriasRecorte']();
    expect(itens[0].largura).toBe(100);
    expect(itens[1].largura).toBeLessThan(100);
    expect(itens[1].largura).toBeGreaterThan(0);
  });

  it('resumoCategoriasRecorte retorna lista vazia quando não há transações (zero transações)', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;

    expect(app['resumoCategoriasRecorte']()).toEqual([]);
    expect(app['descricaoResumoCategoriasRecorte']()).toContain('nenhuma transação');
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

    const itens = app['resumoCategoriasRecorte']();
    expect(itens.length).toBe(1);
    expect(itens[0].categoria).toBe('Transporte');
    expect(itens[0].percentual).toBeCloseTo(100, 5);
    expect(itens[0].largura).toBe(100);
  });

  it('renderiza uma barra por categoria no gráfico', () => {
    const fixture = TestBed.createComponent(App);
    fixture.componentInstance.importarCsv(CSV_EXEMPLO);
    fixture.detectChanges();

    const barras = fixture.nativeElement.querySelectorAll('[data-testid="barras-resumo-mes-categoria"] .barra-linha');
    expect(barras.length).toBe(3);
  });

  it('o gráfico de barras tem role="img" e aria-label com o texto alternativo dos dados', () => {
    const fixture = TestBed.createComponent(App);
    fixture.componentInstance.importarCsv(CSV_EXEMPLO);
    fixture.detectChanges();

    const grafico = fixture.nativeElement.querySelector('[data-testid="barras-resumo-mes-categoria"]');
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

    const tabela = fixture.nativeElement.querySelector('[data-testid="tabela-resumo-mes-categoria"]');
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

    const barraTransporte = fixture.nativeElement.querySelector('[data-testid="barra-resumo-mes-categoria-Transporte"] .barra-fill');
    expect(barraTransporte.classList.contains('negativo')).toBe(true);
    const barraSalario = fixture.nativeElement.querySelector('[data-testid="barra-resumo-mes-categoria-Salário"] .barra-fill');
    expect(barraSalario.classList.contains('negativo')).toBe(false);
  });

  it('clicar em Exportar CSV chama o ExportService com as transações visíveis e o nome com a data de hoje', () => {
    const fixture = TestBed.createComponent(App);
    fixture.componentInstance.importarCsv(CSV_EXEMPLO);
    fixture.detectChanges();

    const exportService = TestBed.inject(ExportService);
    const gerarCsvSpy = vi.spyOn(exportService, 'gerarCsv').mockReturnValue('csv-fake');
    const baixarCsvSpy = vi.spyOn(exportService, 'baixarCsv').mockImplementation(() => {});

    const botao = fixture.nativeElement.querySelector('[data-testid="botao-exportar-csv"]');
    clicarBotao(botao);

    expect(gerarCsvSpy).toHaveBeenCalledWith(fixture.componentInstance['transacoesFiltradas']());
    expect(baixarCsvSpy).toHaveBeenCalledWith('csv-fake', exportService.nomeArquivoExportacao());
  });

  it('exportar com uma busca ativa só manda pro ExportService as transações que batem na busca', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    fixture.detectChanges();

    app['atualizarBusca']('salario');
    fixture.detectChanges();

    const exportService = TestBed.inject(ExportService);
    const gerarCsvSpy = vi.spyOn(exportService, 'gerarCsv').mockReturnValue('csv-fake');
    vi.spyOn(exportService, 'baixarCsv').mockImplementation(() => {});

    const botao = fixture.nativeElement.querySelector('[data-testid="botao-exportar-csv"]');
    clicarBotao(botao);

    const enviado = gerarCsvSpy.mock.calls[0][0];
    expect(enviado.length).toBe(1);
    expect(enviado[0].descricao.toLowerCase()).toContain('salario');
    expect(enviado.length).toBeLessThan(app['transacoes']().length);
  });

  it('resumoMensalPorCategoria agrupa por mês e categoria, soma e quantidade conferem com as transações', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    const [uber, mercado, salario] = app['transacoes']();
    app.corrigirCategoria(mercado.id, 'Alimentação');

    const resumo = app['resumoMensalPorCategoria']();

    expect(resumo).toEqual([
      { mes: '2026-01', categoria: 'Salário', total: 4500, quantidade: 1 },
      { mes: '2026-01', categoria: 'Alimentação', total: -152.3, quantidade: 1 },
      { mes: '2026-01', categoria: 'Transporte', total: -18.4, quantidade: 1 },
    ]);
    expect(uber.categoria).toBe('Transporte');
    expect(salario.categoria).toBe('Salário');
  });

  it('resumoMensalPorCategoria: mês sem transação no recorte filtrado não aparece', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(
      `data,descricao,valor
2026-01-02,Uber Trip Centro,-18.40
2026-02-03,Mercado Bom Preco,-152.30`,
    );

    app['atualizarFiltroMes']('2026-01');
    const resumo = app['resumoMensalPorCategoria']();

    expect(resumo.every((item: { mes: string }) => item.mes === '2026-01')).toBe(true);
    expect(resumo.some((item: { mes: string }) => item.mes === '2026-02')).toBe(false);
  });

  it('resumoMensalPorCategoria preserva valores negativos (gastos) sem arredondar o sinal', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    app.corrigirCategoria(app['transacoes']()[0].id, 'Lazer');

    const item = app['resumoMensalPorCategoria']().find((i: { categoria: string }) => i.categoria === 'Lazer');
    expect(item?.total).toBeLessThan(0);
    expect(item?.total).toBeCloseTo(-18.4, 2);
  });

  it('clicar em "Baixar resumo" chama o ExportService com o resumo mensal do recorte visível', () => {
    const fixture = TestBed.createComponent(App);
    fixture.componentInstance.importarCsv(CSV_EXEMPLO);
    fixture.detectChanges();

    const exportService = TestBed.inject(ExportService);
    const gerarCsvResumoSpy = vi.spyOn(exportService, 'gerarCsvResumoMensal').mockReturnValue('csv-fake');
    const baixarCsvSpy = vi.spyOn(exportService, 'baixarCsv').mockImplementation(() => {});

    const botao = fixture.nativeElement.querySelector('[data-testid="botao-baixar-resumo-mensal"]');
    clicarBotao(botao);

    expect(gerarCsvResumoSpy).toHaveBeenCalledWith(fixture.componentInstance['resumoMensalPorCategoria']());
    expect(baixarCsvSpy).toHaveBeenCalledWith('csv-fake', exportService.nomeArquivoResumoMensal());
  });

  it('mostra o botão "Baixar resumo" só depois de importar transações', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-testid="botao-baixar-resumo-mensal"]')).toBeNull();

    fixture.componentInstance.importarCsv(CSV_EXEMPLO);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[data-testid="botao-baixar-resumo-mensal"]')).toBeTruthy();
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
    expect(app['previaImportacao']()?.formato?.separador).toBe(',');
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
    expect(app['previaImportacao']()?.formato?.separador).toBe(';');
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

  it('arquivo inválido: mensagem de erro nomeia as colunas que faltaram (data, descrição e valor)', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;

    app.prepararImportacao('coluna_a,coluna_b\nx,y');

    const erro = app['erro']();
    expect(erro).toContain('data');
    expect(erro).toContain('descrição');
    expect(erro).toContain('valor');
  });

  it('arquivo com só débito (sem crédito): mensagem de erro nomeia especificamente a coluna de crédito que falta', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;

    app.prepararImportacao('data,descricao,debito\n2026-01-01,Teste,10.00');

    const erro = app['erro']();
    expect(erro).toContain('crédito');
    expect(erro).not.toContain('Faltou encontrar: data');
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

const OFX_1X_EXEMPLO = `OFXHEADER:100
DATA:OFXSGML
VERSION:102
SECURITY:NONE
ENCODING:USASCII
CHARSET:1252

<OFX>
<BANKMSGSRSV1>
<STMTTRNRS>
<STMTRS>
<BANKTRANLIST>
<STMTTRN>
<TRNTYPE>DEBIT
<DTPOSTED>20260105120000[-3:GMT]
<TRNAMT>-18.40
<FITID>OFX-0001
<NAME>Uber Trip Centro
</STMTTRN>
<STMTTRN>
<TRNTYPE>CREDIT
<DTPOSTED>20260110
<TRNAMT>4500.00
<FITID>OFX-0002
<NAME>Pagamento Folha Salario
</STMTTRN>
</BANKTRANLIST>
</STMTRS>
</STMTTRNRS>
</BANKMSGSRSV1>
</OFX>`;

const OFX_2X_EXEMPLO = `<?xml version="1.0" encoding="UTF-8"?>
<?OFX OFXHEADER="200" VERSION="211" SECURITY="NONE" OLDFILEUID="NONE" NEWFILEUID="NONE"?>
<OFX>
  <BANKMSGSRSV1>
    <STMTTRNRS>
      <STMTRS>
        <BANKTRANLIST>
          <STMTTRN>
            <TRNTYPE>DEBIT</TRNTYPE>
            <DTPOSTED>20260215000000.000[-03:EST]</DTPOSTED>
            <TRNAMT>-25,50</TRNAMT>
            <FITID>FIT-9001</FITID>
            <NAME>Mercado Bom Preco</NAME>
          </STMTTRN>
        </BANKTRANLIST>
      </STMTRS>
    </STMTTRNRS>
  </BANKMSGSRSV1>
</OFX>`;

describe('App — importação de extrato OFX', () => {
  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [App],
    }).compileComponents();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('prepararImportacaoOfx monta a mesma prévia de conferência do CSV, sem importar ainda', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;

    app.prepararImportacaoOfx(OFX_1X_EXEMPLO);

    expect(app['transacoes']().length).toBe(0);
    const previa = app['previaImportacao']();
    expect(previa).not.toBeNull();
    expect(previa?.formato).toBeNull();
    expect(previa?.versaoOfx).toBe('1.x');
    expect(previa?.totalLinhas).toBe(2);
    expect(previa?.amostra[0].descricao).toBe('Uber Trip Centro');
  });

  it('confirmarImportacao efetiva as transações de uma prévia OFX, guardando o identificador (FITID)', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;

    app.prepararImportacaoOfx(OFX_1X_EXEMPLO);
    app.confirmarImportacao();

    expect(app['transacoes']().length).toBe(2);
    expect(app['transacoes']()[0]).toMatchObject({
      data: '2026-01-05',
      descricao: 'Uber Trip Centro',
      valor: -18.4,
      identificador: 'OFX-0001',
    });
    expect(app['previaImportacao']()).toBeNull();
  });

  it('OFX 2.x (XML) com valor decimal em vírgula e data com fuso é lido e importado certo', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;

    app.prepararImportacaoOfx(OFX_2X_EXEMPLO);
    expect(app['previaImportacao']()?.versaoOfx).toBe('2.x');

    app.confirmarImportacao();
    expect(app['transacoes']()[0].data).toBe('2026-02-15');
    expect(app['transacoes']()[0].valor).toBe(-25.5);
  });

  it('onArquivoSelecionado roteia um arquivo .ofx pro parser de OFX automaticamente (detecção por conteúdo)', async () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    const buffer = new TextEncoder().encode(OFX_1X_EXEMPLO).buffer;
    const arquivoOfx = { arrayBuffer: () => Promise.resolve(buffer) } as unknown as File;
    const evento = { target: { files: [arquivoOfx], value: '' } } as unknown as Event;

    await app.onArquivoSelecionado(evento);

    expect(app['erro']()).toBeNull();
    expect(app['previaImportacao']()?.versaoOfx).toBe('1.x');
  });

  it('arquivo OFX sem transações (ou que não é OFX de verdade) mostra erro claro e não monta prévia', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;

    app.prepararImportacaoOfx('<OFX><BANKMSGSRSV1></BANKMSGSRSV1></OFX>');

    expect(app['previaImportacao']()).toBeNull();
    expect(app['erro']()).toContain('transações no arquivo OFX');
    expect(app['transacoes']().length).toBe(0);
  });

  it('OFX truncado (STMTTRN sem fechamento) não quebra a importação: só não encontra transações', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    const truncado = OFX_1X_EXEMPLO.slice(0, OFX_1X_EXEMPLO.indexOf('<STMTTRN>', 10) + 20);

    expect(() => app.prepararImportacaoOfx(truncado)).not.toThrow();
    expect(app['previaImportacao']()).toBeNull();
    expect(app['erro']()).toContain('transações no arquivo OFX');
  });

  it('arquivo OFX em Latin-1 (com acentuação) é decodificado corretamente na importação real', async () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    const ofxLatin1 = OFX_1X_EXEMPLO.replace('Uber Trip Centro', 'Padaria Pão e Café - Seção Matinal');
    const buffer = Uint8Array.from(ofxLatin1, (caractere) => caractere.charCodeAt(0)).buffer;
    const arquivoLatin1 = { arrayBuffer: () => Promise.resolve(buffer) } as unknown as File;
    const evento = { target: { files: [arquivoLatin1], value: '' } } as unknown as Event;

    await app.onArquivoSelecionado(evento);

    expect(app['erro']()).toBeNull();
    expect(app['previaImportacao']()?.amostra[0].descricao).toBe('Padaria Pão e Café - Seção Matinal');
  });

  it('reimportar o mesmo OFX com o padrão (pular repetidas) não dobra a lista, mesmo com a descrição levemente diferente', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;

    app.prepararImportacaoOfx(OFX_1X_EXEMPLO);
    app.confirmarImportacao();
    expect(app['transacoes']().length).toBe(2);

    const reexportado = OFX_1X_EXEMPLO.replace('Uber Trip Centro', 'Uber Trip Centro LTDA');
    app.prepararImportacaoOfx(reexportado);
    expect(app['previaImportacao']()?.totalRepetidas).toBe(2);

    app.confirmarImportacao();
    expect(app['transacoes']().length).toBe(2);
  });

  it('importar um CSV sobreposto a um OFX já importado não duplica as transações em comum (heurística de data+valor+descrição)', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;

    app.prepararImportacaoOfx(OFX_1X_EXEMPLO);
    app.confirmarImportacao();
    expect(app['transacoes']().length).toBe(2);

    const csvSobreposto =
      'data,descricao,valor\n2026-01-05,Uber Trip Centro,-18.40\n2026-01-20,Farmacia,-30.00';
    app.prepararImportacao(csvSobreposto);
    expect(app['previaImportacao']()?.totalRepetidas).toBe(1);

    app.confirmarImportacao();
    expect(app['transacoes']().length).toBe(3);
  });
});

describe('App — confirmarLoteImportacao (fim da importação de vários arquivos de uma vez)', () => {
  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({ imports: [App] }).compileComponents();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('soma as linhas do lote numa ÚNICA atualização, categorizando cada uma automaticamente', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;

    app.confirmarLoteImportacao([
      { data: '2026-06-01', descricao: 'Uber Trip Centro', valor: -18.4, origem: 'csv' },
      { data: '2026-06-02', descricao: 'Pagamento Folha Salario', valor: 4500, origem: 'csv' },
    ]);

    const transacoes = app['transacoes']();
    expect(transacoes.length).toBe(2);
    expect(transacoes[0].categoria).toBe('Transporte');
    expect(transacoes[1].categoria).toBe('Salário');
    expect(transacoes.every((t) => !t.categoriaCorrigida)).toBe(true);
  });

  it('preserva o identificador (FITID) só das linhas de origem OFX', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;

    app.confirmarLoteImportacao([
      { data: '2026-06-01', descricao: 'Mercado', valor: -50, identificador: 'FIT-77', origem: 'ofx' },
      { data: '2026-06-02', descricao: 'Padaria', valor: -10, origem: 'csv' },
    ]);

    const [doOfx, doCsv] = app['transacoes']();
    expect(doOfx.identificador).toBe('FIT-77');
    expect(doCsv.identificador).toBeUndefined();
  });

  it('soma às transações já existentes (não substitui) e persiste', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    const totalAntes = app['transacoes']().length;

    app.confirmarLoteImportacao([{ data: '2026-06-01', descricao: 'Mercado', valor: -50, origem: 'csv' }]);

    expect(app['transacoes']().length).toBe(totalAntes + 1);
    const persistence = app['persistence'];
    expect(persistence.carregarTransacoes().length).toBe(totalAntes + 1);
  });

  it('lote vazio (nada de novo em nenhum arquivo) não altera a lista', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    const totalAntes = app['transacoes']().length;

    app.confirmarLoteImportacao([]);

    expect(app['transacoes']().length).toBe(totalAntes);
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

    // Mesma descrição, data diferente (nova compra de verdade, não reimportação do mesmo
    // período) -- senão a detecção de repetida
    // pularia a linha por ser idêntica à já importada.
    app.importarCsv('data,descricao,valor\n2026-02-02,Uber Trip Centro,-18.40');

    const novaUltima = app['transacoes']().at(-1)!;
    expect(novaUltima.categoria).toBe('Lazer');
    expect(novaUltima.categoriaCorrigida).toBe(false);
  });

  it('remover a regra faz a próxima importação voltar à categoria automática original', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    const [primeira] = app['transacoes']();
    app.corrigirCategoria(primeira.id, 'Lazer');
    const [regra] = app['regras']();

    app.confirmarRemoverRegra(regra.id);
    app.importarCsv('data,descricao,valor\n2026-02-02,Uber Trip Centro,-18.40');

    expect(app['transacoes']().at(-1)!.categoria).toBe('Transporte');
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

    expect(app['transacoes']().at(-1)!.categoria).toBe('Lazer');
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

    expect(app['transacoes']().at(-1)!.categoria).toBe('Saúde');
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

    expect(app['transacoes']().at(-1)!.categoria).toBe('Lazer');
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

describe('App — oferta de regra (trecho sem número de documento) ao corrigir categoria', () => {
  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({ imports: [App] }).compileComponents();
  });

  afterEach(() => {
    localStorage.clear();
  });

  const CSV_IFOOD = `data,descricao,valor
2026-01-01,iFood Pedido 1111,-20.00
2026-01-02,iFood Pedido 2222,-25.00
2026-01-03,iFood Pedido 3333,-30.00
2026-01-04,Mercado Bom Preco,-50.00`;

  it('oferece o trecho sem o número de documento, com a contagem de transações que seriam reclassificadas', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_IFOOD);
    const [primeira] = app['transacoes']();

    app.corrigirCategoria(primeira.id, 'Lazer');

    const oferta = app['ofertaRegra']();
    expect(oferta?.trecho).toBe('iFood Pedido');
    expect(oferta?.quantidade).toBe(2);
    expect(app['anuncio']()).toContain('iFood Pedido');
  });

  it('sem outra transação batendo o trecho, não oferece nada', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv('data,descricao,valor\n2026-01-01,iFood Pedido 1111,-20.00');
    const [unica] = app['transacoes']();

    app.corrigirCategoria(unica.id, 'Lazer');

    expect(app['ofertaRegra']()).toBeNull();
  });

  it('descrição sem número nem data (nada a generalizar) não oferece nada', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_IFOOD);
    const mercado = app['transacoes']().find((t: { descricao: string }) => t.descricao === 'Mercado Bom Preco')!;

    app.corrigirCategoria(mercado.id, 'Lazer');

    expect(app['ofertaRegra']()).toBeNull();
  });

  it('"Criar regra" generaliza o padrão da regra e reclassifica na hora as outras transações que casam', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_IFOOD);
    const [primeira, segunda, terceira] = app['transacoes']();
    app.corrigirCategoria(primeira.id, 'Lazer');

    app['aceitarOfertaRegra']();

    expect(app['regras']().length).toBe(1);
    expect(app['regras']()[0].padrao).toBe('iFood Pedido');
    expect(app['transacoes']().find((t: { id: string }) => t.id === segunda.id)?.categoria).toBe('Lazer');
    expect(app['transacoes']().find((t: { id: string }) => t.id === terceira.id)?.categoria).toBe('Lazer');
    expect(app['ofertaRegra']()).toBeNull();
    expect(app['anuncio']()).toContain('2');
  });

  it('"Criar regra" persiste a reclassificação depois de recarregar a página', async () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_IFOOD);
    const [primeira, , terceira] = app['transacoes']();
    app.corrigirCategoria(primeira.id, 'Lazer');
    app['aceitarOfertaRegra']();

    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({ imports: [App] }).compileComponents();
    const depoisDoReload = TestBed.createComponent(App).componentInstance;

    expect(depoisDoReload['regras']()[0]?.padrao).toBe('iFood Pedido');
    const terceiraRecarregada = depoisDoReload['transacoes']().find((t: { id: string }) => t.id === terceira.id);
    expect(terceiraRecarregada?.categoria).toBe('Lazer');
  });

  it('desfazer depois de "Criar regra" restaura o padrão exato da regra e as categorias das transações', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_IFOOD);
    const [primeira, segunda, terceira] = app['transacoes']();
    app.corrigirCategoria(primeira.id, 'Lazer');
    app['aceitarOfertaRegra']();

    app.desfazerUltimaAcao();

    expect(app['regras']()[0]?.padrao).toBe('iFood Pedido 1111');
    expect(app['transacoes']().find((t: { id: string }) => t.id === segunda.id)?.categoria).toBe('Alimentação');
    expect(app['transacoes']().find((t: { id: string }) => t.id === terceira.id)?.categoria).toBe('Alimentação');
  });

  it('"Agora não" fecha a oferta e não insiste de novo nesta sessão para o mesmo trecho', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_IFOOD);
    const [primeira, segunda] = app['transacoes']();
    app.corrigirCategoria(primeira.id, 'Lazer');

    app['recusarOfertaRegra']();
    expect(app['ofertaRegra']()).toBeNull();

    app.corrigirCategoria(segunda.id, 'Saúde');

    expect(app['ofertaRegra']()).toBeNull();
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

  it('desfazer mostra o aviso "desfeita" na região anunciada ao leitor de tela', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    const [primeira] = app['transacoes']();
    app.corrigirCategoria(primeira.id, 'Lazer');

    app.desfazerUltimaAcao();

    expect(app['anuncio']()).toContain('desfeita');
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

  it('recarregar a página mantém o mês escolhido no filtro', async () => {
    await TestBed.configureTestingModule({ imports: [App] }).compileComponents();
    const primeiraInstancia = TestBed.createComponent(App).componentInstance;
    primeiraInstancia.importarCsv(CSV_EXEMPLO);
    primeiraInstancia.atualizarFiltroMes('2026-01');

    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({ imports: [App] }).compileComponents();
    const depoisDoReload = TestBed.createComponent(App).componentInstance;

    expect(depoisDoReload['filtroMes']()).toBe('2026-01');
  });

  it('confirmar "Apagar tudo" também limpa o mês do filtro, inclusive depois de recarregar', async () => {
    await TestBed.configureTestingModule({ imports: [App] }).compileComponents();
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    app.atualizarFiltroMes('2026-01');
    fixture.detectChanges();

    fixture.nativeElement.querySelector('[data-testid="botao-apagar-tudo"]').click();
    fixture.detectChanges();
    fixture.nativeElement.querySelector('[data-testid="botao-confirmar-apagar-tudo"]').click();
    fixture.detectChanges();

    expect(app['filtroMes']()).toBe('todos');

    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({ imports: [App] }).compileComponents();
    const depoisDoReload = TestBed.createComponent(App).componentInstance;
    expect(depoisDoReload['filtroMes']()).toBe('todos');
  });

  it('armazenamento indisponível mostra aviso e não quebra a tela', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('SecurityError: localStorage bloqueado');
    });
    await TestBed.configureTestingModule({ imports: [App] }).compileComponents();
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();

    expect(() => fixture.componentInstance.importarCsv(CSV_EXEMPLO)).not.toThrow();
    expect(fixture.nativeElement.querySelector('[data-testid="aviso-privacidade-indisponivel"]')).toBeTruthy();
    vi.restoreAllMocks();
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

  it('busca por descrição ignora acentos: "cafe" acha "Café" e "açucar" acha "Açúcar"', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv('data,descricao,valor\n2026-01-05,Café com Açúcar,-12.00');

    app.atualizarBusca('cafe');
    expect(app['transacoesFiltradas']().length).toBe(1);

    app.atualizarBusca('acucar');
    expect(app['transacoesFiltradas']().length).toBe(1);

    app.atualizarBusca('CAFÉ');
    expect(app['transacoesFiltradas']().length).toBe(1);
  });

  it('filtro por categoria (uma selecionada) mostra só as transações daquela categoria', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);

    app.atualizarFiltroCategoria({ categoria: 'Alimentação', selecionada: true });

    const filtradas = app['transacoesFiltradas']();
    expect(filtradas.length).toBe(1);
    expect(filtradas[0].categoria).toBe('Alimentação');
  });

  it('filtro por categoria com várias marcadas mostra a união delas, não a interseção', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_DOIS_MESES);

    app.atualizarFiltroCategoria({ categoria: 'Alimentação', selecionada: true });
    app.atualizarFiltroCategoria({ categoria: 'Transporte', selecionada: true });

    const filtradas = app['transacoesFiltradas']();
    expect(filtradas.length).toBe(3);
    expect(filtradas.every((t) => t.categoria === 'Alimentação' || t.categoria === 'Transporte')).toBe(true);
  });

  it('desmarcar uma categoria some só com ela, mantendo as demais marcadas', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_DOIS_MESES);

    app.atualizarFiltroCategoria({ categoria: 'Alimentação', selecionada: true });
    app.atualizarFiltroCategoria({ categoria: 'Transporte', selecionada: true });
    app.atualizarFiltroCategoria({ categoria: 'Transporte', selecionada: false });

    const filtradas = app['transacoesFiltradas']();
    expect(filtradas.length).toBe(1);
    expect(filtradas[0].categoria).toBe('Alimentação');
  });

  it('nenhuma categoria marcada (padrão) mostra todas as categorias', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);

    app.atualizarFiltroCategoria({ categoria: 'Lazer', selecionada: true });
    app.atualizarFiltroCategoria({ categoria: 'Lazer', selecionada: false });

    expect(app['transacoesFiltradas']().length).toBe(3);
  });

  it('"só sem categoria" mostra só as transações na categoria "Outros", ignorando o filtro por categoria', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv('data,descricao,valor\n2026-01-02,Compra Aleatoria,-10.00\n2026-01-03,Mercado Bom Preco,-50.00');

    app.atualizarFiltroSemCategoria(true);

    const filtradas = app['transacoesFiltradas']();
    expect(filtradas.length).toBe(1);
    expect(filtradas[0].categoria).toBe('Outros');
  });

  it('faixa de valor (mínimo e máximo) mostra só as transações dentro do intervalo', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_DOIS_MESES);

    app.atualizarFiltroValorMin('-50');
    app.atualizarFiltroValorMax('-1');

    const filtradas = app['transacoesFiltradas']();
    expect(filtradas.map((t) => t.descricao).sort()).toEqual(['Farmacia Popular', 'Uber Aeroporto', 'Uber Trip Centro']);
  });

  it('faixa de valor invertida (mínimo maior que o máximo) não encontra nenhuma transação', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_DOIS_MESES);

    app.atualizarFiltroValorMin('100');
    app.atualizarFiltroValorMax('-100');

    expect(app['transacoesFiltradas']()).toEqual([]);
  });

  it('campo de valor com texto não numérico é tratado como "sem limite" (não trava o filtro)', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_DOIS_MESES);

    app.atualizarFiltroValorMin('abc');

    expect(app['filtroValorMin']()).toBeNull();
    expect(app['transacoesFiltradas']().length).toBe(5);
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
    app.atualizarFiltroCategoria({ categoria: 'Transporte', selecionada: true });
    app.atualizarFiltroMes('2026-02');

    const filtradas = app['transacoesFiltradas']();
    expect(filtradas.length).toBe(1);
    expect(filtradas[0].descricao).toBe('Uber Aeroporto');
  });

  it('busca + várias categorias + faixa de valor + mês combinados aplicam E lógico sobre todos os filtros', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_DOIS_MESES);

    app.atualizarBusca('uber');
    app.atualizarFiltroCategoria({ categoria: 'Transporte', selecionada: true });
    app.atualizarFiltroCategoria({ categoria: 'Alimentação', selecionada: true });
    app.atualizarFiltroValorMin('-100');
    app.atualizarFiltroValorMax('0');
    app.atualizarFiltroMes('2026-01');

    const filtradas = app['transacoesFiltradas']();
    expect(filtradas.length).toBe(1);
    expect(filtradas[0].descricao).toBe('Uber Trip Centro');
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
    app.atualizarFiltroCategoria({ categoria: 'Salário', selecionada: true });
    fixture.detectChanges();

    const resumo = fixture.nativeElement.querySelector('[data-testid="filtros-resumo"]');
    expect(resumo.getAttribute('role')).toBe('status');
    expect(resumo.getAttribute('aria-live')).toBe('polite');
    expect(resumo.textContent).toContain('1 transação');
    expect(resumo.textContent).toContain('4.500,00');
  });

  it('importar um novo CSV reseta busca e filtros aplicados anteriormente', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    app.atualizarBusca('uber');
    app.atualizarFiltroCategoria({ categoria: 'Transporte', selecionada: true });
    app.atualizarFiltroSemCategoria(true);
    app.atualizarFiltroValorMin('-100');
    app.atualizarFiltroValorMax('100');
    app.atualizarFiltroMes('2026-01');

    app.importarCsv(CSV_DOIS_MESES);

    expect(app['buscaDescricao']()).toBe('');
    expect(app['filtroCategorias']().size).toBe(0);
    expect(app['filtroSemCategoria']()).toBe(false);
    expect(app['filtroValorMin']()).toBeNull();
    expect(app['filtroValorMax']()).toBeNull();
    expect(app['filtroMes']()).toBe('todos');
    expect(app['transacoesFiltradas']().length).toBe(5);
  });

  it('"Apagar tudo" reseta busca e filtros junto com as transações', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    app.atualizarBusca('uber');
    app.atualizarFiltroCategoria({ categoria: 'Transporte', selecionada: true });

    app.apagarTudo();

    expect(app['buscaDescricao']()).toBe('');
    expect(app['filtroCategorias']().size).toBe(0);
    expect(app['filtroMes']()).toBe('todos');
  });

  it('o filtro por categoria não lista "Outros" (o atalho dedicado é a checkbox "Só sem categoria")', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv('data,descricao,valor\n2026-01-02,Compra Aleatoria,-10.00');
    fixture.detectChanges();

    const filtroCategorias = fixture.nativeElement.querySelector('[data-testid="filtro-categorias"]');
    expect(filtroCategorias.textContent).not.toContain('Outros');
    expect(fixture.nativeElement.querySelector('[data-testid="filtro-sem-categoria"]')).toBeTruthy();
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

  it('botão "Limpar filtros" fica desabilitado sem filtro ativo e habilitado com busca, categoria ou mês aplicados', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    fixture.detectChanges();

    const botao = fixture.nativeElement.querySelector('[data-testid="botao-limpar-filtros"]');
    const botaoReal = () => botao.querySelector(SELETOR_BOTAO_MWC);
    expect(botaoReal().disabled).toBe(true);

    app.atualizarBusca('uber');
    fixture.detectChanges();
    expect(botaoReal().disabled).toBe(false);
  });

  it('clicar em "Limpar filtros" zera busca e filtros de categoria, sem categoria, valor e mês, voltando a mostrar todas as transações', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_DOIS_MESES);
    app.atualizarBusca('uber');
    app.atualizarFiltroCategoria({ categoria: 'Transporte', selecionada: true });
    app.atualizarFiltroValorMin('-100');
    app.atualizarFiltroMes('2026-02');
    fixture.detectChanges();

    const botao = fixture.nativeElement.querySelector('[data-testid="botao-limpar-filtros"]');
    clicarBotao(botao);
    fixture.detectChanges();

    expect(app['buscaDescricao']()).toBe('');
    expect(app['filtroCategorias']().size).toBe(0);
    expect(app['filtroValorMin']()).toBeNull();
    expect(app['filtroMes']()).toBe('todos');
    expect(app['transacoesFiltradas']().length).toBe(5);
  });

  it('recorte vazio: botão "Limpar filtros" aparece habilitado e, ao clicar, sai do estado vazio', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    app.atualizarBusca('inexistente-xyz');
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[data-testid="estado-vazio-filtro"]')).toBeTruthy();
    const botao = fixture.nativeElement.querySelector('[data-testid="botao-limpar-filtros"]');
    expect(botao.querySelector(SELETOR_BOTAO_MWC).disabled).toBe(false);

    clicarBotao(botao);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[data-testid="estado-vazio-filtro"]')).toBeNull();
    expect(app['transacoesFiltradas']().length).toBe(3);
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
    expect(linhaTransporte.textContent).toContain('-R$\u00a018,40');
  });

  it('resumoCategoriasRecorte calcula a largura da barra relativa à maior categoria do recorte (100% pra maior)', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);

    const resumo = app['resumoCategoriasRecorte']() as Array<{ categoria: string; valor: number; largura: number }>;
    const salario = resumo.find((item) => item.categoria === 'Salário')!;
    const alimentacao = resumo.find((item) => item.categoria === 'Alimentação')!;
    const transporte = resumo.find((item) => item.categoria === 'Transporte')!;

    expect(salario.largura).toBeCloseTo(100, 2);
    expect(alimentacao.largura).toBeCloseTo((152.3 / 4500) * 100, 2);
    expect(transporte.largura).toBeCloseTo((18.4 / 4500) * 100, 2);
  });

  it('categoria única no recorte: a barra ocupa 100% de largura e 100% do percentual', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(`data,descricao,valor
2026-01-02,Uber Trip Centro,-18.40
2026-01-05,Uber Aeroporto,-45.00`);

    const resumo = app['resumoCategoriasRecorte']() as Array<{
      categoria: string;
      largura: number;
      percentual: number;
    }>;
    expect(resumo.length).toBe(1);
    expect(resumo[0].largura).toBeCloseTo(100, 2);
    expect(resumo[0].percentual).toBeCloseTo(100, 2);
  });

  it('recorte com valores negativos e positivos: largura e percentual usam o valor absoluto, mas o valor mantém o sinal', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);

    const resumo = app['resumoCategoriasRecorte']() as Array<{ categoria: string; valor: number; largura: number }>;
    const salario = resumo.find((item) => item.categoria === 'Salário')!;
    const transporte = resumo.find((item) => item.categoria === 'Transporte')!;

    expect(salario.valor).toBeGreaterThan(0);
    expect(transporte.valor).toBeLessThan(0);
    expect(salario.largura).toBeGreaterThan(0);
    expect(transporte.largura).toBeGreaterThan(0);
  });

  it('mês/recorte vazio: nenhuma barra renderiza, só a mensagem de "nenhuma transação"', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    app.atualizarBusca('nao existe nenhuma transacao assim');
    fixture.detectChanges();

    expect(app['resumoCategoriasRecorte']().length).toBe(0);
    expect(fixture.nativeElement.querySelector('[data-testid="barras-resumo-mes-categoria"]')).toBeNull();
    expect(fixture.nativeElement.querySelector('[data-testid="resumo-mes-categoria-vazio"]')).toBeTruthy();
  });

  it('renderiza uma barra horizontal por categoria, com role="img" e texto alternativo (valor e percentual, não só a cor)', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    fixture.detectChanges();

    const barras = fixture.nativeElement.querySelector('[data-testid="barras-resumo-mes-categoria"]') as HTMLElement;
    expect(barras).toBeTruthy();
    expect(barras.getAttribute('role')).toBe('img');
    const altText = barras.getAttribute('aria-label') ?? '';
    expect(altText).toContain('Transporte');
    expect(altText).toContain('-R$\u00a018,40');
    expect(altText.length).toBeGreaterThan(0);

    const barraTransporte = fixture.nativeElement.querySelector(
      '[data-testid="barra-resumo-mes-categoria-Transporte"]',
    ) as HTMLElement;
    expect(barraTransporte.textContent).toContain('-R$\u00a018,40');
    const fill = barraTransporte.querySelector('.barra-fill') as HTMLElement;
    expect(fill.classList.contains('negativo')).toBe(true);

    const larguraEsperada = (
      app['resumoCategoriasRecorte']() as Array<{ categoria: string; largura: number }>
    ).find((item) => item.categoria === 'Transporte')!.largura;
    expect(parseFloat(fill.style.width)).toBeCloseTo(larguraEsperada, 4);
  });

  it('corrigir a categoria de uma transação recalcula a largura das barras envolvidas', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    fixture.detectChanges();
    const uber = app['transacoes']().find((t) => t.descricao === 'Uber Trip Centro')!;

    const larguraAlimentacaoAntes = (
      app['resumoCategoriasRecorte']() as Array<{ categoria: string; largura: number }>
    ).find((item) => item.categoria === 'Alimentação')!.largura;
    expect(larguraAlimentacaoAntes).toBeCloseTo((152.3 / 4500) * 100, 2);

    // Move Uber (-18.40, Transporte) para Alimentação: o total da categoria
    // vira -170.70 (152.30 + 18.40), largura tem que refletir a soma nova.
    app.corrigirCategoria(uber.id, 'Alimentação');

    const resumoDepois = app['resumoCategoriasRecorte']() as Array<{
      categoria: string;
      valor: number;
      largura: number;
    }>;
    expect(resumoDepois.find((item) => item.categoria === 'Transporte')).toBeUndefined();
    const alimentacaoDepois = resumoDepois.find((item) => item.categoria === 'Alimentação')!;
    expect(alimentacaoDepois.valor).toBeCloseTo(-170.7, 2);
    expect(alimentacaoDepois.largura).toBeCloseTo((170.7 / 4500) * 100, 2);
    expect(alimentacaoDepois.largura).not.toBeCloseTo(larguraAlimentacaoAntes, 2);
  });

  it('o painel de resumo por categoria não aparece sem transações importadas', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[data-testid="painel-resumo-mes-categoria"]')).toBeNull();
  });
});

describe('App — meta mensal por categoria com progresso', () => {
  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [App],
    }).compileComponents();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('categoria sem meta definida: estado "sem-meta", sem campo de progresso', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);

    const resumo = app['metasCategorias']() as Array<{ categoria: string; meta: number | null; estadoMeta: string }>;
    const transporte = resumo.find((item) => item.categoria === 'Transporte')!;
    expect(transporte.meta).toBeNull();
    expect(transporte.estadoMeta).toBe('sem-meta');
  });

  it('79% da meta: estado "dentro"', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    app.atualizarMeta('Transporte', (18.4 / 0.79).toFixed(2));

    const resumo = app['metasCategorias']() as Array<{ categoria: string; estadoMeta: string; percentualMeta: number | null }>;
    const transporte = resumo.find((item) => item.categoria === 'Transporte')!;
    expect(transporte.estadoMeta).toBe('dentro');
    expect(transporte.percentualMeta).toBeCloseTo(79, 0);
  });

  it('80% da meta (limiar): estado "perto"', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    app.atualizarMeta('Transporte', '23');

    const resumo = app['metasCategorias']() as Array<{ categoria: string; estadoMeta: string; percentualMeta: number | null }>;
    const transporte = resumo.find((item) => item.categoria === 'Transporte')!;
    expect(transporte.percentualMeta).toBeCloseTo(80, 0);
    expect(transporte.estadoMeta).toBe('perto');
  });

  it('100% da meta: ainda "perto"', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    app.atualizarMeta('Transporte', '18.40');

    const resumo = app['metasCategorias']() as Array<{ categoria: string; estadoMeta: string; percentualMeta: number | null }>;
    const transporte = resumo.find((item) => item.categoria === 'Transporte')!;
    expect(transporte.percentualMeta).toBeCloseTo(100, 0);
    expect(transporte.estadoMeta).toBe('perto');
  });

  it('acima da meta: estado "acima"', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    app.atualizarMeta('Transporte', '10');

    const resumo = app['metasCategorias']() as Array<{ categoria: string; estadoMeta: string; percentualMeta: number | null }>;
    const transporte = resumo.find((item) => item.categoria === 'Transporte')!;
    expect(transporte.estadoMeta).toBe('acima');
    expect(transporte.percentualMeta).toBeGreaterThan(100);
  });

  it('meta "0" é tratada como remover a meta (sem meta), não "gastou infinito"', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    app.atualizarMeta('Transporte', '50');

    app.atualizarMeta('Transporte', '0');

    const resumo = app['metasCategorias']() as Array<{ categoria: string; meta: number | null; estadoMeta: string }>;
    const transporte = resumo.find((item) => item.categoria === 'Transporte')!;
    expect(transporte.meta).toBeNull();
    expect(transporte.estadoMeta).toBe('sem-meta');
  });

  it('meta com valor negativo é removida; texto que não é número mantém a anterior', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    const metaDeTransporte = () =>
      (app['metasCategorias']() as Array<{ categoria: string; meta: number | null }>).find(
        (item) => item.categoria === 'Transporte',
      )!.meta;
    app.atualizarMeta('Transporte', '50');

    app.atualizarMeta('Transporte', '-10');
    expect(metaDeTransporte()).toBeNull();

    app.atualizarMeta('Transporte', '50');
    app.atualizarMeta('Transporte', 'abc');
    expect(metaDeTransporte()).toBe(50);
  });

  it('transação com valor negativo (despesa): o percentual usa o valor absoluto do gasto', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO); // Transporte = -18.40
    app.atualizarMeta('Transporte', '36.80');

    const resumo = app['metasCategorias']() as Array<{ categoria: string; percentualMeta: number | null }>;
    expect(resumo.find((item) => item.categoria === 'Transporte')!.percentualMeta).toBeCloseTo(50, 0);
  });

  it('meta definida persiste entre instâncias do componente (simula reload da página)', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    app.atualizarMeta('Transporte', '100');

    const novaInstancia = TestBed.createComponent(App).componentInstance;
    novaInstancia.importarCsv(CSV_EXEMPLO);
    const resumo = novaInstancia['metasCategorias']() as Array<{ categoria: string; meta: number | null }>;
    expect(resumo.find((item) => item.categoria === 'Transporte')!.meta).toBe(100);
  });

  it('a UI expõe o campo de meta, a barra de progresso e o estado com texto + ícone (não só a cor)', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    app.atualizarMeta('Transporte', '10'); // acima da meta
    fixture.detectChanges();

    const input = fixture.nativeElement.querySelector('[data-testid="meta-input-Transporte"]') as HTMLInputElement;
    expect(input).toBeTruthy();
    expect(input.value).toBe('10,00');

    const estado = fixture.nativeElement.querySelector('[data-testid="meta-estado-Transporte"]') as HTMLElement;
    expect(estado.classList.contains('acima')).toBe(true);
    expect(estado.textContent).toContain('Acima da meta');
    expect(estado.querySelector('.meta-icone')?.textContent?.trim().length).toBeGreaterThan(0);

    const trilha = fixture.nativeElement.querySelector('[data-testid="meta-linha-Transporte"] .meta-trilha') as HTMLElement;
    expect(trilha.getAttribute('role')).toBe('img');
    expect(trilha.getAttribute('aria-label')).toContain('Transporte');
  });

  it('categoria sem meta mostra "Sem meta definida" em vez de uma barra de progresso', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    fixture.detectChanges();

    const estado = fixture.nativeElement.querySelector('[data-testid="meta-estado-Transporte"]') as HTMLElement;
    expect(estado.textContent).toContain('Sem meta definida');
    expect(fixture.nativeElement.querySelector('[data-testid="meta-linha-Transporte"] .meta-trilha')).toBeNull();
  });

  it('trocar o mês do filtro recalcula o progresso contra a meta no mês selecionado', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(`data,descricao,valor
2026-01-05,Uber Trip Centro,-50.00
2026-02-03,Mercado Bom Preco,-20.00`);
    app.atualizarMeta('Transporte', '100');

    app.atualizarFiltroMes('2026-01');
    const resumoJaneiro = app['metasCategorias']() as Array<{ categoria: string; percentualMeta: number | null }>;
    expect(resumoJaneiro.find((item) => item.categoria === 'Transporte')!.percentualMeta).toBeCloseTo(50, 0);

    app.atualizarFiltroMes('2026-02');
    const resumoFevereiro = app['metasCategorias']() as Array<{ categoria: string }>;
    expect(resumoFevereiro.find((item) => item.categoria === 'Transporte')).toBeUndefined();
  });

  it('renomear uma categoria com meta definida move a meta pro nome novo', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    app.atualizarMeta('Transporte', '100');
    const categoriaTransporte = app['categorias']().find((c: { nome: string }) => c.nome === 'Transporte')!;

    app.renomearCategoria(categoriaTransporte.id, 'Mobilidade');

    const resumo = app['metasCategorias']() as Array<{ categoria: string; meta: number | null }>;
    expect(resumo.find((item) => item.categoria === 'Mobilidade')!.meta).toBe(100);
  });

  it('"apagar tudo" também remove as metas definidas', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    app.atualizarMeta('Transporte', '100');

    app.apagarTudo();
    app.importarCsv(CSV_EXEMPLO);

    const resumo = app['metasCategorias']() as Array<{ categoria: string; meta: number | null }>;
    expect(resumo.find((item) => item.categoria === 'Transporte')!.meta).toBeNull();
  });

  it('"Salvar regras" inclui as metas no arquivo exportado', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    app.atualizarMeta('Transporte', '100');
    const gerarJsonSpy = vi.spyOn(app['rulesFileService'], 'gerarJson');
    vi.spyOn(app['rulesFileService'], 'baixarJson').mockImplementation(() => {});

    app.salvarRegras();

    expect(gerarJsonSpy).toHaveBeenCalledWith(app['rulesService'].regras(), { Transporte: 100 });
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

  it('abrirResumoImpressao mostra a página de resumo e esconde a tela principal', async () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_DOIS_MESES);
    fixture.detectChanges();

    app.abrirResumoImpressao();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(fixture.nativeElement.querySelector('[data-testid="pagina-resumo-impressao"]')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('[data-testid="painel-resumo"]')).toBeNull();
  });

  it('fecharResumoImpressao volta a mostrar a tela principal', async () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_DOIS_MESES);
    app.abrirResumoImpressao();
    fixture.detectChanges();
    await fixture.whenStable();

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

  it('sem transações, mesResumoEfetivo é null e o resumo mostra a mensagem de mês vazio', async () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.abrirResumoImpressao();
    fixture.detectChanges();
    await fixture.whenStable();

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

  it('a folha de impressão mostra as barras por categoria do mês (role="img" + aria-label)', async () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_DOIS_MESES);
    app.abrirResumoImpressao();
    fixture.detectChanges();
    await fixture.whenStable();

    const barras = fixture.nativeElement.querySelector('[data-testid="folha-resumo-barras"]') as HTMLElement;
    expect(barras).toBeTruthy();
    expect(barras.getAttribute('role')).toBe('img');
    expect(barras.getAttribute('aria-label')).toContain('Salário');
    expect(fixture.nativeElement.querySelector('[data-testid="folha-resumo-barra-Salário"]')).toBeTruthy();
  });

  it('sem meta definida em nenhuma categoria, a folha de impressão não mostra a seção de metas', async () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_DOIS_MESES);
    app.abrirResumoImpressao();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(app['temMetasMesResumo']()).toBe(false);
    expect(fixture.nativeElement.querySelector('[data-testid="folha-resumo-metas"]')).toBeNull();
  });

  it('com meta definida, a folha de impressão mostra a meta da categoria com progresso', async () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_DOIS_MESES); // Transporte (Uber) do mês de resumo (2026-02) = -45.00
    app.atualizarMeta('Transporte', '50');
    app.abrirResumoImpressao();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(app['temMetasMesResumo']()).toBe(true);
    const secaoMetas = fixture.nativeElement.querySelector('[data-testid="folha-resumo-metas"]');
    expect(secaoMetas).toBeTruthy();

    const estado = fixture.nativeElement.querySelector(
      '[data-testid="folha-resumo-meta-estado-Transporte"]',
    ) as HTMLElement;
    expect(estado.classList.contains('perto')).toBe(true);
    expect(estado.textContent).toContain('Perto da meta');

    // categoria sem meta definida (Salário) não ganha uma linha dentro da seção de metas
    expect(
      fixture.nativeElement.querySelector('[data-testid="folha-resumo-meta-linha-Salário"]'),
    ).toBeNull();
  });

  it('o botão "Imprimir" é um elemento focável/ativável por teclado (não uma div com onClick)', async () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_DOIS_MESES);
    app.abrirResumoImpressao();
    fixture.detectChanges();
    await fixture.whenStable();

    const host = fixture.nativeElement.querySelector('[data-testid="botao-imprimir-resumo"]') as HTMLElement;
    const botaoReal = host.querySelector(SELETOR_BOTAO_MWC) as HTMLElement;
    expect(botaoReal).toBeTruthy();
    expect(botaoReal.tagName.toLowerCase()).not.toBe('div');
  });
});

describe('App — comparação do resumo mensal com o mês anterior', () => {
  type ItemComparativo = {
    categoria: string;
    valor: number;
    valorAnterior: number;
    diferencaValor: number;
    diferencaPercentual: number | null;
    nova: boolean;
    sinal: 'subiu' | 'caiu' | 'estavel';
  };

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({ imports: [App] }).compileComponents();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('mês sem transação no mês anterior: comparativo é null e a tela mostra a explicação, não números', async () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(`data,descricao,valor
2026-01-02,Uber Trip Centro,-18.40
2026-01-03,Mercado Bom Preco,-152.30`);
    app.abrirResumoImpressao();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(app['mesResumoEfetivo']()).toBe('2026-01');
    expect(app['mesAnteriorResumo']()).toBe('2025-12');
    expect(app['comparativoCategoriasMesResumo']()).toBeNull();

    const explicacao = fixture.nativeElement.querySelector('[data-testid="comparativo-sem-anterior"]');
    expect(explicacao).toBeTruthy();
    expect(explicacao.textContent).toContain('12/2025');
    expect(fixture.nativeElement.querySelector('[data-testid="tabela-comparativo-categorias"]')).toBeNull();
  });

  it('categoria nova (sem transação no mês anterior) aparece como "nova", sem % infinito', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(`data,descricao,valor
2026-01-10,Pagamento Folha Salario,1000.00
2026-02-06,Aluguel Apartamento,-200.00
2026-02-25,Pagamento Folha Salario,1000.00`);
    app.abrirResumoImpressao();

    const comparativo = app['comparativoCategoriasMesResumo']() as ItemComparativo[];
    const moradia = comparativo.find((item) => item.categoria === 'Moradia')!;
    expect(moradia.nova).toBe(true);
    expect(moradia.valorAnterior).toBe(0);
    expect(moradia.diferencaPercentual).toBeNull();
    expect(Number.isFinite(moradia.diferencaValor)).toBe(true);
    expect(moradia.sinal).toBe('subiu');
  });

  it('categoria que sumiu no mês atual não aparece no comparativo (nem gera entrada fantasma)', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(`data,descricao,valor
2026-01-03,Mercado Bom Preco,-100.00
2026-01-10,Pagamento Folha Salario,1000.00
2026-02-25,Pagamento Folha Salario,1000.00`);
    app.abrirResumoImpressao();

    const comparativo = app['comparativoCategoriasMesResumo']() as ItemComparativo[];
    expect(comparativo.some((item) => item.categoria === 'Alimentação')).toBe(false);
    expect(comparativo.length).toBe(app['categoriasMesResumo']().length);
  });

  it('valores iguais ao mês anterior: diferença zero e sinal "estável" (nem subiu, nem caiu)', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(`data,descricao,valor
2026-01-10,Pagamento Folha Salario,1000.00
2026-02-25,Pagamento Folha Salario,1000.00`);
    app.abrirResumoImpressao();

    const comparativo = app['comparativoCategoriasMesResumo']() as ItemComparativo[];
    const salario = comparativo.find((item) => item.categoria === 'Salário')!;
    expect(salario.diferencaValor).toBe(0);
    expect(salario.diferencaPercentual).toBe(0);
    expect(salario.nova).toBe(false);
    expect(salario.sinal).toBe('estavel');
    expect(TEXTOS_IMPRESSAO.pt.sinais[salario.sinal]).toBe('estável');
  });

  it('mês anterior zerado na categoria (soma líquida zero) é tratado como "nova", sem percentual infinito', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(`data,descricao,valor
2026-01-05,Cinema Ingresso Estorno,100.00
2026-01-06,Cinema Ingresso,-100.00
2026-02-10,Netflix Mensal,-40.00`);
    app.abrirResumoImpressao();

    const comparativo = app['comparativoCategoriasMesResumo']() as ItemComparativo[];
    const lazer = comparativo.find((item) => item.categoria === 'Lazer')!;
    expect(lazer.valorAnterior).toBe(0);
    expect(lazer.nova).toBe(true);
    expect(lazer.diferencaPercentual).toBeNull();
    expect(lazer.diferencaValor).toBeCloseTo(40, 2);
  });

  it('categoria que subiu de valor (magnitude maior que no mês anterior) vira sinal "subiu"', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(`data,descricao,valor
2026-01-02,Uber Trip Centro,-50.00
2026-02-05,Uber Aeroporto,-80.00`);
    app.abrirResumoImpressao();

    const comparativo = app['comparativoCategoriasMesResumo']() as ItemComparativo[];
    const transporte = comparativo.find((item) => item.categoria === 'Transporte')!;
    expect(transporte.sinal).toBe('subiu');
    expect(transporte.diferencaValor).toBeCloseTo(30, 2);
    expect(transporte.diferencaPercentual).toBeCloseTo(60, 2);
    expect(TEXTOS_IMPRESSAO.pt.sinais[transporte.sinal]).toBe('subiu');
  });

  it('categoria que caiu de valor (magnitude menor que no mês anterior) vira sinal "caiu"', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(`data,descricao,valor
2026-01-02,Uber Trip Centro,-80.00
2026-02-05,Uber Aeroporto,-50.00`);
    app.abrirResumoImpressao();

    const comparativo = app['comparativoCategoriasMesResumo']() as ItemComparativo[];
    const transporte = comparativo.find((item) => item.categoria === 'Transporte')!;
    expect(transporte.sinal).toBe('caiu');
    expect(transporte.diferencaValor).toBeCloseTo(-30, 2);
    expect(TEXTOS_IMPRESSAO.pt.sinais[transporte.sinal]).toBe('caiu');
  });

  it('maioresAltasComparativo e maioresQuedasComparativo trazem no máximo 3 cada, nas pontas certas', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(`data,descricao,valor
2026-01-02,Uber Trip Centro,-100.00
2026-01-03,Mercado Bom Preco,-100.00
2026-01-04,Aluguel Apartamento,-100.00
2026-01-05,Farmacia Popular,-100.00
2026-02-02,Uber Aeroporto,-500.00
2026-02-03,Mercado Bom Preco,-50.00
2026-02-04,Aluguel Apartamento,-300.00
2026-02-05,Farmacia Popular,-10.00`);
    app.abrirResumoImpressao();

    const altas = app['maioresAltasComparativo']() as ItemComparativo[];
    const quedas = app['maioresQuedasComparativo']() as ItemComparativo[];
    expect(altas.length).toBeLessThanOrEqual(3);
    expect(quedas.length).toBeLessThanOrEqual(3);
    expect(altas[0].categoria).toBe('Transporte');
    expect(altas.every((item) => item.sinal === 'subiu')).toBe(true);
    expect(quedas.every((item) => item.sinal === 'caiu')).toBe(true);
    expect(quedas[0].categoria).toBe('Saúde');
  });

  it('a tela mostra a tabela comparativa com texto do sinal (não só cor/seta) quando há mês anterior', async () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(`data,descricao,valor
2026-01-02,Uber Trip Centro,-50.00
2026-02-05,Uber Aeroporto,-80.00`);
    app.abrirResumoImpressao();
    fixture.detectChanges();
    await fixture.whenStable();

    const tabela = fixture.nativeElement.querySelector('[data-testid="tabela-comparativo-categorias"]');
    expect(tabela).toBeTruthy();
    expect(tabela.textContent).toContain('subiu');
    expect(fixture.nativeElement.querySelector('[data-testid="comparativo-sem-anterior"]')).toBeNull();
  });
});

describe('App — evolução dos últimos meses por categoria (seção "Últimos meses")', () => {
  type ItemEvolucao = { mes: string; rotuloMes: string; valor: number | null; altura: number };

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({ imports: [App] }).compileComponents();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('1 mês só: a janela tem 1 item sem lacuna, e média e mês mais alto batem com o total desse mês', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(`data,descricao,valor
2026-03-02,Uber Trip Centro,-50.00
2026-03-10,Pagamento Folha Salario,1000.00`);

    const itens = app['itensEvolucaoMeses']() as ItemEvolucao[];
    expect(itens.length).toBe(1);
    expect(itens[0].mes).toBe('2026-03');
    expect(itens[0].valor).toBeCloseTo(950, 2);
    expect(app['mediaEvolucaoMeses']()).toBeCloseTo(950, 2);
    expect(app['mesMaisAltoEvolucaoMeses']()?.mes).toBe('2026-03');
  });

  it('mais de 6 meses importados: a janela mostra só os últimos 6 (o mais antigo some)', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    const linhas = ['data,descricao,valor'];
    for (let mes = 1; mes <= 8; mes++) {
      linhas.push(`2026-${String(mes).padStart(2, '0')}-05,Mercado Bom Preco,-${mes}0.00`);
    }
    app.importarCsv(linhas.join('\n'));

    const itens = app['itensEvolucaoMeses']() as ItemEvolucao[];
    expect(itens.length).toBe(6);
    expect(itens[0].mes).toBe('2026-03');
    expect(itens[itens.length - 1].mes).toBe('2026-08');
    expect(itens.some((item) => item.mes === '2026-01' || item.mes === '2026-02')).toBe(false);
  });

  it('mês sem nenhuma transação importada no meio da janela aparece como lacuna, não zero', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(`data,descricao,valor
2026-01-05,Mercado Bom Preco,-100.00
2026-03-05,Mercado Bom Preco,-200.00`);

    const itens = app['itensEvolucaoMeses']() as ItemEvolucao[];
    const fevereiro = itens.find((item) => item.mes === '2026-02')!;
    expect(fevereiro.valor).toBeNull();
    expect(fevereiro.altura).toBe(0);
    const janeiro = itens.find((item) => item.mes === '2026-01')!;
    expect(janeiro.valor).toBeCloseTo(-100, 2);
  });

  it('categoria escolhida: mês com outras transações mas nenhuma dessa categoria é zero real, não lacuna', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(`data,descricao,valor
2026-01-05,Uber Trip Centro,-50.00
2026-02-05,Mercado Bom Preco,-100.00`);
    app.atualizarCategoriaEvolucaoMeses('Transporte');

    const itens = app['itensEvolucaoMeses']() as ItemEvolucao[];
    const fevereiro = itens.find((item) => item.mes === '2026-02')!;
    expect(fevereiro.valor).toBe(0);
    const janeiro = itens.find((item) => item.mes === '2026-01')!;
    expect(janeiro.valor).toBeCloseTo(-50, 2);
  });

  it('categoria que só apareceu num mês passado "some" (zero real) nos meses seguintes da janela', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(`data,descricao,valor
2026-01-05,Cinema Ingresso,-80.00
2026-02-05,Mercado Bom Preco,-100.00
2026-03-05,Mercado Bom Preco,-120.00`);
    app.atualizarCategoriaEvolucaoMeses('Lazer');

    const itens = app['itensEvolucaoMeses']() as ItemEvolucao[];
    expect(itens.find((item) => item.mes === '2026-01')!.valor).toBeCloseTo(-80, 2);
    expect(itens.find((item) => item.mes === '2026-02')!.valor).toBe(0);
    expect(itens.find((item) => item.mes === '2026-03')!.valor).toBe(0);
  });

  it('valores negativos: o mês com só despesas vira barra negativa, com altura pela magnitude', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(`data,descricao,valor
2026-01-05,Mercado Bom Preco,-50.00
2026-02-05,Mercado Bom Preco,-200.00`);

    const itens = app['itensEvolucaoMeses']() as ItemEvolucao[];
    const janeiro = itens.find((item) => item.mes === '2026-01')!;
    const fevereiro = itens.find((item) => item.mes === '2026-02')!;
    expect(janeiro.valor).toBeLessThan(0);
    expect(fevereiro.altura).toBe(100);
    expect(janeiro.altura).toBeCloseTo(25, 2);
  });

  it('sem categoria escolhida (padrão), a série é o total geral de todas as categorias por mês', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(`data,descricao,valor
2026-01-05,Uber Trip Centro,-50.00
2026-01-06,Mercado Bom Preco,-30.00`);

    expect(app['categoriaEvolucaoSelecionada']()).toBeNull();
    const itens = app['itensEvolucaoMeses']() as ItemEvolucao[];
    expect(itens.find((item) => item.mes === '2026-01')!.valor).toBeCloseTo(-80, 2);
  });

  it('atualizarCategoriaEvolucaoMeses("total") volta pra série do total geral depois de escolher uma categoria', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    app.atualizarCategoriaEvolucaoMeses('Transporte');
    expect(app['categoriaEvolucaoSelecionada']()).toBe('Transporte');

    app.atualizarCategoriaEvolucaoMeses('total');
    expect(app['categoriaEvolucaoSelecionada']()).toBeNull();
  });

  it('mediaEvolucaoMeses ignora os meses em lacuna (não entram como zero na média)', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(`data,descricao,valor
2026-01-05,Mercado Bom Preco,-100.00
2026-03-05,Mercado Bom Preco,-300.00`);

    // Só jan (-100) e mar (-300) têm dado; fev é lacuna. Média real = -200, não -400/3.
    expect(app['mediaEvolucaoMeses']()).toBeCloseTo(-200, 2);
  });

  it('mesMaisAltoEvolucaoMeses escolhe o maior VALOR (não a maior magnitude) entre meses com dado', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(`data,descricao,valor
2026-01-05,Mercado Bom Preco,-200.00
2026-02-05,Mercado Bom Preco,-50.00`);

    // -50 > -200: fevereiro é o "mais alto", mesmo com magnitude menor que janeiro.
    expect(app['mesMaisAltoEvolucaoMeses']()?.mes).toBe('2026-02');
    expect(app['mesMaisAltoEvolucaoMeses']()?.valor).toBeCloseTo(-50, 2);
  });

  it('a tela mostra a seção "Últimos meses" com a coluna de lacuna rotulada e a tabela equivalente', async () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(`data,descricao,valor
2026-01-05,Mercado Bom Preco,-100.00
2026-03-05,Mercado Bom Preco,-200.00`);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const secao = fixture.nativeElement.querySelector('[data-testid="evolucao-meses"]');
    expect(secao).toBeTruthy();
    const lacuna = fixture.nativeElement.querySelector('[data-testid="evolucao-lacuna-2026-02"]');
    expect(lacuna).toBeTruthy();
    const coluna = fixture.nativeElement.querySelector('[data-testid="evolucao-coluna-2026-02"]');
    expect(coluna.textContent).toContain('sem dados');
    const tabela = fixture.nativeElement.querySelector('[data-testid="evolucao-tabela"]');
    expect(tabela).toBeTruthy();
    expect(tabela.textContent).toContain('sem dados');
  });

  it('trocar a categoria no evento do componente filho atualiza a série exibida na tela', async () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(`data,descricao,valor
2026-01-05,Uber Trip Centro,-50.00`);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    app.atualizarCategoriaEvolucaoMeses('Transporte');
    fixture.detectChanges();

    const barra = fixture.nativeElement.querySelector('[data-testid="evolucao-barra-2026-01"]');
    expect(barra).toBeTruthy();
    expect(app['itensEvolucaoMeses']().find((item: ItemEvolucao) => item.mes === '2026-01')?.valor).toBeCloseTo(-50, 2);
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
      arrayBuffer: () => Promise.reject(new Error('leitura falhou')),
    } as unknown as File;
    const evento = { target: { files: [arquivoQuebrado], value: '' } } as unknown as Event;

    await app.onArquivoSelecionado(evento);

    expect(app['carregando']()).toBe(false);
    expect(app['erro']()).toContain('arquivo de texto (.csv)');
  });

  it('arquivo CSV em Latin-1 (com acentuação) é decodificado corretamente na importação real', async () => {
    await TestBed.configureTestingModule({ imports: [App] }).compileComponents();
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;

    const textoLatin1 =
      'data;descrição;valor\n2026-02-15;Supermercado Exemplo Ltda - Seção Padaria;-45,30\n';
    const bufferLatin1 = Uint8Array.from(textoLatin1, (caractere) => caractere.charCodeAt(0)).buffer;
    const arquivoLatin1 = { arrayBuffer: () => Promise.resolve(bufferLatin1) } as unknown as File;
    const evento = { target: { files: [arquivoLatin1], value: '' } } as unknown as Event;

    await app.onArquivoSelecionado(evento);

    expect(app['erro']()).toBeNull();
    expect(app['previaImportacao']()?.amostra[0].descricao).toBe('Supermercado Exemplo Ltda - Seção Padaria');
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

describe('App — dividir uma transação em 2 a 5 categorias', () => {
  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [App],
    }).compileComponents();
  });

  afterEach(() => {
    localStorage.clear();
  });

  // "Mercado Bom Preco" (-152.30, CSV_EXEMPLO) dividida em Alimentação + Saúde -- uma
  // compra de mercado com comida e farmácia.
  function partesMercado(): ParteTransacao[] {
    return [
      { id: 'parte-alimentacao', categoria: 'Alimentação', valor: -100 },
      { id: 'parte-saude', categoria: 'Saúde', valor: -52.3 },
    ];
  }

  function transacaoMercado(app: App) {
    return app['transacoes']().find((transacao: { descricao: string }) => transacao.descricao === 'Mercado Bom Preco')!;
  }

  it('abrirDivisao marca a transação em edição; fecharDivisao limpa', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    const alvo = transacaoMercado(app);

    app.abrirDivisao(alvo.id);
    expect(app['transacaoEmDivisao']()?.id).toBe(alvo.id);

    app.fecharDivisao();
    expect(app['transacaoEmDivisao']()).toBeNull();
  });

  it('confirmarDivisao aplica as partes quando a soma fecha (em centavos) com o total', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    const alvo = transacaoMercado(app);

    app.abrirDivisao(alvo.id);
    app.confirmarDivisao(alvo.id, partesMercado());

    const atualizada = app['transacoes']().find((t: { id: string }) => t.id === alvo.id);
    expect(atualizada?.partes).toEqual(partesMercado());
    expect(app['erro']()).toBeNull();
    expect(app['transacaoEmDivisao']()).toBeNull(); // painel fecha sozinho ao confirmar
  });

  it('confirmarDivisao recusa partes cuja soma não fecha com o total e não altera a transação', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    const alvo = transacaoMercado(app);

    app.confirmarDivisao(alvo.id, [
      { id: 'x1', categoria: 'Alimentação', valor: -100 },
      { id: 'x2', categoria: 'Saúde', valor: -50 },
    ]);

    const inalterada = app['transacoes']().find((t: { id: string }) => t.id === alvo.id);
    expect(inalterada?.partes).toBeUndefined();
    expect(app['erro']()).toContain('soma');
  });

  it('confirmarDivisao recusa menos de 2 partes', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    const alvo = transacaoMercado(app);

    app.confirmarDivisao(alvo.id, [{ id: 'x1', categoria: 'Alimentação', valor: -152.3 }]);

    expect(app['transacoes']().find((t: { id: string }) => t.id === alvo.id)?.partes).toBeUndefined();
    expect(app['erro']()).toContain('entre 2 e 5');
  });

  it('transação dividida conta cada parte na categoria certa no total por categoria', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    const alvo = transacaoMercado(app);
    app.confirmarDivisao(alvo.id, partesMercado());

    const totais = new Map(app['resumoCategoriasRecorte']().map((item) => [item.categoria, item.valor] as const));
    expect(totais.get('Alimentação')).toBeCloseTo(-100, 5);
    expect(totais.get('Saúde')).toBeCloseTo(-52.3, 5);
    // a categoria "congelada" da transação original não soma mais sozinha o valor inteiro
    expect(totais.get('Alimentação')).not.toBeCloseTo(-152.3, 5);
  });

  it('transação dividida conta cada parte separadamente no resumo abaixo da tabela (recorte filtrado)', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    const alvo = transacaoMercado(app);
    app.confirmarDivisao(alvo.id, partesMercado());

    const resumo = new Map(app['resumoCategoriasRecorte']().map((item: { categoria: string; valor: number }) => [item.categoria, item.valor]));
    expect(resumo.get('Alimentação')).toBeCloseTo(-100, 5);
    expect(resumo.get('Saúde')).toBeCloseTo(-52.3, 5);
  });

  it('transação dividida conta cada parte na meta da categoria certa', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    const alvo = transacaoMercado(app);
    app.confirmarDivisao(alvo.id, partesMercado());
    app.atualizarMeta('Saúde', '100');

    const itemSaude = app['metasCategorias']().find((item: { categoria: string }) => item.categoria === 'Saúde');
    expect(itemSaude?.meta).toBe(100);
    expect(itemSaude?.percentualMeta).toBeCloseTo(52.3, 1);
  });

  it('transação dividida conta a parte no mês certo da evolução dos últimos meses', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    const alvo = transacaoMercado(app);
    app.confirmarDivisao(alvo.id, partesMercado());
    app.atualizarCategoriaEvolucaoMeses('Saúde');

    const item = app['itensEvolucaoMeses']().find((i: { mes: string }) => i.mes === '2026-01');
    expect(item?.valor).toBeCloseTo(-52.3, 5);
  });

  it('exportarCsv exporta uma linha por parte da transação dividida, com a categoria e o valor de cada uma', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    const alvo = transacaoMercado(app);
    app.confirmarDivisao(alvo.id, partesMercado());

    const gerarCsvSpy = vi.spyOn(app['exportService'], 'gerarCsv');
    app.exportarCsv();

    const linhasExportadas = gerarCsvSpy.mock.calls[0][0] as Array<{ id: string; categoria: string; valor: number }>;
    expect(linhasExportadas.some((t) => t.categoria === 'Alimentação' && t.valor === -100)).toBe(true);
    expect(linhasExportadas.some((t) => t.categoria === 'Saúde' && t.valor === -52.3)).toBe(true);
    expect(linhasExportadas.find((t) => t.id === alvo.id)).toBeUndefined();
  });

  it('reverterDivisao volta a transação a uma única categoria', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    const alvo = transacaoMercado(app);
    app.confirmarDivisao(alvo.id, partesMercado());

    app.reverterDivisao(alvo.id);

    const revertida = app['transacoes']().find((t: { id: string }) => t.id === alvo.id);
    expect(revertida?.partes).toBeUndefined();
    expect(revertida?.categoria).toBe(alvo.categoria);
  });

  it('Ctrl+Z desfaz uma divisão recém-confirmada', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    const alvo = transacaoMercado(app);
    app.confirmarDivisao(alvo.id, partesMercado());

    app.desfazerUltimaAcao();

    const revertida = app['transacoes']().find((t: { id: string }) => t.id === alvo.id);
    expect(revertida?.partes).toBeUndefined();
  });

  it('Ctrl+Z depois do botão "Desfazer divisão" reaplica as mesmas partes (desfazer do desfazer)', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    const alvo = transacaoMercado(app);
    app.confirmarDivisao(alvo.id, partesMercado());
    app.reverterDivisao(alvo.id);

    app.desfazerUltimaAcao();

    const reaplicada = app['transacoes']().find((t: { id: string }) => t.id === alvo.id);
    expect(reaplicada?.partes).toEqual(partesMercado());
  });

  it('dividir uma transação não cria regra aprendida a partir da categoria das partes', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    const alvo = transacaoMercado(app);
    const regrasAntes = app['rulesService'].regras().length;

    app.confirmarDivisao(alvo.id, partesMercado());

    expect(app['rulesService'].regras().length).toBe(regrasAntes);
  });

  it('confirmarDivisao com id inexistente não faz nada', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    const totalAntes = app['transacoes']().length;

    app.confirmarDivisao('id-que-nao-existe', partesMercado());

    expect(app['transacoes']().length).toBe(totalAntes);
  });

  it('reverterDivisao não faz nada numa transação que não está dividida', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    const alvo = transacaoMercado(app);

    app.reverterDivisao(alvo.id);

    expect(app['transacoes']().find((t: { id: string }) => t.id === alvo.id)).toEqual(alvo);
  });

  it('a persistência salva a divisão: recarregar a página (nova instância) mantém as partes', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    const alvo = transacaoMercado(app);
    app.confirmarDivisao(alvo.id, partesMercado());

    const novoFixture = TestBed.createComponent(App);
    const novoApp = novoFixture.componentInstance;

    const recarregada = novoApp['transacoes']().find((t: { id: string }) => t.id === alvo.id);
    expect(recarregada?.partes).toEqual(partesMercado());
  });
});

describe('App — etiquetas e nota por transação', () => {
  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [App],
    }).compileComponents();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('adiciona uma etiqueta a uma transação', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    const [primeira] = app['transacoes']();

    app.adicionarEtiqueta(primeira.id, 'viagem');

    const atualizada = app['transacoes']().find((t) => t.id === primeira.id);
    expect(atualizada?.etiquetas).toEqual(['viagem']);
  });

  it('ignora etiqueta em branco e etiqueta repetida (sem diferenciar maiúscula/minúscula)', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    const [primeira] = app['transacoes']();

    app.adicionarEtiqueta(primeira.id, '  ');
    app.adicionarEtiqueta(primeira.id, 'viagem');
    app.adicionarEtiqueta(primeira.id, 'VIAGEM');

    const atualizada = app['transacoes']().find((t) => t.id === primeira.id);
    expect(atualizada?.etiquetas).toEqual(['viagem']);
  });

  it('remove uma etiqueta só da transação escolhida', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    const [primeira, segunda] = app['transacoes']();
    app.adicionarEtiqueta(primeira.id, 'viagem');
    app.adicionarEtiqueta(segunda.id, 'viagem');

    app.removerEtiquetaDaTransacao(primeira.id, 'viagem');

    expect(app['transacoes']().find((t) => t.id === primeira.id)?.etiquetas).toEqual([]);
    expect(app['transacoes']().find((t) => t.id === segunda.id)?.etiquetas).toEqual(['viagem']);
  });

  it('desfazer (Ctrl+Z) reverte adicionar etiqueta', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    const [primeira] = app['transacoes']();
    app.adicionarEtiqueta(primeira.id, 'viagem');

    app.desfazerUltimaAcao();

    expect(app['transacoes']().find((t) => t.id === primeira.id)?.etiquetas).toBeUndefined();
  });

  it('renomeia uma etiqueta em TODAS as transações que a usam de uma vez', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    const [primeira, segunda, terceira] = app['transacoes']();
    app.adicionarEtiqueta(primeira.id, 'viagem');
    app.adicionarEtiqueta(segunda.id, 'viagem');

    app.renomearEtiquetaGlobal({ antiga: 'viagem', nova: 'trabalho' });

    expect(app['transacoes']().find((t) => t.id === primeira.id)?.etiquetas).toEqual(['trabalho']);
    expect(app['transacoes']().find((t) => t.id === segunda.id)?.etiquetas).toEqual(['trabalho']);
    expect(app['transacoes']().find((t) => t.id === terceira.id)?.etiquetas ?? []).toEqual([]);
  });

  it('renomear etiqueta para um nome já usado na mesma transação funde (não duplica)', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    const [primeira] = app['transacoes']();
    app.adicionarEtiqueta(primeira.id, 'viagem');
    app.adicionarEtiqueta(primeira.id, 'trabalho');

    app.renomearEtiquetaGlobal({ antiga: 'viagem', nova: 'trabalho' });

    expect(app['transacoes']().find((t) => t.id === primeira.id)?.etiquetas).toEqual(['trabalho']);
  });

  it('remove uma etiqueta de TODAS as transações que a usam de uma vez', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    const [primeira, segunda] = app['transacoes']();
    app.adicionarEtiqueta(primeira.id, 'viagem');
    app.adicionarEtiqueta(segunda.id, 'viagem');

    app.removerEtiquetaGlobal('viagem');

    expect(app['transacoes']().find((t) => t.id === primeira.id)?.etiquetas).toEqual([]);
    expect(app['transacoes']().find((t) => t.id === segunda.id)?.etiquetas).toEqual([]);
  });

  it('filtro por etiqueta mostra só as transações com a etiqueta marcada', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    const [primeira] = app['transacoes']();
    app.adicionarEtiqueta(primeira.id, 'viagem');

    app.atualizarFiltroEtiqueta({ etiqueta: 'viagem', selecionada: true });

    const filtradas = app['transacoesFiltradas']();
    expect(filtradas.length).toBe(1);
    expect(filtradas[0].id).toBe(primeira.id);
  });

  it('filtro por etiqueta com várias marcadas mostra a união delas', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    const [primeira, segunda] = app['transacoes']();
    app.adicionarEtiqueta(primeira.id, 'viagem');
    app.adicionarEtiqueta(segunda.id, 'mercado');

    app.atualizarFiltroEtiqueta({ etiqueta: 'viagem', selecionada: true });
    app.atualizarFiltroEtiqueta({ etiqueta: 'mercado', selecionada: true });

    expect(app['transacoesFiltradas']().length).toBe(2);
  });

  it('"Limpar filtros" também limpa o filtro de etiqueta', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    const [primeira] = app['transacoes']();
    app.adicionarEtiqueta(primeira.id, 'viagem');
    app.atualizarFiltroEtiqueta({ etiqueta: 'viagem', selecionada: true });

    app.limparFiltros();

    expect(app['filtroEtiquetas']().size).toBe(0);
    expect(app['transacoesFiltradas']().length).toBe(3);
  });

  it('calcula o total e a quantidade por etiqueta (uma transação com 2 etiquetas entra nas duas somas)', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    const [primeira, segunda] = app['transacoes']();
    app.adicionarEtiqueta(primeira.id, 'viagem');
    app.adicionarEtiqueta(primeira.id, 'reembolsável');
    app.adicionarEtiqueta(segunda.id, 'reembolsável');

    const totais = app['totalPorEtiqueta']();
    const viagem = totais.find((t: { etiqueta: string }) => t.etiqueta === 'viagem');
    const reembolsavel = totais.find((t: { etiqueta: string }) => t.etiqueta === 'reembolsável');

    expect(viagem).toEqual({ etiqueta: 'viagem', valor: primeira.valor, quantidade: 1 });
    expect(reembolsavel).toEqual({
      etiqueta: 'reembolsável',
      valor: primeira.valor + segunda.valor,
      quantidade: 2,
    });
  });

  it('"etiquetasConhecidas" lista as etiquetas usadas, sem repetir', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    const [primeira, segunda] = app['transacoes']();
    app.adicionarEtiqueta(primeira.id, 'viagem');
    app.adicionarEtiqueta(segunda.id, 'viagem');

    expect(app['etiquetasConhecidas']()).toEqual(['viagem']);
  });

  it('atualiza a nota de uma transação', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    const [primeira] = app['transacoes']();

    app.atualizarNota(primeira.id, 'cliente X');

    expect(app['transacoes']().find((t) => t.id === primeira.id)?.nota).toBe('cliente X');
  });

  it('nota em branco remove o campo (volta a undefined)', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    const [primeira] = app['transacoes']();
    app.atualizarNota(primeira.id, 'cliente X');

    app.atualizarNota(primeira.id, '   ');

    expect(app['transacoes']().find((t) => t.id === primeira.id)?.nota).toBeUndefined();
  });

  it('desfazer (Ctrl+Z) reverte editar nota', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    const [primeira] = app['transacoes']();
    app.atualizarNota(primeira.id, 'cliente X');

    app.desfazerUltimaAcao();

    expect(app['transacoes']().find((t) => t.id === primeira.id)?.nota).toBeUndefined();
  });

  it('etiquetas e nota sobrevivem a persistência local (reload da página)', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    const [primeira] = app['transacoes']();
    app.adicionarEtiqueta(primeira.id, 'viagem');
    app.atualizarNota(primeira.id, 'cliente X');

    const fixtureNova = TestBed.createComponent(App);
    const appNova = fixtureNova.componentInstance;
    const recarregada = appNova['transacoes']().find((t: { id: string }) => t.id === primeira.id);

    expect(recarregada?.etiquetas).toEqual(['viagem']);
    expect(recarregada?.nota).toBe('cliente X');
  });

  it('exportarCsv (via ExportService) inclui etiquetas e nota das transações filtradas', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    const exportService = TestBed.inject(ExportService);
    app.importarCsv(CSV_EXEMPLO);
    const [primeira] = app['transacoes']();
    app.adicionarEtiqueta(primeira.id, 'viagem');
    app.atualizarNota(primeira.id, 'cliente X');

    const csv = exportService.gerarCsv(app['transacoesFiltradas']());

    expect(csv).toContain('viagem');
    expect(csv).toContain('cliente X');
  });
});

describe('App — desfazer preserva o que mudou depois da ação', () => {
  const CSV_MAIS_DUAS = `data,descricao,valor
2026-02-04,Farmacia Exemplo,-31.00
2026-02-05,Cinema Exemplo,-42.00`;

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [App],
    }).compileComponents();
  });

  afterEach(() => {
    localStorage.clear();
  });

  function appComExtrato(): App {
    const app = TestBed.createComponent(App).componentInstance;
    app.importarCsv(CSV_EXEMPLO);
    return app;
  }

  function idDaCategoria(app: App, nome: string): string {
    return app['categorias']().find((c) => c.nome === nome)!.id;
  }

  /** Importa mais 2, desfaz e confere (na tela e no navegador): as 3 do primeiro extrato voltam a
   * ser `antes` e as 2 importadas depois continuam como entraram. */
  function importarMaisDuasEDesfazer(app: App, antes: Transacao[]): void {
    app.importarCsv(CSV_MAIS_DUAS);
    const importadasDepois = app['transacoes']().slice(3);
    expect(importadasDepois.length).toBe(2);

    app.desfazerUltimaAcao();

    expect(app['transacoes']()).toEqual([...antes, ...importadasDepois]);
    expect(TestBed.inject(PersistenceService).carregarTransacoes()).toEqual(
      JSON.parse(JSON.stringify([...antes, ...importadasDepois])),
    );
  }

  it('correção de categoria: importar depois e desfazer mantém as importadas', () => {
    const app = appComExtrato();
    const antes = app['transacoes']();
    app.corrigirCategoria(antes[0].id, 'Lazer');

    importarMaisDuasEDesfazer(app, antes);
    expect(app['regras']()).toEqual([]);
  });

  it.each([
    ['editar o padrão', (app: App, id: string) => app.atualizarPadraoRegra(id, 'texto que nao casa')],
    ['editar a categoria', (app: App, id: string) => app.atualizarCategoriaRegra(id, 'Saúde')],
    ['apagar', (app: App, id: string) => app.confirmarRemoverRegra(id)],
  ])('regra (%s): importar depois e desfazer mantém as importadas', (_nome, agir) => {
    const app = appComExtrato();
    app.corrigirCategoria(app['transacoes']()[0].id, 'Lazer');
    const antes = app['transacoes']();
    const regrasAntes = app['regras']();
    agir(app, regrasAntes[0].id);
    expect(app['transacoes']()[0].categoria).not.toBe('Lazer');

    importarMaisDuasEDesfazer(app, antes);
    expect(app['regras']()).toEqual(regrasAntes);
  });

  it('regra (generalizar pela oferta): importar depois e desfazer mantém as importadas', () => {
    const app = TestBed.createComponent(App).componentInstance;
    app.importarCsv(`data,descricao,valor
2026-01-05,iFood Pedido 1111,-30.00
2026-01-06,iFood Pedido 2222,-40.00
2026-01-07,iFood Pedido 3333,-50.00`);
    app.corrigirCategoria(app['transacoes']()[0].id, 'Lazer');
    const antes = app['transacoes']();
    app['aceitarOfertaRegra']();
    expect(app['transacoes']()[1].categoria).toBe('Lazer');

    importarMaisDuasEDesfazer(app, antes);
  });

  it('renomear categoria: importar depois e desfazer mantém as importadas', () => {
    const app = appComExtrato();
    const antes = app['transacoes']();
    app.renomearCategoria(idDaCategoria(app, 'Transporte'), 'Mobilidade');

    importarMaisDuasEDesfazer(app, antes);
    expect(app['categorias']().map((c) => c.nome)).toContain('Transporte');
    expect(app['categorias']().map((c) => c.nome)).not.toContain('Mobilidade');
  });

  it('renomear categoria: a importada já com o nome novo volta ao nome antigo ao desfazer', () => {
    const app = appComExtrato();
    app.corrigirCategoria(app['transacoes']()[0].id, 'Transporte');
    app.renomearCategoria(idDaCategoria(app, 'Transporte'), 'Mobilidade');
    app.importarCsv('data,descricao,valor\n2026-02-04,Uber Trip Centro,-20.00');
    expect(app['transacoes']()[3].categoria).toBe('Mobilidade');

    app.desfazerUltimaAcao();

    expect(app['transacoes']().map((t) => t.categoria)).toEqual(['Transporte', 'Alimentação', 'Salário', 'Transporte']);
  });

  it('renomear categoria: categoria criada e meta definida depois sobrevivem ao desfazer', () => {
    const app = appComExtrato();
    const metas = TestBed.inject(MetasService);
    metas.definir('Transporte', 100);
    app.renomearCategoria(idDaCategoria(app, 'Transporte'), 'Mobilidade');
    app.criarCategoria('Viagens');
    metas.definir('Lazer', 50);

    app.desfazerUltimaAcao();

    expect(app['categorias']().map((c) => c.nome)).toContain('Viagens');
    expect(metas.metas()).toEqual({ Transporte: 100, Lazer: 50 });
  });

  it('renomear categoria: recriar o nome antigo antes de desfazer não deixa duas iguais', () => {
    const app = appComExtrato();
    app.renomearCategoria(idDaCategoria(app, 'Transporte'), 'Mobilidade');
    app.criarCategoria('Transporte');

    app.desfazerUltimaAcao();

    expect(app['categorias']().filter((c) => c.nome === 'Transporte').length).toBe(1);
    expect(app['categorias']().some((c) => c.nome === 'Mobilidade')).toBe(false);
    expect(app['transacoes']()[0].categoria).toBe('Transporte');
  });

  it('arquivar categoria: importar e criar categoria depois sobrevivem ao desfazer', () => {
    const app = appComExtrato();
    const antes = app['transacoes']();
    app.arquivarCategoria(idDaCategoria(app, 'Lazer'));
    app.criarCategoria('Viagens');

    importarMaisDuasEDesfazer(app, antes);
    expect(app['categorias']().find((c) => c.nome === 'Lazer')?.arquivada).toBe(false);
    expect(app['categorias']().map((c) => c.nome)).toContain('Viagens');
  });

  it('dividir e juntar de volta: importar depois e desfazer mantém as importadas', () => {
    const app = appComExtrato();
    const antes = app['transacoes']();
    app.confirmarDivisao(antes[1].id, [
      { id: 'parte-1', categoria: 'Alimentação', valor: -100 },
      { id: 'parte-2', categoria: 'Saúde', valor: -52.3 },
    ]);
    const dividida = app['transacoes']();
    app.reverterDivisao(antes[1].id);

    importarMaisDuasEDesfazer(app, dividida);
    app.desfazerUltimaAcao();
    expect(app['transacoes']().length).toBe(5);
    expect(app['transacoes']()[1].partes).toBeUndefined();
  });

  it.each([
    ['adicionar', (app: App, id: string) => app.adicionarEtiqueta(id, 'reembolso')],
    ['remover da transação', (app: App, id: string) => app.removerEtiquetaDaTransacao(id, 'viagem')],
    ['renomear em todas', (app: App) => app.renomearEtiquetaGlobal({ antiga: 'viagem', nova: 'trabalho' })],
    ['remover de todas', (app: App) => app.removerEtiquetaGlobal('viagem')],
  ])('etiqueta (%s): importar depois e desfazer mantém as importadas', (_nome, agir) => {
    const app = appComExtrato();
    app.adicionarEtiqueta(app['transacoes']()[0].id, 'viagem');
    app.adicionarEtiqueta(app['transacoes']()[1].id, 'viagem');
    const antes = app['transacoes']();
    agir(app, antes[0].id);
    expect(app['transacoes']()[0].etiquetas).not.toEqual(['viagem']);

    importarMaisDuasEDesfazer(app, antes);
  });

  it('nota: importar depois e desfazer mantém as importadas', () => {
    const app = appComExtrato();
    const antes = app['transacoes']();
    app.atualizarNota(antes[0].id, 'nota de teste');

    importarMaisDuasEDesfazer(app, antes);
  });

  it('desfazer duas ações na mesma transação volta uma de cada vez, com importação no meio', () => {
    const app = appComExtrato();
    const antes = app['transacoes']();
    app.adicionarEtiqueta(antes[0].id, 'viagem');
    app.importarCsv(CSV_MAIS_DUAS);
    app.adicionarEtiqueta(antes[0].id, 'reembolso');

    app.desfazerUltimaAcao();
    expect(app['transacoes']()[0].etiquetas).toEqual(['viagem']);
    app.desfazerUltimaAcao();

    expect(app['transacoes']()[0]).toEqual(antes[0]);
    expect(app['transacoes']().length).toBe(5);
  });

  it('desfazer não traz de volta uma transação que já não existe', () => {
    const app = appComExtrato();
    const [primeira, ...restantes] = app['transacoes']();
    app.adicionarEtiqueta(primeira.id, 'viagem');
    app['transacoes'].set(restantes);

    app.desfazerUltimaAcao();

    expect(app['transacoes']()).toEqual(restantes);
  });

  it('depois de "Apagar tudo", Ctrl+Z não traz dados antigos de volta', () => {
    const app = appComExtrato();
    app.adicionarEtiqueta(app['transacoes']()[0].id, 'viagem');
    app.corrigirCategoria(app['transacoes']()[0].id, 'Lazer');

    app.apagarTudo();
    expect(app['podeDesfazer']()).toBe(false);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true }));

    expect(app['transacoes']()).toEqual([]);
    expect(app['regras']()).toEqual([]);
    expect(TestBed.inject(PersistenceService).carregarTransacoes()).toEqual([]);
  });

  it.each(['substituir', 'juntar'] as const)('depois de restaurar uma cópia (%s), Ctrl+Z não muda nada', (modo) => {
    const app = appComExtrato();
    app.corrigirCategoria(app['transacoes']()[0].id, 'Lazer');
    const daCopia: Transacao[] = [
      { id: 'copia-1', data: '2026-03-01', descricao: 'Livraria Exemplo', valor: -20, categoria: 'Lazer', categoriaCorrigida: false },
    ];
    const plano: PlanoRestauracao = {
      modo,
      pularParecidas: false,
      transacoes: modo === 'juntar' ? [...app['transacoes'](), ...daCopia] : daCopia,
      regras: [{ id: 'regra-copia', padrao: 'Livraria', categoria: 'Lazer' }],
      categorias: app['categorias'](),
      metas: {},
      preferencias: null,
      orcamentoMensal: null,
      recorrentesDispensadas: null,
      importacoes: [],
      resumo: {
        totalTransacoesArquivo: 1,
        transacoesNovas: 1,
        transacoesJaExistiam: 0,
        transacoesParecidas: 0,
        totalRegrasArquivo: 1,
        regrasNovas: 1,
        regrasJaExistiam: 0,
        totalCategoriasArquivo: 0,
        categoriasNovas: 0,
        categoriasJaExistiam: 0,
        totalMetasArquivo: 0,
        metasNovas: 0,
        metasJaExistiam: 0,
        orcamento: null,
        categoriasRenomeadas: [],
      },
    };

    app.restaurarBackup(plano);
    expect(app['podeDesfazer']()).toBe(false);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true }));

    expect(app['transacoes']()).toEqual(plano.transacoes);
    expect(app['regras']()).toEqual(plano.regras);
  });
});
