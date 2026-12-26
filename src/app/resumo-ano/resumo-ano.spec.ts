import { ComponentFixture, DeferBlockState, TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { App } from '../app';
import { usarTextos } from '../idioma/idioma';
import { EN } from '../idioma/textos.en';
import { PT } from '../idioma/textos.pt';
import { Transacao } from '../models/transaction';
import { DivisaoService } from '../services/divisao.service';
import { abrir, importar, lista } from '../testes/navegador';
import { sortear } from '../testes/sorteio';
import { anosComTransacoes, resumirAno } from './calculo-ano';
import { ResumoAnoComponent } from './resumo-ano';

let serie = 0;
const transacao = (data: string, categoria: string, valor: number, resto: Partial<Transacao> = {}): Transacao => ({
  id: `t${++serie}`,
  data,
  descricao: `Exemplo ${serie}`,
  valor,
  categoria,
  categoriaCorrigida: false,
  ...resto,
});
const centavos = (valor: number) => Math.round(valor * 100);
const daCategoria = (itens: Transacao[], ano: string, categoria: string) =>
  resumirAno(itens, ano).categorias.find((linha) => linha.categoria === categoria)!;

describe('conta do ano', () => {
  it('separa os anos na virada: 31 de dezembro e 1º de janeiro não se misturam', () => {
    const itens = [transacao('2025-12-31', 'Lazer', -100), transacao('2026-01-01', 'Lazer', -7)];
    expect(anosComTransacoes(itens)).toEqual(['2026', '2025']);
    expect(resumirAno(itens, '2025')).toMatchObject({ meses: ['2025-12'], gasto: { valores: [100], total: 100 } });
    expect(resumirAno(itens, '2026')).toMatchObject({ meses: ['2026-01'], gasto: { valores: [7], total: 7 } });
  });

  it('média divide só pelos meses com transações, e conta como zero o mês em que só a categoria faltou', () => {
    const itens = [
      transacao('2026-02-10', 'Moradia', -900),
      transacao('2026-02-11', 'Lazer', -60),
      transacao('2026-05-10', 'Moradia', -900),
      transacao('2026-06-10', 'Moradia', -1200),
    ];
    const ano = resumirAno(itens, '2026');
    expect(ano.meses).toEqual(['2026-02', '2026-03', '2026-04', '2026-05', '2026-06']);
    expect(ano.mesesComDado).toHaveLength(3);
    expect(daCategoria(itens, '2026', 'Moradia')).toMatchObject({ valores: [-900, null, null, -900, -1200], total: -3000, media: -1000 });
    expect(daCategoria(itens, '2026', 'Lazer')).toMatchObject({ valores: [-60, null, null, 0, 0], total: -60, media: -20 });
    expect(ano.maisCaro).toEqual({ mes: '2026-06', valor: 1200 });
  });

  it('transação dividida conta em cada categoria das suas partes', () => {
    const dividida = transacao('2026-03-05', 'Alimentação', -100, {
      partes: [
        { id: 'a', categoria: 'Alimentação', valor: -70.01 },
        { id: 'b', categoria: 'Saúde', valor: -29.99 },
      ],
    });
    const itens = new DivisaoService().expandir([dividida, transacao('2026-04-05', 'Saúde', -10)]);
    expect(daCategoria(itens, '2026', 'Alimentação')).toMatchObject({ valores: [-70.01, 0], total: -70.01 });
    expect(daCategoria(itens, '2026', 'Saúde')).toMatchObject({ valores: [-29.99, -10], total: -39.99 });
    expect(resumirAno(itens, '2026').gasto.valores).toEqual([100, 10]);
  });

  it('estorno abate o gasto do mês; receita fica fora do gasto e dentro do saldo', () => {
    const itens = [
      transacao('2026-01-05', 'Salário', 5000),
      transacao('2026-01-06', 'Lazer', -200),
      transacao('2026-01-20', 'Lazer', 50),
      transacao('2026-02-06', 'Outros', -30),
      transacao('2026-02-07', 'Outros', 1000),
    ];
    const ano = resumirAno(itens, '2026');
    expect(ano.gasto).toMatchObject({ valores: [150, 30], total: 180, media: 90 });
    expect(ano.saldo).toMatchObject({ valores: [4850, 970], total: 5820, media: 2910 });
    expect(ano.maisCaro).toEqual({ mes: '2026-01', valor: 150 });
    expect(ano.categorias.map((linha) => linha.categoria)).toEqual(['Lazer', 'Outros', 'Salário']);
  });

  it('não aponta mês mais caro com um mês só, nem num ano sem gasto', () => {
    expect(resumirAno([transacao('2026-01-05', 'Lazer', -9)], '2026').maisCaro).toBeNull();
    expect(resumirAno([transacao('2026-01-05', 'Salário', 9), transacao('2026-02-05', 'Salário', 9)], '2026').maisCaro).toBeNull();
  });

  it('soma em centavos, e ano sem transação não vira NaN', () => {
    const itens = [transacao('2026-01-05', 'Lazer', -0.1), transacao('2026-02-05', 'Lazer', -0.2)];
    expect(daCategoria(itens, '2026', 'Lazer').total).toBe(-0.3);
    expect(resumirAno([], '2026')).toMatchObject({ meses: [], categorias: [], gasto: { total: 0, media: 0 }, maisCaro: null });
  });
});

describe('ano e meses mostram os mesmos números', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => {
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
    localStorage.clear();
  });

  /** A regra de gasto escrita de outro jeito, em centavos, para não conferir a conta com ela mesma. */
  function gastoEsperado(itens: Transacao[]): number {
    return [...new Set(itens.map((item) => item.categoria))].reduce((soma, categoria) => {
      const valores = itens.filter((item) => item.categoria === categoria).map((item) => centavos(item.valor));
      const maiorCompra = Math.max(0, ...valores.map((valor) => -valor));
      return soma + Math.max(0, -valores.filter((valor) => valor <= maiorCompra).reduce((total, valor) => total + valor, 0));
    }, 0);
  }

  function mexer(app: App, semente: number): void {
    const sorteio = sortear(semente);
    const linhas = Array.from({ length: 10 + sorteio.ate(25) }, (_, numero) => {
      const mes = sorteio.um(['2025-11', '2025-12', '2026-01', '2026-02', '2026-04', '2026-12']);
      const valor = ((sorteio.ate(3) ? -1 : 1) * (1 + sorteio.ate(90_000))) / 100;
      return `${mes}-${sorteio.um(['01', '15', '28'])},${sorteio.um(['Uber', 'Mercado', 'Farmacia', 'Salario', 'Pix'])} ${numero},${valor.toFixed(2)}`;
    });
    importar(app, `data,descricao,valor\n${linhas.join('\n')}`);
    for (let passo = 0; passo < 8; passo++) {
      const alvo = sorteio.um(lista(app));
      const nomes = app['categorias']().map((categoria) => categoria.nome);
      const total = centavos(alvo.valor);
      const acao = sorteio.ate(5);
      if (acao < 2 && Math.abs(total) > 3) {
        const primeira = Math.trunc(total / 3);
        app.confirmarDivisao(
          alvo.id,
          [primeira, total - primeira].map((valor, parte) => ({ id: `${passo}-${parte}`, categoria: sorteio.um(nomes), valor: valor / 100 })),
        );
      } else if (acao === 2) {
        app.renomearCategoria(sorteio.um(app['categorias']()).id, `Categoria ${passo}`);
      } else if (acao === 3) {
        app.desfazerUltimaAcao();
      } else {
        app.corrigirCategoria(alvo.id, sorteio.um(nomes));
      }
    }
  }

  it('em sequências sorteadas, cada mês do ano é igual ao resumo, ao gráfico e à impressão daquele mês', () => {
    const falhas: string[] = [];
    let mesesConferidos = 0;
    for (let semente = 1; semente <= 80; semente++) {
      localStorage.clear();
      const app = abrir();
      mexer(app, semente);
      const expandidas = app['transacoesExpandidas']();
      const conferir = (onde: string, valor: number, esperado: number) => {
        if (centavos(valor) !== centavos(esperado)) {
          falhas.push(`${semente} ${onde}: ${valor} em vez de ${esperado}`);
        }
      };
      const vistos: string[] = [];
      for (const ano of anosComTransacoes(expandidas)) {
        const resumo = resumirAno(expandidas, ano);
        const soma = new Map<string, number>();
        let [gasto, saldo] = [0, 0];
        for (const [indice, mes] of resumo.meses.entries()) {
          if (!app['mesesDisponiveis']().includes(mes)) {
            expect(resumo.gasto.valores[indice]).toBeNull();
            continue;
          }
          vistos.push(mes);
          mesesConferidos++;
          app.atualizarMesResumo(mes);
          app.atualizarFiltroMes(mes);
          const doMes = new Map(resumo.categorias.map((linha) => [linha.categoria, linha.valores[indice]!]));
          for (const [nome, itens] of [['impressão', app['categoriasMesResumo']()], ['resumo', app['resumoCategoriasRecorte']()]] as const) {
            const naTela = new Map(itens.map((item) => [item.categoria, item.valor]));
            doMes.forEach((valor, categoria) => conferir(`${mes} ${nome} ${categoria}`, valor, naTela.get(categoria) ?? 0));
            expect([...naTela.keys()].filter((categoria) => !doMes.has(categoria))).toEqual([]);
          }
          conferir(`${mes} gasto`, resumo.gasto.valores[indice]!, app['progressoOrcamentoMesResumo']().gasto);
          conferir(`${mes} gasto, outra conta`, resumo.gasto.valores[indice]!, gastoEsperado(expandidas.filter((item) => item.data.startsWith(mes))) / 100);
          conferir(`${mes} saldo`, resumo.saldo.valores[indice]!, app['totalMesResumo']());
          app['categoriasMesResumo']().forEach(({ categoria, valor }) => soma.set(categoria, (soma.get(categoria) ?? 0) + centavos(valor)));
          gasto += centavos(app['progressoOrcamentoMesResumo']().gasto);
          saldo += centavos(app['totalMesResumo']());
        }
        resumo.categorias.forEach((linha) => conferir(`${ano} ${linha.categoria}`, linha.total, (soma.get(linha.categoria) ?? 0) / 100));
        conferir(`${ano} gasto`, resumo.gasto.total, gasto / 100);
        conferir(`${ano} saldo`, resumo.saldo.total, saldo / 100);
        conferir(`${ano} saldo pelas categorias`, resumo.categorias.reduce((total, linha) => total + centavos(linha.total), 0) / 100, saldo / 100);
      }
      expect(vistos.sort()).toEqual(app['mesesDisponiveis']());
    }
    expect(mesesConferidos).toBeGreaterThan(300);
    expect(falhas.slice(0, 5), `${falhas.length} diferenças`).toEqual([]);
  }, 240_000);
});

describe('tela do ano', () => {
  let fixture: ComponentFixture<ResumoAnoComponent>;
  const texto = (testid: string) =>
    (fixture.nativeElement as HTMLElement).querySelector(`[data-testid="${testid}"]`)?.textContent?.replace(/\s+/g, ' ').trim() ?? null;
  const cabecalhos = () =>
    [...(fixture.nativeElement as HTMLElement).querySelectorAll('thead th')].map((th) => th.textContent!.replace(/\s+/g, ' ').trim());
  const mostrar = (itens: Transacao[]) => {
    fixture = TestBed.createComponent(ResumoAnoComponent);
    fixture.componentRef.setInput('transacoes', itens);
    fixture.detectChanges();
  };

  afterEach(() => {
    usarTextos('pt', PT);
    TestBed.resetTestingModule();
    localStorage.clear();
  });

  it('diz a média, em quantos meses e o mês mais caro, nos dois idiomas', () => {
    mostrar([transacao('2026-01-05', 'Lazer', -100), transacao('2026-03-05', 'Lazer', -200)]);
    expect(texto('ano-frase')).toBe(
      'Média de R$ 150,00 por mês, contando só os 2 meses com transações. Mês mais caro: março, com R$ 200,00.',
    );
    expect(cabecalhos()).toEqual(['Categoria', 'jan', 'fev', 'mar mais caro', 'Total', 'Média']);
    usarTextos('en', EN);
    fixture.detectChanges();
    expect(texto('ano-frase')).toBe(
      'R$150.00 a month on average, counting only the 2 months with transactions. Highest month: March, at R$200.00.',
    );
    expect(cabecalhos()).toEqual(['Category', 'Jan', 'Feb', 'Mar highest', 'Total', 'Average']);
  });

  it('com um mês só, não mostra total, média nem mês mais caro repetindo o mesmo número', () => {
    mostrar([transacao('2026-03-05', 'Lazer', -100)]);
    expect(texto('ano-frase')).toContain('Só março de 2026 tem transações nesse ano.');
    expect(cabecalhos()).toEqual(['Categoria', 'mar']);
    expect(texto('lista-ano')).toBeNull();
    expect(texto('select-ano')).toBeNull();
  });

  it('abre no ano mais recente e troca de ano', () => {
    mostrar([transacao('2025-12-31', 'Lazer', -100), transacao('2026-01-01', 'Lazer', -7)]);
    expect(texto('ano-gasto')).toBe('R$ 7,00');
    const seletor = (fixture.nativeElement as HTMLElement).querySelector('[data-testid="select-ano"]') as HTMLInputElement;
    seletor.value = '2025';
    seletor.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(texto('ano-gasto')).toBe('R$ 100,00');
  });

  it('sem transações, convida a importar e volta', () => {
    mostrar([]);
    const voltou = vi.fn();
    fixture.componentInstance.fechar.subscribe(voltou);
    expect(texto('ano-vazio')).toContain('Importe o extrato');
    expect(texto('botao-imprimir-ano')).toBeNull();
    (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('[data-testid="botao-ano-importar"] .iu-btn')!.click();
    expect(voltou).toHaveBeenCalledOnce();
  });

  it('abre a partir de "Últimos meses", no lugar da tela principal, com as divididas em partes', async () => {
    localStorage.clear();
    const app = TestBed.createComponent(App);
    importar(app.componentInstance, 'data,descricao,valor\n2026-01-05,Mercado Exemplo,-100.00\n2026-02-05,Uber Exemplo,-40.00');
    const id = lista(app.componentInstance).find((item) => item.valor === -100)!.id;
    app.componentInstance.confirmarDivisao(id, [
      { id: 'a', categoria: 'Alimentação', valor: -60 },
      { id: 'b', categoria: 'Saúde', valor: -40 },
    ]);
    app.detectChanges();
    await app.whenStable();
    app.detectChanges();
    const raiz = app.nativeElement as HTMLElement;
    raiz.querySelector<HTMLElement>('[data-testid="botao-abrir-ano"] .iu-btn')!.click();
    app.detectChanges();
    const [bloco] = await app.getDeferBlocks();
    await bloco.render(DeferBlockState.Complete);
    expect(raiz.querySelector('[data-testid="painel-resumo"]')).toBeNull();
    const linhas = [...raiz.querySelectorAll('[data-testid="tabela-ano"] tbody tr')].map((tr) =>
      [...tr.children].map((celula) => celula.textContent!.trim()).join(' '),
    );
    expect(linhas[0]).toBe('Alimentação -60,00 0,00 -60,00 -30,00');
    expect(linhas.at(-2)).toBe('Gasto 100,00 40,00 140,00 70,00');
    raiz.querySelector<HTMLElement>('[data-testid="botao-voltar-ano"] .iu-btn')!.click();
    app.detectChanges();
    expect(raiz.querySelector('[data-testid="painel-resumo"]')).not.toBeNull();
  });
});
