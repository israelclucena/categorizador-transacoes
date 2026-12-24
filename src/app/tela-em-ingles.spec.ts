import { ComponentFixture, DeferBlockBehavior, TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { App } from './app';
import { usarTextos } from './idioma/idioma';
import { EN } from './idioma/textos.en';
import { PT } from './idioma/textos.pt';
import { formatarMes } from './services/orcamento.service';
import { acharPortugues, lerTela, palavrasSoDoPortugues } from './testes/portugues-na-tela';
import { TODOS_EN, TODOS_PT } from './testes/todos-os-textos';

const hoje = new Date();
const mesAtual = formatarMes(hoje);
const mesPassado = formatarMes(new Date(hoje.getFullYear(), hoje.getMonth() - 1, 1));

const CSV = `data,descricao,valor
2025-01-05,Aluguel Exemplo,-1250.50
2025-01-10,Pagamento Folha,4500.00
2025-02-05,Aluguel Exemplo,-1490.75
2025-02-07,Mercado Exemplo,-2300.10
2025-02-08,iFood Pedido 4521,-37.90
2025-02-09,iFood Pedido 7788,-29.90
2025-02-10,Pagamento Folha,4500.00
${mesPassado}-01,Escola Exemplo,-1000.00
${mesAtual}-01,Escola Exemplo,-1150.00
${mesAtual}-01,Mercado Exemplo,-1234.56`;

/** Tudo que é da pessoa: aparece como ela escreveu, em qualquer idioma. */
const DADOS = [
  'Aluguel Exemplo',
  'Pagamento Folha',
  'Mercado Exemplo',
  'Escola Exemplo',
  'iFood Pedido',
  'férias',
  'reembolsável',
  'conferir depois',
  'Presentes da família',
  // Colunas e células do próprio arquivo, citadas na conferência e nos avisos.
  'descricao',
  'valor',
  'data',
  'débito',
  'crédito',
  'tipo',
  'Débito automático',
  'extrato-de-março',
];

const SO_DO_PORTUGUES = palavrasSoDoPortugues(TODOS_PT, TODOS_EN);
/** Dinheiro ou data no formato brasileiro (fora de aspas: ali é a célula do arquivo, como ela está). */
const FORMATO_BRASILEIRO = /\d,\d{2}(?!\d)|R\$\s|\b\d{2}\/\d{4}\b|\d{2}\/\d{2}\/\d{4}/;

describe('tela em inglês', () => {
  let fixture: ComponentFixture<App>;
  let app: App;
  let tela: HTMLElement;

  beforeEach(async () => {
    localStorage.clear();
    usarTextos('en', EN);
    await TestBed.configureTestingModule({ imports: [App], deferBlockBehavior: DeferBlockBehavior.Playthrough }).compileComponents();
    fixture = TestBed.createComponent(App);
    app = fixture.componentInstance;
    tela = fixture.nativeElement;
    fixture.detectChanges();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    usarTextos('pt', PT);
  });

  async function conferir(...presentes: string[]): Promise<string[]> {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    for (const testid of presentes) {
      expect(tela.querySelector(`[data-testid="${testid}"]`), testid).toBeTruthy();
    }
    const trechos = lerTela(tela);
    expect(acharPortugues(trechos, SO_DO_PORTUGUES, DADOS)).toEqual([]);
    expect(trechos.filter((trecho) => FORMATO_BRASILEIRO.test(trecho.replace(/“[^”]*”/g, '')))).toEqual([]);
    return trechos;
  }

  const clicar = (testid: string) => {
    const alvo = tela.querySelector(`[data-testid="${testid}"]`)!;
    (alvo.querySelector<HTMLElement>('.iu-btn') ?? (alvo as HTMLElement)).click();
    fixture.detectChanges();
  };
  const mudar = (testid: string, valor: string) => {
    const campo = tela.querySelector<HTMLInputElement>(`[data-testid="${testid}"]`)!;
    campo.value = valor;
    campo.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    return campo.value;
  };
  const arquivo = (nome: string, texto: string) =>
    ({ name: nome, text: async () => texto, arrayBuffer: async () => new TextEncoder().encode(texto).buffer }) as unknown as File;
  const escolher = (...arquivos: File[]) => ({ target: { files: arquivos, value: '' } }) as unknown as Event;

  it('tela vazia, com a ajuda aberta', async () => {
    const trechos = await conferir('painel-ajuda', 'estado-vazio', 'painel-importar-lote', 'painel-backup-dados', 'painel-categorias');
    expect(trechos).toContain('See where your money went');
    expect(trechos).toContain('Food');
    expect(trechos.length).toBeGreaterThan(80);
  });

  it('conferência, com repetidas, parecidas e todos os motivos de linha ignorada', async () => {
    app.importarOfx('<OFX><STMTTRN><DTPOSTED>20250105<TRNAMT>-10.00<FITID>a1<NAME>Mercado Exemplo</STMTTRN></OFX>');
    const RUINS = [
      ',Mercado Exemplo,-1.00',
      '05-2025,Mercado Exemplo,-1.00',
      '2025-02-31,Mercado Exemplo,-1.00',
      '2025-02-01,,-1.00',
      '2025-02-01,Saldo anterior,1.00',
      '2025-02-01,Mercado Exemplo,',
      '2025-02-01,Mercado Exemplo,abc',
      '2025-02-01',
      '2025-02-01,Mercado Exemplo,-45,90',
    ];
    const conteudo = ['data,descricao,valor', '2025-01-05,Mercado Exemplo,-10.00', ...RUINS].join('\n');
    app.prepararImportacao(conteudo);
    expect(app['previaImportacao']()!.ignoradas.length).toBe(RUINS.length);
    await conferir('painel-conferencia', 'aviso-linhas-ignoradas', 'aviso-transacoes-repetidas');
    app.prepararImportacaoOfx(
      '<OFX><STMTTRN><DTPOSTED>20250105<TRNAMT>-10.00<FITID>b2<NAME>Mercado Exemplo</STMTTRN><STMTTRN><DTPOSTED>2025',
    );
    await conferir('painel-conferencia', 'aviso-linhas-ignoradas', 'aviso-transacoes-parecidas');
  });

  it('avisos de arquivo que não deu para importar', async () => {
    const RUINS = [
      '',
      'data,descricao\n2025-01-01,Mercado Exemplo',
      'data,descricao,débito\n2025-01-01,Mercado Exemplo,1',
      'data,descricao,crédito\n2025-01-01,Mercado Exemplo,1',
      'data,descricao,valor (US$),valor (R$)\n2025-01-01,Mercado Exemplo,1,5',
      'data,descricao,valor\n2025-01-01,Mercado Exemplo,abc',
      'data,descricao,valor\n01/15/2025,Mercado Exemplo,-1.00',
      'data,descricao,valor\n2025-01-01,Mercado Exemplo,1.234',
      'data,descricao,valor,tipo\n2025-01-01,Mercado Exemplo,10.00,Débito automático',
      'data,descricao,débito,crédito\n2025-01-01,Mercado Exemplo,10.00,5.00',
      'data,descricao,débito,crédito\n2025-01-01,Mercado Exemplo,,',
    ];
    const erros = new Set<string>();
    for (const conteudo of RUINS) {
      app.prepararImportacao(conteudo);
      expect(app['erro'](), conteudo).toBeTruthy();
      erros.add(app['erro']()!);
      await conferir();
    }
    app.importarCsv('nada');
    await conferir();
    for (const conteudo of ['<OFX><STMTTRN><TRNAMT>1</STMTTRN></OFX>', '<OFX><STMTTRN><DTPOSTED>20250101</STMTTRN>', '<OFX><STMTTRN><DTPOSTED>2025']) {
      app.prepararImportacaoOfx(conteudo);
      erros.add(app['erro']()!);
      await conferir();
    }
    expect(erros.size).toBe(RUINS.length + 3);
  });

  it('tela principal com tudo aberto', async () => {
    app.importarCsv(CSV);
    fixture.detectChanges();
    expect(mudar('orcamento-input', '3000.5')).toBe('3,000.50');
    expect(mudar('meta-input-Alimentação', '1,500')).toBe('1,500.00');
    mudar('meta-input-Moradia', 'mil');
    mudar('orcamento-input', '1.2.3,4');
    const [primeira] = app['transacoes']();
    app.adicionarEtiqueta(primeira.id, 'férias');
    app.atualizarNota(primeira.id, 'conferir depois');
    app.criarCategoria('Presentes da família');
    app.arquivarCategoria('Lazer');
    app.corrigirCategoria(app['transacoes']()[4].id, 'Saúde');
    app.abrirDivisao(primeira.id);
    app.pedirConfirmacaoApagarTudo();
    app.pedirConfirmacaoRemoverRegra(app['regras']()[0].id);
    app.atualizarBusca('e');
    await conferir(
      'oferta-regra',
      'orcamento-aviso',
      'meta-aviso-Moradia',
      'painel-recorrentes',
      'painel-total-por-etiqueta',
      'painel-dividir-transacao',
      'evolucao-grafico',
      'confirmacao-apagar-tudo',
      'aviso-exportacao-filtrada',
    );
    clicar('dividir-transacao-confirmar');
    const trechos = await conferir('dividir-transacao-erro');
    for (const esperado of ['Food', 'Health', 'Presentes da família', 'férias', 'Aluguel Exemplo', 'Jan 5, 2025', '-R$1,250.50', 'archived']) {
      expect(trechos, esperado).toContain(esperado);
    }

    app.atualizarBusca('não existe');
    await conferir('estado-vazio-filtro', 'resumo-mes-categoria-vazio');
  });

  it('histórico de importações: contagens, pergunta e aviso de importação aberta', async () => {
    app.importarCsv('data,descricao,valor\n2024-01-05,Escola Exemplo,-7.00\n2024-01-06,Mercado Exemplo,-8.00', true, false, 'extrato-de-março.csv');
    app.importarCsv(CSV, true, false, 'extrato-de-março.csv');
    app.importarCsv(`${CSV}\n2025-03-01,Mercado Exemplo,-3.00`, true, false, '');
    app.adicionarEtiqueta(app['transacoes']()[0].id, 'férias');
    app['importacoesService'].restaurar(app['importacoes']().slice(1));
    fixture.detectChanges();
    clicar(`desfazer-importacao-${app['importacoes']()[0].id}`);
    const trechos = await conferir('painel-historico-importacoes', 'confirmacao-desfazer-importacao', 'historico-sem-registro');
    expect(trechos.join(' ')).toMatch(/1 transaction added · \d+ duplicates skipped/);
    app.prepararImportacao(CSV, 'extrato-de-março.csv');
    await conferir('historico-bloqueado');
    app.cancelarImportacao();
    app.desfazerImportacao(app['historico']().itens[0]);
    await conferir('painel-historico-importacoes');
    expect(app['anuncio']()).toContain('undone: 1 transaction removed from the list. Press Ctrl+Z to bring it back.');
  });

  it('resumo do mês para impressão, com comparação e metas', async () => {
    app.importarCsv(CSV);
    fixture.detectChanges();
    mudar('orcamento-input', '3000');
    mudar('meta-input-Alimentação', '1500');
    app.abrirResumoImpressao();
    app.atualizarMesResumo('2025-02');
    const trechos = await conferir('folha-resumo', 'tabela-comparativo-categorias', 'folha-resumo-metas', 'comparativo-maiores-altas');
    expect(trechos).toContain('Monthly summary');
    expect(trechos).toContain('Feb 2025');
    app.atualizarMesResumo('2025-01');
    await conferir('comparativo-sem-anterior');
  });

  it('vários arquivos de uma vez, do andamento ao resumo', async () => {
    const lote = fixture.debugElement.query((no) => no.name === 'app-importar-lote').componentInstance;
    await lote.onArquivosSelecionados(
      escolher(arquivo('extrato-de-março.csv', `${CSV}\n2025-02-31,Mercado Exemplo,-1.00`), arquivo('b.csv', 'a,b\n1,2'), arquivo('c.csv', CSV)),
    );
    const trechos = await conferir('fila-lote', 'resumo-lote');
    expect(trechos.some((trecho) => trecho.startsWith('Batch ready: 10 new, 10 duplicates skipped, 1 file with errors'))).toBe(true);
  });

  it('cópia de segurança: prévia dos dois modos, arquivo ruim e o que é anunciado', async () => {
    app.importarCsv(CSV);
    const painel = fixture.debugElement.query((no) => no.name === 'app-backup-dados').componentInstance;
    fixture.detectChanges();
    const baixar = vi.spyOn(painel['backupService'], 'baixarJson').mockImplementation(() => undefined);
    painel.baixarCopia();
    const [json, nome] = baixar.mock.lastCall as [string, string];
    expect(nome).toMatch(/^transaction-categorizer-backup-\d{4}-\d{2}-\d{2}\.json$/);

    app.renomearCategoria('Lazer', 'Presentes da família');
    app['orcamentoService'].definir(10);
    for (const modo of ['juntar', 'substituir'] as const) {
      await painel.onArquivoSelecionado(escolher(arquivo('copia.json', json.replace('"orcamentoMensal": null', '"orcamentoMensal": 500'))));
      painel.escolherModo(modo);
      await conferir('backup-resumo');
      painel.confirmarRestauracao();
      expect(app['anuncio']()).toMatch(/^Backup restored/);
      await conferir();
    }
    for (const ruim of ['{', '[]', '{"versao": 99}', '{"versao": 0}', '{"versao": 1}']) {
      await painel.onArquivoSelecionado(escolher(arquivo('ruim.json', ruim)));
      fixture.detectChanges();
      const trechos = lerTela(tela.querySelector('[data-testid="backup-erro"]')!);
      expect(acharPortugues(trechos, SO_DO_PORTUGUES, ['transacoes']), ruim).toEqual([]);
      painel.cancelarRestauracao();
      fixture.detectChanges();
    }
  });

  it('regras em arquivo: prévia e recusas', async () => {
    app.importarCsv(CSV);
    app.corrigirCategoria(app['transacoes']()[0].id, 'Lazer');
    const regra = { id: '1', padrao: 'Mercado Exemplo', categoria: 'Lazer' };
    await app.onArquivoRegrasSelecionado(escolher(arquivo('r.json', JSON.stringify({ versao: 2, regras: [regra], metas: {} }))));
    await conferir('painel-confirmar-carregar-regras');
    app.confirmarCarregarRegras();
    await conferir();
    for (const ruim of ['{', '[]', '{"versao": 9}', '{"versao": 2}', '{"versao": 2, "regras": [1]}', '{"versao": 2, "regras": [], "metas": 1}']) {
      await app.onArquivoRegrasSelecionado(escolher(arquivo('r.json', ruim)));
      await conferir('erro-regras');
    }
  });

  it('o leitor de tela ouve cada ação em inglês, e desfazer também', async () => {
    app.importarCsv(CSV);
    fixture.detectChanges();
    vi.spyOn(app['exportService'], 'baixarCsv').mockImplementation(() => undefined);
    const [primeira, segunda, , , pedido] = app['transacoes']();
    const parte = (categoria: string, valor: number) => ({ id: categoria, categoria, valor });
    const ACOES: [string, () => void][] = [
      ['corrigir', () => app.corrigirCategoria(pedido.id, 'Lazer')],
      ['criar regra', () => app['aceitarOfertaRegra']()],
      ['editar regra', () => app.atualizarPadraoRegra(app['regras']()[0].id, 'iFood Pedido')],
      ['remover regra', () => app.confirmarRemoverRegra(app['regras']()[0].id)],
      ['dividir', () => app.confirmarDivisao(primeira.id, [parte('Lazer', -250.5), parte('Moradia', -1000)])],
      ['desfazer divisão', () => app.reverterDivisao(primeira.id)],
      ['etiquetar', () => app.adicionarEtiqueta(segunda.id, 'férias')],
      ['renomear etiqueta', () => app.renomearEtiquetaGlobal({ antiga: 'férias', nova: 'reembolsável' })],
      ['tirar etiqueta', () => app.removerEtiquetaDaTransacao(segunda.id, 'reembolsável')],
      ['etiquetar de novo', () => app.adicionarEtiqueta(segunda.id, 'férias')],
      ['tirar etiqueta de todas', () => app.removerEtiquetaGlobal('férias')],
      ['anotar', () => app.atualizarNota(segunda.id, 'conferir depois')],
      ['apagar nota', () => app.atualizarNota(segunda.id, '')],
      ['renomear categoria', () => app.renomearCategoria('Lazer', 'Presentes da família')],
      ['arquivar', () => app.arquivarCategoria('Saúde')],
      ['criar categoria', () => app.criarCategoria('férias')],
      ['não é recorrente', () => app.marcarComoNaoRecorrente(app['itensRecorrentes']()[0])],
      ['exportar', () => app.exportarCsv()],
    ];
    const ouvidos = new Set<string>();
    for (const [nome, agir] of ACOES) {
      const antes = app['anuncio']();
      agir();
      const ouvido = app['anuncio']();
      expect(ouvido, nome).not.toBe(antes);
      expect(acharPortugues([ouvido], SO_DO_PORTUGUES, DADOS), nome).toEqual([]);
      ouvidos.add(ouvido);
    }
    while (app['podeDesfazer']()) {
      app.desfazerUltimaAcao();
      expect(app['anuncio']()).toMatch(/^(Undone|Nothing to undo)/);
      expect(acharPortugues([app['anuncio']()], SO_DO_PORTUGUES, DADOS)).toEqual([]);
      ouvidos.add(app['anuncio']());
    }
    expect(ouvidos.size).toBeGreaterThan(28);
    expect([...ouvidos]).toContain('Undone: category “Entertainment” renamed.');
  });
});
