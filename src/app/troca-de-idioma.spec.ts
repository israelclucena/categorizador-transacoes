import { ComponentFixture, DeferBlockBehavior, TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { App } from './app';
import { escolherIdioma, usarTextos } from './idioma/idioma';
import { PT } from './idioma/textos.pt';
import { CategoriesService } from './services/categories.service';
import { BackupService } from './services/backup.service';
import { abrir, exportarCsv, importar, lista } from './testes/navegador';

const CSV = `data,descricao,valor
2026-01-05,Mercado Exemplo,-1250.50
2026-01-06,Cinema Exemplo,-45.00
2026-01-07,Loja Exemplo,-99.90
2026-02-10,Pagamento Folha Salario,4500.00`;

/** O que está gravado, fora a própria escolha do idioma. */
const gravado = () => Object.fromEntries(Object.entries({ ...localStorage }).filter(([chave]) => !chave.endsWith(':idioma')));

describe('trocar de idioma no meio do uso', () => {
  let fixture: ComponentFixture<App>;
  let app: App;
  let tela: HTMLElement;

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({ imports: [App], deferBlockBehavior: DeferBlockBehavior.Playthrough }).compileComponents();
    fixture = TestBed.createComponent(App);
    app = fixture.componentInstance;
    tela = fixture.nativeElement;
    app.importarCsv(CSV);
    fixture.detectChanges();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    usarTextos('pt', PT);
  });

  const em = async (idioma: 'pt' | 'en') => {
    await app.trocarIdioma(idioma);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const campo = (testid: string) => tela.querySelector<HTMLInputElement>(`[data-testid="${testid}"]`)!;
  const mudar = (testid: string, valor: string, evento = 'change') => {
    campo(testid).value = valor;
    campo(testid).dispatchEvent(new Event(evento));
    fixture.detectChanges();
  };
  const texto = (testid: string) => campo(testid).textContent!.replace(/\s+/g, ' ').trim();

  it('ida e volta não altera nada do que está salvo', async () => {
    app.corrigirCategoria(lista(app)[2].id, 'Lazer');
    app.atualizarMeta('Alimentação', '1.500');
    app['orcamentoService'].definir(3000);
    const antes = gravado();
    await em('en');
    expect(gravado()).toEqual(antes);
    await em('pt');
    expect(gravado()).toEqual(antes);
  });

  it('o botão do seletor troca a tela inteira e continua com o foco', async () => {
    campo('idioma-en').focus();
    campo('idioma-en').click();
    await vi.waitFor(() => expect(document.title).toBe('Transaction Categorizer'));
    fixture.detectChanges();
    expect(tela.querySelector('h1')!.textContent).toBe('Transaction Categorizer');
    expect(document.activeElement).toBe(campo('idioma-en'));
    expect([campo('idioma-en').getAttribute('aria-pressed'), campo('idioma-pt').getAttribute('aria-pressed')]).toEqual(['true', 'false']);
    expect(app['anuncio']()).toBe('The app is now in English.');
  });

  it('a categoria aparece no idioma novo, com e sem o seletor aberto, e continua com o mesmo valor', async () => {
    await em('en');
    const botao = tela.querySelector<HTMLButtonElement>('.botao-categoria')!;
    expect([botao.value, botao.textContent!.trim(), botao.getAttribute('aria-label')]).toEqual(['Alimentação', 'Food', 'Category: Food']);
    botao.click();
    fixture.detectChanges();
    await fixture.whenStable();
    const primeiro = tela.querySelector<HTMLElement & { value: string; displayText: string }>('.painel-tabela md-outlined-select')!;
    await vi.waitFor(() => expect(primeiro.value).not.toBe(''));
    expect([primeiro.value, primeiro.displayText]).toEqual(['Alimentação', 'Food']);
    await em('pt');
    expect([primeiro.value, primeiro.displayText]).toEqual(['Alimentação', 'Alimentação']);
    expect(app['podeDesfazer']()).toBe(false);
  });

  it('orçamento e meta aparecem no formato novo com o mesmo valor', async () => {
    mudar('orcamento-input', '1.500');
    mudar('meta-input-Alimentação', '1234,5');
    await em('en');
    expect([campo('orcamento-input').value, campo('meta-input-Alimentação').value]).toEqual(['1,500.00', '1,234.50']);
    mudar('orcamento-input', '2,500');
    mudar('meta-input-Alimentação', '1.5');
    expect([app['orcamentoMensal'](), app['metas']()]).toEqual([2500, { Alimentação: 1.5 }]);
    await em('pt');
    expect([campo('orcamento-input').value, campo('meta-input-Alimentação').value]).toEqual(['2.500,00', '1,50']);
  });

  it('valor já digitado no filtro e na divisão é reescrito, e continua valendo o mesmo', async () => {
    mudar('filtro-valor-min', '-1.300', 'input');
    app.abrirDivisao(lista(app)[0].id);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    mudar('dividir-transacao-valor-0', '-1.000', 'input');
    const resto = () => Number(texto('dividir-transacao-valor-resto').replace(/[^\d,.-]/g, '').replace(',', '.'));
    expect(resto()).toBe(-250.5);
    await em('en');
    expect([campo('filtro-valor-min').value, campo('dividir-transacao-valor-0').value]).toEqual(['-1,300.00', '-1,000.00']);
    expect([app['filtroValorMin'](), resto()]).toEqual([-1300, -250.5]);
    expect(app['transacoesFiltradas']().length).toBe(4);
  });

  it('mensagem que já estava na tela acompanha a troca', async () => {
    app.prepararImportacao('data,descricao\n2026-01-01,Mercado Exemplo');
    expect(app['erro']()).toContain('Faltou encontrar: valor');
    await em('en');
    expect(app['erro']()).toContain('Missing: amount');
    app.prepararImportacao('data,descricao,valor\n2026-01-01,Mercado Exemplo,-1\n2026-01-01,,-1');
    fixture.detectChanges();
    expect(texto('aviso-linhas-ignoradas')).toContain('Line 3: empty description');
    await em('pt');
    expect(texto('aviso-linhas-ignoradas')).toContain('Linha 3: descrição vazia');
  });

  it('regra, meta e filtro feitos num idioma funcionam no outro', async () => {
    app.corrigirCategoria(lista(app)[2].id, 'Lazer');
    app.atualizarFiltroCategoria({ categoria: 'Lazer', selecionada: true });
    await em('en');
    expect(app['transacoesFiltradas']().length).toBe(2);
    expect(texto('barra-resumo-mes-categoria-Lazer')).toMatch(/^Entertainment -R\$144\.90/);
    app.limparFiltros();
    app.importarCsv('date,description,amount\n2026-02-07,Loja Exemplo,-10.00');
    expect(lista(app).at(-1)!.categoria).toBe('Lazer');
    app.corrigirCategoria(lista(app)[1].id, 'Outros');
    await em('pt');
    expect(lista(app)[1].categoria).toBe('Outros');
    app.atualizarFiltroSemCategoria(true);
    expect(app['transacoesFiltradas']().map((item) => item.descricao)).toEqual(['Cinema Exemplo']);
    app.desfazerUltimaAcao();
    expect(lista(app)[1].categoria).toBe('Lazer');
  });

  it('o CSV exportado é igual nos dois idiomas, e reimportar no outro não duplica', async () => {
    const emPortugues = exportarCsv(app);
    await em('en');
    expect(exportarCsv(app)).toBe(emPortugues);
    expect(importar(app, emPortugues)).toMatchObject({ repetidas: 4, ignoradas: [] });
    expect(lista(app).length).toBe(4);
  });

  it('cópia feita em inglês e restaurada em português traz tudo, sem categoria repetida', async () => {
    await em('en');
    app.renomearCategoria('Lazer', 'Fun');
    app.criarCategoria('Pets');
    app.atualizarMeta('Alimentação', '1,500');
    fixture.detectChanges();
    const baixar = vi.spyOn(TestBed.inject(BackupService), 'baixarJson').mockImplementation(() => undefined);
    campo('botao-backup-baixar').querySelector<HTMLElement>('.iu-btn')!.click();
    const copia = JSON.parse(baixar.mock.lastCall![0]);
    expect(copia.categorias.map((categoria: { nome: string }) => categoria.nome)).toEqual([
      'Alimentação', 'Transporte', 'Moradia', 'Fun', 'Saúde', 'Salário', 'Outros', 'Pets',
    ]);

    localStorage.clear();
    await escolherIdioma('pt');
    const outro = abrir();
    const plano = TestBed.inject(BackupService).planejarRestauracao(
      { transacoes: [], regras: [], categorias: outro['categorias'](), metas: {} }, copia, 'juntar',
    );
    outro.restaurarBackup(plano);
    expect(lista(outro).map((item) => item.categoria)).toEqual(['Alimentação', 'Lazer', 'Outros', 'Salário']);
    expect(outro['categorias']().map((categoria) => categoria.nome)).toEqual([
      'Alimentação', 'Transporte', 'Moradia', 'Lazer', 'Saúde', 'Salário', 'Outros', 'Pets',
    ]);
    expect(outro['metas']()).toEqual({ Alimentação: 1500 });
  });

  it('só a categoria de fábrica com o nome de fábrica é traduzida', async () => {
    const rotulo = (nome: string) => TestBed.inject(CategoriesService).rotulo(nome);
    app.renomearCategoria('Lazer', 'Diversão');
    app.criarCategoria('Lazer');
    app.criarCategoria('Housing');
    await em('en');
    expect(['Alimentação', 'Diversão', 'Lazer'].map(rotulo)).toEqual(['Food', 'Diversão', 'Lazer']);
    // Já existe uma "Housing" criada pela pessoa: a de fábrica fica com o nome dela, para não haver duas iguais.
    expect(['Moradia', 'Housing'].map(rotulo)).toEqual(['Moradia', 'Housing']);
  });

  it('em inglês não dá para criar outra com o nome que já aparece, e editar sem mudar não renomeia', async () => {
    await em('en');
    app.criarCategoria('food');
    expect(app['erro']()).toBe('That category name is empty or already in use.');
    const guardadas = app['categorias']();
    mudar('categoria-nome-Alimentação', 'Food');
    mudar('categoria-nome-Transporte', 'Health');
    expect(app['categorias']()).toBe(guardadas);
    expect([campo('categoria-nome-Alimentação').value, campo('categoria-nome-Transporte').value]).toEqual(['Food', 'Transportation']);
    mudar('categoria-nome-Alimentação', 'Groceries');
    expect(lista(app)[0].categoria).toBe('Groceries');
    await em('pt');
    expect(campo('categoria-nome-Alimentação').value).toBe('Groceries');
  });
});
