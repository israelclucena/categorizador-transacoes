import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { App } from './app';
import { BackupDadosComponent } from './backup-dados/backup-dados';
import { ImportarLoteComponent } from './importar-lote/importar-lote';
import { abrir, baixarCopia, exportarCsv, importar, lista, ofx, outroNavegador, painelDeCopia, restaurarCopia, saldo } from './testes/navegador';

beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.restoreAllMocks();
  TestBed.resetTestingModule();
  localStorage.clear();
});

describe('nome que a primeira versão guardou cortado na vírgula', () => {
  const CORTADO = '"Compra no débito - Loja A';
  const EXTRATO = 'Data,Valor,Identificador,Descrição\n05/01/2026,-45.90,abc,"Compra no débito - Loja A, Lisboa"';

  function abrirPrimeiraVersao(transacoes: [descricao: string, valor: number][], regra?: string): App {
    const dados = transacoes.map(([descricao, valor], indice) => ({
      id: `1798058124744-${indice}-q7xwy3`,
      data: '2026-01-05',
      descricao,
      valor,
      categoria: 'Outros',
      categoriaCorrigida: false,
    }));
    localStorage.setItem('categorizador-transacoes:transacoes', JSON.stringify({ versao: 1, dados }));
    if (regra) {
      const regras = [{ id: 'regra', padrao: transacoes[0][0], categoria: regra }];
      localStorage.setItem('categorizador-transacoes:regras', JSON.stringify({ versao: 1, dados: regras }));
    }
    return abrir();
  }

  it('reimportar o mesmo extrato não duplica', () => {
    const app = abrirPrimeiraVersao([[CORTADO, -45.9]]);
    expect(importar(app, EXTRATO)).toMatchObject({ repetidas: 1, parecidas: 0 });
    expect(lista(app)).toHaveLength(1);
  });

  it('cópia feita pela primeira versão, juntada ao extrato inteiro, também não', async () => {
    const copia = JSON.parse(baixarCopia(abrirPrimeiraVersao([[CORTADO, -45.9]])));
    delete copia.recorrentesDispensadas;
    const outro = outroNavegador();
    importar(outro, EXTRATO);
    await restaurarCopia(outro, JSON.stringify(copia), 'juntar');
    expect(lista(outro)).toHaveLength(1);
  });

  it('data ou valor diferente é outra compra', () => {
    const app = abrirPrimeiraVersao([[CORTADO, -45.9]]);
    expect(importar(app, EXTRATO.replace('-45.90', '-46.00'))).toMatchObject({ repetidas: 0, parecidas: 0 });
    expect(importar(app, EXTRATO.replace('05/01', '06/01'))).toMatchObject({ repetidas: 0, parecidas: 0 });
    expect(lista(app)).toHaveLength(3);
  });

  it('cada nome cortado vale por uma compra só: a segunda igual entra', () => {
    const app = abrirPrimeiraVersao([[CORTADO, -45.9]]);
    expect(importar(app, `${EXTRATO}\n05/01/2026,-45.90,abd,"Compra no débito - Loja A, Porto"`)).toMatchObject({ repetidas: 1 });
    expect(saldo(app)).toBe(-91.8);
  });

  it('nome que só começa igual fica na dúvida: a prévia avisa e a compra entra', () => {
    const app = abrirPrimeiraVersao([['"Loja A', -45.9]]);
    expect(importar(app, 'data,descricao,valor\n2026-01-05,Loja Antiga,-45.90')).toMatchObject({ repetidas: 0, parecidas: 1 });
    expect(lista(app)).toHaveLength(2);
  });

  it('a regra aprendida com ele vale para o nome inteiro, e só para ele', () => {
    const app = abrirPrimeiraVersao([[CORTADO, -45.9]], 'Lazer');
    importar(app, `${EXTRATO.replace('05/01', '05/02')}\n06/02/2026,-3.00,abe,Compra no débito - Loja Antiga`);
    expect(lista(app).map((transacao) => transacao.categoria)).toEqual(['Outros', 'Lazer', 'Outros']);
  });

  it('despesa guardada como receita, por causa da coluna Tipo: a prévia avisa', () => {
    const app = abrirPrimeiraVersao([['Mercado', 100]]);
    expect(importar(app, 'data;descricao;valor;tipo\n05/01/2026;Mercado;100,00;D')).toMatchObject({ repetidas: 0, parecidas: 1 });
  });

  it('estorno de uma compra da lista não é confundido com sinal trocado', () => {
    const app = abrir();
    importar(app, 'data,descricao,valor\n2026-01-05,Mercado,-100.00');
    expect(importar(app, 'data,descricao,valor\n2026-01-05,Mercado,-100.00\n2026-01-05,Mercado,100.00')).toMatchObject({ repetidas: 1, parecidas: 0 });
    expect(saldo(app)).toBe(0);
  });
});

describe('compras iguais de verdade continuam entrando', () => {
  it('duas passagens de 1,80 no mesmo dia, no CSV, no OFX e numa cópia', async () => {
    const csv = 'data,descricao,valor\n2026-01-05,Metro,-1.80';
    const app = abrir();
    importar(app, csv);
    importar(app, `${csv}\n2026-01-05,Metro,-1.80`);
    expect(saldo(app)).toBe(-3.6);

    const comOfx = outroNavegador();
    importar(comOfx, ofx(['20260105', '-1.80', 'F1', 'Metro']));
    const copia = baixarCopia(comOfx);
    importar(comOfx, ofx(['20260105', '-1.80', 'F1', 'Metro'], ['20260105', '-1.80', 'F2', 'Metro']));
    expect(saldo(comOfx)).toBe(-3.6);
    await restaurarCopia(comOfx, copia, 'juntar');
    expect(saldo(comOfx)).toBe(-3.6);

    const duas = baixarCopia(comOfx);
    const outro = outroNavegador();
    await restaurarCopia(outro, copia, 'juntar');
    await restaurarCopia(outro, duas, 'juntar');
    expect(saldo(outro)).toBe(-3.6);
  });
});

describe('banco que troca os identificadores a cada download', () => {
  const EXTRATO = ofx(['20260105', '-30.50', 'F1', 'Padaria'], ['20260106', '-12.00', 'F2', 'Cinema']);
  const BAIXADO_DE_NOVO = EXTRATO.replace(/FITID>F/g, 'FITID>G');

  /** Abre a prévia da restauração num navegador que já tem `conteudo`, com a cópia de quem tem `EXTRATO`. */
  async function previaDaCopia(conteudo: string) {
    const origem = abrir();
    importar(origem, EXTRATO);
    const json = baixarCopia(origem);
    const app = outroNavegador();
    importar(app, conteudo);
    const fixture = painelDeCopia(app);
    fixture.componentInstance.restaurar.subscribe((plano) => app.restaurarBackup(plano));
    const arquivo = { text: () => Promise.resolve(json) } as File;
    await fixture.componentInstance.onArquivoSelecionado({ target: { files: [arquivo], value: '' } } as unknown as Event);
    fixture.detectChanges();
    const tela = fixture.nativeElement as HTMLElement;
    const opcao = () => tela.querySelector<HTMLInputElement>('[data-testid="opcao-pular-parecidas-copia"]');
    return { app, fixture, painel: fixture.componentInstance as BackupDadosComponent, tela, opcao };
  }

  it('juntar a cópia do outro aparelho avisa e já vem com "Pular as parecidas" ligada', async () => {
    const { app, painel, tela, opcao } = await previaDaCopia(BAIXADO_DE_NOVO);
    expect(tela.querySelector('[data-testid="aviso-transacoes-parecidas-copia"]')!.textContent).toContain('2');
    expect(tela.querySelector('[data-testid="backup-resumo"]')!.textContent!.replace(/\s+/g, ' ')).toContain(
      '0 transação(ões) nova(s) de 2 no arquivo (0 já existia(m)',
    );
    expect(opcao()!.checked).toBe(true);
    painel.confirmarRestauracao();
    expect(lista(app)).toHaveLength(2);
    expect(app['anuncio']()).toContain('2 parecida(s) com as da lista foram puladas.');
  });

  it('desligar a opção traz todas', async () => {
    const { app, fixture, painel, tela, opcao } = await previaDaCopia(BAIXADO_DE_NOVO);
    opcao()!.click();
    fixture.detectChanges();
    expect(tela.querySelector('[data-testid="backup-resumo"]')!.textContent).toContain('2 transação(ões) nova(s)');
    painel.confirmarRestauracao();
    expect(lista(app)).toHaveLength(4);
    expect(app['anuncio']()).toContain('2 parecida(s) com as da lista entraram também.');
  });

  it('se a cópia traz também compra nova, avisa com a opção desligada', async () => {
    const { opcao } = await previaDaCopia(ofx(['20260106', '-12.00', 'G2', 'Cinema']));
    expect(opcao()!.checked).toBe(false);
  });

  it('sem parecidas, ou ao substituir tudo, a opção não aparece', async () => {
    expect((await previaDaCopia(EXTRATO)).opcao()).toBeNull();
    const { fixture, painel, opcao } = await previaDaCopia(BAIXADO_DE_NOVO);
    painel.escolherModo('substituir');
    fixture.detectChanges();
    expect(opcao()).toBeNull();
  });

  async function loteCom(...arquivos: string[]) {
    abrir();
    const app = abrir();
    importar(app, EXTRATO);
    const fixture = TestBed.createComponent(ImportarLoteComponent);
    fixture.componentRef.setInput('transacoesExistentes', lista(app));
    fixture.componentInstance.confirmar.subscribe((linhas) => app.confirmarLoteImportacao(linhas));
    const files = arquivos.map((conteudo, i) => ({
      name: `extrato-${i}.ofx`,
      arrayBuffer: () => Promise.resolve(new TextEncoder().encode(conteudo).buffer),
    }));
    await fixture.componentInstance.onArquivosSelecionados({ target: { files, value: '' } } as unknown as Event);
    fixture.detectChanges();
    const tela = fixture.nativeElement as HTMLElement;
    const opcao = () => tela.querySelector<HTMLInputElement>('[data-testid="opcao-pular-parecidas-lote"]');
    const resumo = () => tela.querySelector('[data-testid="resumo-lote"]')!.textContent!.replace(/\s+/g, ' ').trim();
    return { app, fixture, lote: fixture.componentInstance, opcao, resumo };
  }

  it('em lote, "Pular as parecidas" também vem ligada', async () => {
    const { app, lote, opcao, resumo } = await loteCom(BAIXADO_DE_NOVO);
    expect(opcao()!.checked).toBe(true);
    expect(resumo()).toBe('Total: 0 nova(s), 0 duplicada(s) ignorada(s), 0 arquivo(s) com erro, 2 parecida(s) com transações já importadas, pulada(s).');
    lote.confirmarLote();
    expect(lista(app)).toHaveLength(2);
  });

  it('em lote, desligar a opção faz todas entrarem, e o total acompanha', async () => {
    const { app, fixture, lote, opcao, resumo } = await loteCom(BAIXADO_DE_NOVO);
    opcao()!.click();
    fixture.detectChanges();
    expect(resumo()).toContain('Total: 2 nova(s)');
    expect(resumo()).toContain('2 parecida(s) com transações já importadas, mantida(s): confira');
    lote.confirmarLote();
    expect(lista(app)).toHaveLength(4);
  });

  it('em lote, basta um arquivo com dúvida de verdade para a opção vir desligada', async () => {
    const comNova = ofx(['20260106', '-12.00', 'H2', 'Cinema'], ['20260107', '-9.00', 'H3', 'Livraria']);
    const { app, fixture, lote, opcao } = await loteCom(comNova);
    expect(opcao()!.checked).toBe(false);
    opcao()!.click();
    fixture.detectChanges();
    lote.confirmarLote();
    expect(lista(app).map((transacao) => transacao.descricao)).toEqual(['Padaria', 'Cinema', 'Livraria']);
  });

  it('pedir para importar todas as repetidas importa mesmo', () => {
    const app = abrir();
    importar(app, EXTRATO);
    app.prepararImportacaoOfx(EXTRATO);
    app.atualizarModoImportacaoRepetidas('todas');
    app.confirmarImportacao();
    expect(lista(app)).toHaveLength(4);
  });
});

describe('banco que usa o mesmo identificador em várias compras', () => {
  const DUAS = ofx(['20260105', '-10.00', 'K', 'Uber'], ['20260105', '-20.00', 'K', 'Uber']);
  const UMA = ofx(['20260105', '-30.00', 'K', 'Uber']);

  it('compra que é a soma de outras duas da mesma loja não some', () => {
    const app = abrir();
    importar(app, DUAS);
    importar(app, UMA);
    expect(saldo(app)).toBe(-60);
    importar(app, DUAS);
    expect(saldo(app)).toBe(-60);
  });

  it('nem quando as duas chegam por uma cópia', async () => {
    const origem = abrir();
    importar(origem, DUAS);
    const copia = baixarCopia(origem);
    const outro = outroNavegador();
    importar(outro, UMA);
    await restaurarCopia(outro, copia, 'juntar');
    expect(saldo(outro)).toBe(-60);
  });
});

describe('transação dividida que dá a volta por outro navegador', () => {
  it.each([
    ['CSV', 'data,descricao,valor\n2026-01-05,Mercado,-100.00'],
    ['OFX', ofx(['20260105', '-100.00', 'F1', 'Mercado'])],
  ])('vinda de %s: sai no CSV exportado e volta na cópia sem dobrar', async (_origem, extrato) => {
    const primeiro = abrir();
    importar(primeiro, extrato);
    primeiro.confirmarDivisao(lista(primeiro)[0].id, [
      { id: 'p1', categoria: 'Lazer', valor: -60 },
      { id: 'p2', categoria: 'Saúde', valor: -40 },
    ]);
    const [copia, csv] = [baixarCopia(primeiro), exportarCsv(primeiro)];

    const segundo = outroNavegador();
    importar(segundo, csv);
    const copiaDoSegundo = baixarCopia(segundo);

    const deVolta = outroNavegador();
    await restaurarCopia(deVolta, copia, 'substituir');
    expect(await restaurarCopia(deVolta, copiaDoSegundo, 'juntar')).toContain('0 transação(ões) nova(s) de 2');
    expect(saldo(deVolta)).toBe(-100);
    expect(lista(deVolta)[0].partes).toHaveLength(2);
  });
});
