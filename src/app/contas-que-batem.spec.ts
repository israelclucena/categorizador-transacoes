import { ComponentFixture, DeferBlockState, TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { App } from './app';
import { DividirTransacaoComponent } from './dividir-transacao/dividir-transacao';
import { Transacao } from './models/transaction';
import { abrir, achar, importar, lista } from './testes/navegador';
import { Sorteio, sortear } from './testes/sorteio';

const CENARIOS = 80;
/** Em ms: são dezenas de apps por teste, e a máquina pode estar ocupada. */
const TEMPO_LIMITE = 240_000;

const hoje = new Date();
const MES = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}`;

const centavos = (valor: number) => Math.round(valor * 100);
const somar = (valores: number[]) => valores.reduce((soma, valor) => soma + centavos(valor), 0);
const elemento = (fixture: ComponentFixture<unknown>, id: string) =>
  (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(`[data-testid="${id}"]`);
const texto = (fixture: ComponentFixture<unknown>, id: string) =>
  elemento(fixture, id)?.textContent?.replace(/\s+/g, ' ').trim() ?? null;

/** A regra de gasto escrita de outro jeito, em centavos: sai o que é despesa e volta o estorno, que é a
 * entrada de valor até o da maior compra da categoria no mês. */
function gastoEsperado(itens: { categoria: string; valor: number }[]): Map<string, number> {
  const categorias = [...new Set(itens.map((item) => item.categoria))];
  return new Map(
    categorias.map((categoria) => {
      const valores = itens.filter((item) => item.categoria === categoria).map((item) => centavos(item.valor));
      const maiorCompra = Math.max(0, ...valores.map((valor) => -valor));
      const contam = valores.filter((valor) => valor < 0 || valor <= maiorCompra);
      return [categoria, Math.max(0, -contam.reduce((soma, valor) => soma + valor, 0))];
    }),
  );
}

const totalGasto = (itens: { categoria: string; valor: number }[]) => [...gastoEsperado(itens).values()].reduce((soma, valor) => soma + valor, 0);
const comPartes = (itens: Transacao[]) => itens.flatMap((item) => item.partes ?? [item]);
const doMes = (app: App, mes: string) => lista(app).filter((item) => item.data.startsWith(mes));

/** Importa, define metas e orçamento, e depois divide, corrige e renomeia ao acaso. */
function montarCenario(app: App, sorteio: Sorteio): void {
  const linhas = Array.from({ length: 6 + sorteio.ate(8) }, (_, numero) => {
    const data = `${sorteio.um([MES, '2026-10', '2026-11'])}-${10 + sorteio.ate(9)}`;
    const valor = ((sorteio.ate(4) ? -1 : 1) * (1 + sorteio.ate(50_000))) / 100;
    return `${data},${sorteio.um(['Uber', 'Mercado', 'Farmacia', 'Salario', 'Pix'])} ${numero},${valor.toFixed(2)}`;
  });
  importar(app, `data,descricao,valor\n${linhas.join('\n')}`);
  for (const nome of ['Outros', 'Alimentação', 'Saúde', 'Transporte']) {
    if (sorteio.ate(2)) {
      app.atualizarMeta(nome, `${1 + sorteio.ate(400)},50`);
    }
  }
  app['orcamentoService'].definir(300);
  for (let passo = 0; passo < 6; passo++) {
    const transacao = sorteio.um(lista(app));
    const total = centavos(transacao.valor);
    const nomes = app['categorias']().map((categoria) => categoria.nome);
    const acao = sorteio.ate(4);
    if (acao < 2 && Math.abs(total) > 3) {
      const [primeira, segunda] = [Math.trunc(total / 3), Math.trunc(total / 4)];
      const partes = [primeira, segunda, total - primeira - segunda]
        .filter((valor) => valor !== 0)
        .map((valor, parte) => ({ id: `${passo}-${parte}-${transacao.id}`, categoria: sorteio.um(nomes), valor: valor / 100 }));
      app.confirmarDivisao(transacao.id, partes);
    } else if (acao === 2) {
      app.corrigirCategoria(transacao.id, sorteio.um(nomes));
    } else {
      app.renomearCategoria(sorteio.um(app['categorias']()).id, `Categoria ${passo}`);
    }
  }
}

beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.restoreAllMocks();
  TestBed.resetTestingModule();
  localStorage.clear();
});

describe('o mesmo número em todo lugar', () => {
  it('saldo, resumo, gráfico, exportações, evolução e impressão somam o mesmo', () => {
    const falhas: string[] = [];
    for (let semente = 1; semente <= CENARIOS; semente++) {
      localStorage.clear();
      const sorteio = sortear(semente);
      const app = abrir();
      montarCenario(app, sorteio);
      const baixar = vi.spyOn(app['exportService'], 'baixarCsv').mockImplementation(() => undefined);
      const conferir = (onde: string, valor: number, esperado: number) => {
        if (valor !== esperado) {
          falhas.push(`${semente} ${onde}: ${valor} em vez de ${esperado}`);
        }
      };
      const colunaValor = () => {
        const linhas = baixar.mock.lastCall![0].split('\r\n').slice(1);
        return somar(linhas.map((linha) => Number(linha.replace(/"[^"]*"/g, 'x').split(';')[2].replace(',', '.'))));
      };

      const saldo = somar(lista(app).map((item) => item.valor));
      conferir('saldo', centavos(app['totalGeral']()), saldo);
      conferir('gráfico', somar(app['resumoCategoriasRecorte']().map((item) => item.valor)), saldo);
      conferir('evolução', somar(app['itensEvolucaoMeses']().map((item) => item.valor ?? 0)), saldo);
      const filtros = [
        () => undefined,
        () => app.atualizarFiltroCategoria({ categoria: sorteio.um(app['categoriasParaFiltro']()), selecionada: true }),
        () => app.atualizarFiltroMes(MES),
        () => app.atualizarFiltroValorMax('-10,50'),
      ];
      for (const filtrar of filtros) {
        filtrar();
        const recorte = centavos(app['totalFiltrado']());
        const resumo = app['resumoCategoriasRecorte']();
        conferir('resumo', somar(resumo.map((item) => item.valor)), recorte);
        conferir('quantidade', resumo.reduce((soma, item) => soma + item.quantidade, 0), app['transacoesFiltradasExpandidas']().length);
        app.exportarCsv();
        conferir('CSV exportado', colunaValor(), recorte);
        app.baixarResumoMensal();
        conferir('CSV do resumo', colunaValor(), recorte);
      }
      app.limparFiltros();
      for (const mes of app['mesesDisponiveis']()) {
        app.atualizarMesResumo(mes);
        app.atualizarFiltroMes(mes);
        const total = somar(doMes(app, mes).map((item) => item.valor));
        conferir('impressão, total', centavos(app['totalMesResumo']()), total);
        conferir('impressão, categorias', somar(app['categoriasMesResumo']().map((item) => item.valor)), total);
        conferir('impressão, orçamento', centavos(app['progressoOrcamentoMesResumo']().gasto), totalGasto(comPartes(doMes(app, mes))));
        for (const impressa of app['metasMesResumo']()) {
          const naTela = app['metasCategorias']().find((item) => item.categoria === impressa.categoria)!;
          conferir('meta impressa', impressa.percentualMeta ?? -1, naTela.percentualMeta ?? -1);
        }
      }
      conferir('orçamento', centavos(app['progressoOrcamento']().gasto), totalGasto(comPartes(doMes(app, MES))));
    }
    expect(falhas.slice(0, 6), `${falhas.length} diferenças`).toEqual([]);
  }, TEMPO_LIMITE);

  it('meta, orçamento e maior gasto chamam de gasto a mesma coisa', () => {
    const falhas: string[] = [];
    for (let semente = 1; semente <= CENARIOS; semente++) {
      localStorage.clear();
      const app = abrir();
      montarCenario(app, sortear(semente));
      app.atualizarFiltroMes(MES);
      const esperado = gastoEsperado(comPartes(doMes(app, MES)));
      for (const { categoria, valorMesMeta } of app['metasCategorias']()) {
        if (centavos(valorMesMeta) !== (esperado.get(categoria) ?? 0)) {
          falhas.push(`${semente} meta de ${categoria}: ${valorMesMeta}`);
        }
      }
      const meses = app['mesesDisponiveis']().map((mes) => gastoEsperado(comPartes(doMes(app, mes))));
      const categorias = new Set(meses.flatMap((mes) => [...mes.keys()]));
      const maior = Math.max(0, ...[...categorias].map((categoria) => meses.reduce((soma, mes) => soma + (mes.get(categoria) ?? 0), 0)));
      if (centavos(app['maiorGasto']()?.valor ?? 0) !== maior) {
        falhas.push(`${semente} maior gasto: ${app['maiorGasto']()?.valor} em vez de ${maior}`);
      }
    }
    expect(falhas.slice(0, 5), `${falhas.length} diferenças`).toEqual([]);
  }, TEMPO_LIMITE);

  it('receita na mesma categoria não estoura a meta nem esconde o maior gasto', async () => {
    abrir();
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    importar(app, `data,descricao,valor\n${MES}-01,Pix recebido,5000.00\n${MES}-02,Loja,-100.00\n${MES}-02,Mercado,-50.00`);
    app.atualizarMeta('Outros', '500');
    app['orcamentoService'].definir(1000);
    app.abrirResumoImpressao();
    fixture.detectChanges();
    await (await fixture.getDeferBlocks())[0].render(DeferBlockState.Complete);
    expect(texto(fixture, 'folha-resumo-meta-estado-Outros')).toMatch(/Dentro da meta: R\$ 100,00 de R\$ 500,00 \(20%\)/);
    app.fecharResumoImpressao();
    fixture.detectChanges();

    expect(texto(fixture, 'meta-estado-Outros')).toMatch(/Dentro da meta: R\$ 100,00 de R\$ 500,00 \(20%\)/);
    expect(elemento(fixture, 'meta-linha-Outros')!.querySelector('[role="img"]')!.getAttribute('aria-label')).toMatch(/gastou R\$\s100,00/);
    expect(texto(fixture, 'orcamento-gasto')).toMatch(/R\$ 150,00/);
    expect(texto(fixture, 'resumo-maior-gasto')).toBe('R$ 100,00');
    expect(elemento(fixture, 'resumo-maior-gasto')!.parentElement!.textContent).toMatch(/Outros, em\s+1 transação/);
  });

  it('estorno abate a meta; categoria só com receita gastou zero', () => {
    const app = abrir();
    importar(app, `data,descricao,valor\n${MES}-01,Uber,-100.00\n${MES}-02,Uber estorno,40.00\n${MES}-03,Salario,5000.00`);
    app.atualizarMeta('Transporte', '100');
    app.atualizarMeta('Salário', '100');
    const metas = app['metasCategorias']().map((item) => [item.categoria, item.valorMesMeta, item.estadoMeta]);
    expect(metas).toEqual([
      ['Salário', 0, 'dentro'],
      ['Transporte', 60, 'dentro'],
    ]);
  });

  it('gastar exatamente a meta não a estoura', () => {
    const falhas: string[] = [];
    for (let semente = 1; semente < 60; semente++) {
      localStorage.clear();
      const sorteio = sortear(semente);
      const app = abrir();
      const valores = Array.from({ length: 4 }, () => 1 + sorteio.ate(9999));
      importar(app, `data,descricao,valor\n${valores.map((valor, i) => `${MES}-0${i + 1},Uber ${i},-${(valor / 100).toFixed(2)}`).join('\n')}`);
      const total = valores.reduce((soma, valor) => soma + valor, 0) / 100;
      app.atualizarMeta('Transporte', String(total));
      app['orcamentoService'].definir(total);
      const [meta] = app['metasCategorias']();
      const orcamento = app['progressoOrcamento']();
      if (meta.percentualMeta !== 100 || meta.estadoMeta !== 'perto' || orcamento.percentual !== 100 || orcamento.restante !== 0) {
        falhas.push(`${valores}: ${meta.percentualMeta} ${meta.estadoMeta} ${orcamento.percentual} ${orcamento.restante}`);
      }
    }
    expect(falhas).toEqual([]);
  });
});

describe('valor digitado', () => {
  /** Texto digitado e o que fica guardado, a partir de 700. */
  const DIGITADOS: [string, number | null][] = [
    ['1.234,56', 1234.56],
    ['1234.56', 1234.56],
    ['1.234', 1234],
    ['1.234.567,8', 1234567.8],
    ['1 234,56', 1234.56],
    ['R$ 1.234', 1234],
    ['1.50', 1.5],
    [',5', 0.5],
    ['1.234,', 1234],
    ['12,345', 12.35],
    ['1.234,567', 1234.57],
    ['1.2345', 1.23],
    ['1,234', 1.23],
    ['', null],
    ['0', null],
    ['0,004', null],
    ['-50', null],
    ['50 reais', 700],
    ['1e3', 700],
    ['0x10', 700],
    ['12.34.567', 700],
    ['1.23.4,5', 700],
    ['1,234,567', 700],
    ['1.000,00-', 700],
    ['١٢', 700],
  ];

  function tela() {
    abrir();
    const fixture = TestBed.createComponent(App);
    importar(fixture.componentInstance, `data,descricao,valor\n${MES}-01,Uber,-10.00`);
    fixture.detectChanges();
    const digitar = (campo: string, valor: string) => {
      const input = elemento(fixture, campo) as HTMLInputElement;
      input.value = valor;
      input.dispatchEvent(new Event('change'));
      fixture.detectChanges();
      return input.value;
    };
    return { fixture, app: fixture.componentInstance, digitar };
  }

  it('orçamento e meta: o que fica guardado é o que o campo mostra', () => {
    const { fixture, app, digitar } = tela();
    const campos = [
      ['orcamento-input', () => app['orcamentoMensal']()],
      ['meta-input-Transporte', () => app['metas']()['Transporte'] ?? null],
    ] as const;
    const falhas: string[] = [];
    for (const [campo, guardado] of campos) {
      for (const [digitado, esperado] of DIGITADOS) {
        app['orcamentoService'].definir(700);
        app.atualizarMeta('Transporte', '700');
        fixture.detectChanges();
        const visto = digitar(campo, digitado);
        const relido = visto === '' ? null : Number(visto.replace(/\./g, '').replace(',', '.'));
        if (relido !== guardado() || guardado() !== esperado) {
          falhas.push(`${campo} "${digitado}": mostra "${visto}", guardou ${guardado()}, esperado ${esperado}`);
        }
      }
    }
    expect(falhas).toEqual([]);
  });

  it.each([
    ['orcamento-input', 'orcamento-aviso', 'o orçamento'],
    ['meta-input-Transporte', 'meta-aviso-Transporte', 'a meta de Transporte'],
  ])('%s: texto que não é número mantém o valor anterior e diz por quê', (campo, aviso, oQue) => {
    const { fixture, digitar } = tela();
    digitar(campo, 'abc');
    expect(texto(fixture, aviso)).toBe(`"abc" não é um valor em reais, então ${oQue} continua sem valor. Escreva só o número, como 1.234,56.`);
    digitar(campo, '1234,5');
    expect(elemento(fixture, aviso)).toBeNull();
    expect(digitar(campo, '50 reais')).toBe('1.234,50');
    expect(texto(fixture, aviso)).toBe(
      `"50 reais" não é um valor em reais, então ${oQue} continua em R$ 1.234,50. Escreva só o número, como 1.234,56.`,
    );
    expect(elemento(fixture, aviso)!.getAttribute('role')).toBe('alert');
    expect(digitar(campo, '')).toBe('');
    expect(elemento(fixture, aviso)).toBeNull();
  });

  it.each([
    [-100, '-33,335', [-33.34, -66.66]],
    [-100, '-1,234', [-1.23, -98.77]],
    [-2000, '-1.234', [-1234, -766]],
    [-2000, '-1.234,56', [-1234.56, -765.44]],
    [-2000, '-1234.56', [-1234.56, -765.44]],
    [-1000, '- 100,5', [-100.5, -899.5]],
    [-0.1, '-0,03', [-0.03, -0.07]],
    [100, '33,33', [33.33, 66.67]],
    [-100, '60', [-60, -40]],
    [100, '-60', null],
    [-100, '', null],
    [-100, '-0,004', null],
    [-100, '-100', null],
    [-2000, '-1e3', null],
  ])('dividir %d com "%s" na primeira parte dá %j', (total, digitado, esperado) => {
    const fixture = TestBed.createComponent(DividirTransacaoComponent);
    const transacao = { id: 'a', data: `${MES}-01`, descricao: 'Compra', valor: total, categoria: 'Lazer', categoriaCorrigida: false };
    fixture.componentRef.setInput('transacao', transacao);
    fixture.componentRef.setInput('categorias', ['Lazer', 'Saúde']);
    let partes: number[] | null = null;
    fixture.componentInstance.confirmar.subscribe((recebidas) => (partes = recebidas.map((parte) => parte.valor)));
    fixture.detectChanges();
    const input = elemento(fixture, 'dividir-transacao-valor-0') as HTMLInputElement;
    input.value = digitado;
    input.dispatchEvent(new Event('input'));
    fixture.componentInstance['atualizarCategoria'](0, 'Lazer');
    fixture.componentInstance['atualizarCategoriaResto']('Saúde');
    fixture.componentInstance['aoConfirmar']();
    expect(partes).toEqual(esperado);
  });

  it('partes com três casas são guardadas em centavos, e as categorias somam o saldo', () => {
    const app = abrir();
    importar(app, `data,descricao,valor\n${MES}-01,Compra,-100.00`);
    const valores = [-10.004, -10.004, -10.004, -10.004, -60];
    app.confirmarDivisao(
      achar(app, 'Compra').id,
      valores.map((valor, i) => ({ id: `${i}`, categoria: i < 4 ? 'Lazer' : 'Saúde', valor })),
    );
    expect(achar(app, 'Compra').partes!.map((parte) => parte.valor)).toEqual([-10, -10, -10, -10, -60]);
    expect(somar(app['resumoCategoriasRecorte']().map((item) => item.valor))).toBe(centavos(app['totalGeral']()));
  });
});
