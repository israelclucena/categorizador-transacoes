import { ComponentFixture, TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { App } from '../app';
import { Importacao } from '../models/importacao';
import { Transacao } from '../models/transaction';
import { montarHistorico } from '../services/importacoes.service';
import { ImportarLoteService } from '../services/importar-lote.service';
import { PREFIXO, abrirAba, avisarAbas, fecharAbas } from '../testes/abas';
import { abrir, achar, baixarCopia, importar, lista, ofx, outroNavegador, restaurarCopia, saldo } from '../testes/navegador';
import { ARMAZENAMENTO_PRIMEIRA_VERSAO } from '../testes/primeira-versao';
import { sortear } from '../testes/sorteio';

const NOVEMBRO = 'data,descricao,valor\n2026-11-02,Uber Trip,-20.00\n2026-11-20,Mercado Central,-100.00\n2026-11-25,Farmacia Boa,-30.00';
/** Começa em 15/11: as duas últimas de novembro vêm de novo. */
const SOBREPOSTO = 'data,descricao,valor\n2026-11-20,Mercado Central,-100.00\n2026-11-25,Farmacia Boa,-30.00\n2026-12-03,Cinema Exemplo,-40.00';
const DEZEMBRO = 'data,descricao,valor\n2026-12-05,Padaria Sol,-8.00\n2026-12-06,Aluguel,-900.00';

const importarComo = (app: App, nome: string, csv: string) => app.importarCsv(csv, true, false, nome);
const itens = (app: App) => app['historico']().itens;
const item = (app: App, nome: string) => itens(app).find(({ arquivo }) => arquivo === nome)!;
const descricoes = (app: App) => lista(app).map(({ descricao }) => descricao);
const dividir = (app: App, descricao: string) => {
  const { id, valor } = achar(app, descricao);
  app.confirmarDivisao(id, [
    { id: `${id}-a`, categoria: 'Lazer', valor: valor / 4 },
    { id: `${id}-b`, categoria: 'Saúde', valor: (valor * 3) / 4 },
  ]);
};
const semOrigem = (transacoes: Transacao[]) => transacoes.map((transacao) => ({ ...transacao, importacao: undefined }));
const gravar = (dominio: string, dados: unknown) => localStorage.setItem(PREFIXO + dominio, JSON.stringify({ versao: 1, semAspas: true, dados }));

beforeEach(() => localStorage.clear());
afterEach(() => {
  fecharAbas();
  vi.restoreAllMocks();
  TestBed.resetTestingModule();
  localStorage.clear();
});

describe('histórico de importações: registro', () => {
  it('cada importação guarda arquivo, hora, quantas entraram e quantas foram puladas, também depois de recarregar', () => {
    const app = abrir();
    importarComo(app, 'novembro.csv', NOVEMBRO);
    importarComo(app, 'sobreposto.csv', SOBREPOSTO);

    for (const aberto of [app, abrir()]) {
      expect(itens(aberto).map(({ arquivo, quantidade, puladas, alteradas }) => [arquivo, quantidade, puladas, alteradas])).toEqual([
        ['sobreposto.csv', 1, 2, 0],
        ['novembro.csv', 3, 0, 0],
      ]);
      expect(Math.abs(Date.parse(itens(aberto)[0].momento) - Date.now())).toBeLessThan(60_000);
      expect(aberto['historico']().semRegistro).toBe(0);
    }
  });

  it('a prévia leva o nome do arquivo, em CSV e em OFX', async () => {
    const app = abrir();
    const conteudos = { 'extrato.csv': NOVEMBRO, 'extrato.ofx': ofx(['20261230', '-5.00', 'F1', 'Livraria']) };
    for (const [name, texto] of Object.entries(conteudos)) {
      const arquivo = { name, arrayBuffer: async () => new TextEncoder().encode(texto).buffer };
      await app.onArquivoSelecionado({ target: { files: [arquivo], value: '' } } as unknown as Event);
      app.confirmarImportacao();
    }
    expect(itens(app).map(({ arquivo }) => arquivo)).toEqual(['extrato.ofx', 'extrato.csv']);
  });

  it('vários arquivos de uma vez: cada um se desfaz separado, mesmo com nomes iguais', () => {
    const app = abrir();
    const lote = TestBed.inject(ImportarLoteService);
    const primeiro = lote.processarArquivo('extrato.csv', NOVEMBRO, [], []).linhasNovas;
    const segundo = lote.processarArquivo('extrato.csv', SOBREPOSTO, [], primeiro).linhasNovas;
    app.confirmarLoteImportacao([...primeiro, ...segundo]);

    expect(itens(app).map(({ quantidade, puladas }) => [quantidade, puladas])).toEqual([
      [1, 2],
      [3, 0],
    ]);
    app.desfazerImportacao(itens(app)[0]);
    expect(descricoes(app)).toEqual(['Uber Trip', 'Mercado Central', 'Farmacia Boa']);
  });

  it('arquivo em que tudo já estava na lista aparece, avisa ao desfazer o primeiro e sai do histórico sozinho', () => {
    const app = abrir();
    importarComo(app, 'a.csv', NOVEMBRO);
    importarComo(app, 'b.csv', NOVEMBRO);
    const antes = app['historico']();
    expect(antes.itens.map(({ arquivo, quantidade, puladas, puladasDepois }) => [arquivo, quantidade, puladas, puladasDepois])).toEqual([
      ['b.csv', 0, 3, false],
      ['a.csv', 3, 0, true],
    ]);
    app.desfazerImportacao(item(app, 'b.csv'));
    expect(lista(app)).toHaveLength(3);
    expect(itens(app).map(({ arquivo, puladasDepois }) => [arquivo, puladasDepois])).toEqual([['a.csv', false]]);
    app.desfazerUltimaAcao();
    expect(app['historico']()).toEqual(antes);
    app.desfazerImportacao(item(app, 'a.csv'));
    expect(itens(app)).toEqual([]);
  });

  it('só avisa que havia repetidas nas importações que o outro arquivo trazia de novo', () => {
    const app = abrir();
    importarComo(app, 'dezembro.csv', DEZEMBRO);
    importarComo(app, 'novembro.csv', NOVEMBRO);
    importarComo(app, 'sobreposto.csv', SOBREPOSTO);
    expect(['dezembro.csv', 'novembro.csv', 'sobreposto.csv'].map((nome) => item(app, nome).puladasDepois)).toEqual([false, true, false]);
  });

  it('dado da primeira versão abre sem perda e conta como "antes do histórico"', () => {
    Object.entries(ARMAZENAMENTO_PRIMEIRA_VERSAO).forEach(([chave, valor]) => localStorage.setItem(chave, valor));
    const app = abrir();
    expect(lista(app)).toHaveLength(6);
    expect(app['historico']()).toEqual({ itens: [], semRegistro: 6 });
    expect(app['avisoArmazenamento']()).toBeNull();

    const antes = saldo(app);
    importarComo(app, 'dezembro.csv', DEZEMBRO);
    app.desfazerImportacao(item(app, 'dezembro.csv'));
    expect(lista(app)).toHaveLength(6);
    expect(saldo(app)).toBe(antes);
  });

  it('registro ilegível não derruba transação nenhuma', () => {
    const app = abrir();
    importarComo(app, 'a.csv', NOVEMBRO);
    for (const ruim of [[{ id: 1 }], [{ ...itens(app)[0], momento: 'ontem' }], 'x', null]) {
      gravar('importacoes', ruim);
      const reaberto = abrir();
      expect(lista(reaberto)).toHaveLength(3);
      expect(reaberto['historico']()).toEqual({ itens: [], semRegistro: 3 });
    }
  });

  it('a ordem é a da hora, mesmo quando duas abas ou aparelhos gravaram fora de ordem', () => {
    const registro = (id: string, momento: string, puladas = 0): Importacao => ({ id, momento, arquivo: id, puladas });
    const transacao = (importacao: string) => ({ importacao, categoriaCorrigida: false }) as Transacao;
    const { itens: ordenados } = montarHistorico(
      [registro('b', '2026-02-01T10:00:00.000Z', 1), registro('c', '2026-03-01T10:00:00.000Z'), registro('a', '2026-01-01T10:00:00.000Z')],
      ['a', 'b', 'c'].map(transacao),
    );
    expect(ordenados.map(({ id, puladasDepois }) => [id, puladasDepois])).toEqual([
      ['c', false],
      ['b', false],
      ['a', true],
    ]);
  });
});

describe('desfazer uma importação', () => {
  it('tira só as transações dela, e recarregar mantém', () => {
    const app = abrir();
    importarComo(app, 'novembro.csv', NOVEMBRO);
    importarComo(app, 'dezembro.csv', DEZEMBRO);
    app.desfazerImportacao(item(app, 'novembro.csv'));

    for (const aberto of [app, abrir()]) {
      expect(descricoes(aberto)).toEqual(['Padaria Sol', 'Aluguel']);
      expect(saldo(aberto)).toBe(-908);
      expect(itens(aberto).map(({ arquivo }) => arquivo)).toEqual(['dezembro.csv']);
    }
  });

  it('importar o mesmo arquivo de novo depois de desfazer traz tudo, sem repetidas nem parecidas', () => {
    for (const conteudo of [NOVEMBRO, ofx(['20261102', '-20.00', 'F1', 'Uber'], ['20261103', '-9.00', 'F2', 'Padaria'])]) {
      const app = outroNavegador();
      importar(app, conteudo);
      dividir(app, descricoes(app)[0]);
      const antes = saldo(app);
      app.desfazerImportacao(itens(app)[0]);
      expect(lista(app)).toEqual([]);
      expect(importar(app, conteudo)).toMatchObject({ repetidas: 0, parecidas: 0 });
      expect(saldo(app)).toBe(antes);
      expect(itens(app)).toHaveLength(1);
    }
  });

  it('o que uma importação mais recente pulou volta ao importá-la de novo', () => {
    const app = abrir();
    importarComo(app, 'novembro.csv', NOVEMBRO);
    importarComo(app, 'sobreposto.csv', SOBREPOSTO);
    expect(item(app, 'novembro.csv').puladasDepois).toBe(true);
    app.desfazerImportacao(item(app, 'novembro.csv'));
    expect(descricoes(app)).toEqual(['Cinema Exemplo']);
    importarComo(app, 'sobreposto.csv', SOBREPOSTO);
    expect(descricoes(app).sort()).toEqual(['Cinema Exemplo', 'Farmacia Boa', 'Mercado Central']);
  });

  it('corrigida, dividida, etiquetada e anotada contam como alteradas', () => {
    const app = abrir();
    importarComo(app, 'novembro.csv', NOVEMBRO);
    importarComo(app, 'dezembro.csv', DEZEMBRO);
    app.corrigirCategoria(achar(app, 'Uber Trip').id, 'Lazer');
    dividir(app, 'Mercado Central');
    app.adicionarEtiqueta(achar(app, 'Farmacia Boa').id, 'viagem');
    app.atualizarNota(achar(app, 'Aluguel').id, 'dividir com a Ana');
    expect([item(app, 'novembro.csv').alteradas, item(app, 'dezembro.csv').alteradas]).toEqual([3, 1]);
    app.removerEtiquetaDaTransacao(achar(app, 'Farmacia Boa').id, 'viagem');
    expect(item(app, 'novembro.csv').alteradas).toBe(2);
  });

  it('transação dividida sai inteira, com as partes', () => {
    const app = abrir();
    importarComo(app, 'novembro.csv', NOVEMBRO);
    importarComo(app, 'dezembro.csv', DEZEMBRO);
    dividir(app, 'Mercado Central');
    app.abrirDivisao(achar(app, 'Mercado Central').id);
    app.desfazerImportacao(item(app, 'novembro.csv'));
    expect(app['transacoesExpandidas']().map(({ descricao }) => descricao)).toEqual(['Padaria Sol', 'Aluguel']);
    expect(app['transacaoEmDivisao']()).toBeNull();
  });

  it('mês e etiqueta que só existiam nela saem do filtro, também ao recarregar', () => {
    const app = abrir();
    importarComo(app, 'novembro.csv', NOVEMBRO);
    importarComo(app, 'dezembro.csv', DEZEMBRO);
    app.adicionarEtiqueta(achar(app, 'Uber Trip').id, 'viagem');
    app.atualizarFiltroMes('2026-11');
    app.atualizarFiltroEtiqueta({ etiqueta: 'viagem', selecionada: true });
    app.desfazerImportacao(item(app, 'novembro.csv'));
    expect(app['transacoesFiltradas']()).toHaveLength(2);
    expect(app['existemFiltrosAtivos']()).toBe(false);
    expect(abrir()['transacoesFiltradas']()).toHaveLength(2);
  });

  it('com um arquivo aberto esperando confirmação, não desfaz', () => {
    const app = abrir();
    importarComo(app, 'novembro.csv', NOVEMBRO);
    app.prepararImportacao(SOBREPOSTO, 'sobreposto.csv');
    app.desfazerImportacao(itens(app)[0]);
    expect(lista(app)).toHaveLength(3);
    app.cancelarImportacao();
    app.desfazerImportacao(itens(app)[0]);
    expect(lista(app)).toHaveLength(0);
  });

  it('"Apagar tudo" leva o histórico, e Ctrl+Z não traz a importação desfeita de volta', () => {
    const app = abrir();
    importarComo(app, 'novembro.csv', NOVEMBRO);
    importarComo(app, 'dezembro.csv', DEZEMBRO);
    app.desfazerImportacao(item(app, 'novembro.csv'));
    app.apagarTudo();
    app.desfazerUltimaAcao();
    for (const aberto of [app, abrir()]) {
      expect(lista(aberto)).toEqual([]);
      expect(aberto['importacoes']()).toEqual([]);
    }
    expect(Object.keys(localStorage).filter((chave) => chave.includes('importacoes'))).toEqual([]);
    importarComo(app, 'novembro.csv', NOVEMBRO);
    expect(itens(app)).toHaveLength(1);
  });
});

describe('Ctrl+Z depois de desfazer uma importação', () => {
  it('devolve transações, correções, ordem e registro; o Ctrl+Z seguinte desfaz a correção de antes', () => {
    const app = abrir();
    importarComo(app, 'novembro.csv', NOVEMBRO);
    importarComo(app, 'dezembro.csv', DEZEMBRO);
    dividir(app, 'Mercado Central');
    app.adicionarEtiqueta(achar(app, 'Uber Trip').id, 'viagem');
    const [antes, historico] = [lista(app), itens(app)];

    app.desfazerImportacao(item(app, 'novembro.csv'));
    app.desfazerUltimaAcao();
    expect(lista(app)).toEqual(antes);
    expect(itens(app)).toEqual(historico);
    expect(lista(abrir())).toEqual(JSON.parse(JSON.stringify(antes)));

    app.desfazerUltimaAcao();
    expect(achar(app, 'Uber Trip').etiquetas ?? []).toEqual([]);
    expect(achar(app, 'Mercado Central').partes).toHaveLength(2);
  });

  it('o que mudou no meio-tempo fica: a importação nova continua, na ordem', () => {
    const app = abrir();
    importarComo(app, 'novembro.csv', NOVEMBRO);
    importarComo(app, 'dezembro.csv', DEZEMBRO);
    app.desfazerImportacao(item(app, 'novembro.csv'));
    importarComo(app, 'janeiro.csv', 'data,descricao,valor\n2027-01-02,Livraria,-10.00');
    app['undoService'].pilha().at(-1)!.restaurar();
    expect(descricoes(app)).toEqual(['Uber Trip', 'Mercado Central', 'Farmacia Boa', 'Padaria Sol', 'Aluguel', 'Livraria']);
  });

  it('categoria renomeada no meio-tempo: a transação volta com o nome de hoje', () => {
    const app = abrir();
    importarComo(app, 'novembro.csv', NOVEMBRO);
    dividir(app, 'Mercado Central');
    app.desfazerImportacao(itens(app)[0]);
    const devolver = app['undoService'].pilha().at(-1)!;
    app.renomearCategoria('Transporte', 'Mobilidade');
    app.renomearCategoria('Lazer', 'Transporte');
    devolver.restaurar();
    expect(achar(app, 'Uber Trip').categoria).toBe('Mobilidade');
    expect(achar(app, 'Mercado Central').partes!.map(({ categoria }) => categoria)).toEqual(['Transporte', 'Saúde']);
  });

  it('se o arquivo já foi importado de novo, não entra em dobro', () => {
    const extrato = (sufixo: string) => ofx(['20261102', '-20.00', `A${sufixo}`, 'Uber'], ['20261103', '-9.00', `B${sufixo}`, 'Padaria']);
    // O segundo é o caso do banco que troca os identificadores a cada download.
    for (const [antes, depois] of [
      [NOVEMBRO, NOVEMBRO],
      [extrato('1'), extrato('2')],
    ]) {
      const app = outroNavegador();
      importar(app, antes);
      const total = lista(app).length;
      app.desfazerImportacao(itens(app)[0]);
      importar(app, depois);
      app.desfazerUltimaAcao();
      expect(lista(app)).toHaveLength(total);
      expect(itens(app)).toHaveLength(1);
      expect(app['anuncio']()).toContain('nada a desfazer');
    }
  });

  it('compra igual importada de propósito ("importar todas") volta, mesmo havendo outra igual na lista', () => {
    const app = abrir();
    importarComo(app, 'a.csv', NOVEMBRO);
    app.importarCsv(NOVEMBRO, false, false, 'b.csv');
    app.desfazerImportacao(item(app, 'b.csv'));
    expect(lista(app)).toHaveLength(3);
    app.desfazerUltimaAcao();
    expect(lista(app)).toHaveLength(6);
  });
});

describe('desfazer importação com duas abas', () => {
  it('a outra aba acompanha, larga o mês filtrado que sumiu, e o Ctrl+Z dela não traz nada de volta', () => {
    const esta = abrirAba();
    importarComo(esta, 'novembro.csv', NOVEMBRO);
    importarComo(esta, 'dezembro.csv', DEZEMBRO);
    const outra = abrirAba();
    outra.adicionarEtiqueta(achar(outra, 'Uber Trip').id, 'viagem');
    outra.atualizarFiltroMes('2026-11');
    avisarAbas();

    esta.desfazerImportacao(item(esta, 'novembro.csv'));
    avisarAbas();
    expect(descricoes(outra)).toEqual(['Padaria Sol', 'Aluguel']);
    expect(itens(outra)).toHaveLength(1);
    expect(outra['transacoesFiltradas']()).toHaveLength(2);
    outra.desfazerUltimaAcao();
    avisarAbas();
    expect(descricoes(outra)).toEqual(['Padaria Sol', 'Aluguel']);
    expect(lista(esta)).toEqual(lista(outra));
  });

  it('sem aviso do navegador: vê a alteração da outra aba, não desfaz e mostra a contagem nova', () => {
    const esta = abrirAba();
    importarComo(esta, 'novembro.csv', NOVEMBRO);
    const outra = abrirAba();
    outra.atualizarNota(achar(outra, 'Uber Trip').id, 'aeroporto');

    const mostrado = itens(esta)[0];
    expect(mostrado.alteradas).toBe(0);
    esta.desfazerImportacao(mostrado);
    expect(lista(esta)).toHaveLength(3);
    expect(itens(esta)[0].alteradas).toBe(1);
    esta.desfazerImportacao(itens(esta)[0]);
    expect(lista(esta)).toHaveLength(0);
  });

  it('importação feita na outra aba, sem aviso, continua na lista e no histórico', () => {
    const esta = abrirAba();
    importarComo(esta, 'novembro.csv', NOVEMBRO);
    const outra = abrirAba();
    importarComo(outra, 'dezembro.csv', DEZEMBRO);
    esta.desfazerImportacao(item(esta, 'novembro.csv'));
    fecharAbas();
    const depois = abrir();
    expect(descricoes(depois)).toEqual(['Padaria Sol', 'Aluguel']);
    expect(itens(depois).map(({ arquivo }) => arquivo)).toEqual(['dezembro.csv']);
  });

  it('sequências sorteadas nas duas abas: cada importação está inteira na lista ou inteira fora dela', () => {
    const falhas: string[] = [];
    for (let semente = 1; semente <= 80; semente++) {
      localStorage.clear();
      const sorteio = sortear(semente);
      const abas = [abrirAba(), abrirAba()];
      const tamanhos = new Map<string, number>();
      const passos: string[] = [];
      const importarNovo = (app: App) => {
        const nome = `${semente}-${tamanhos.size}`;
        const quantas = 1 + sorteio.ate(3);
        const linhas = Array.from({ length: quantas }, (_, i) => `2026-0${1 + sorteio.ate(6)}-1${i},${sorteio.um(['Uber', 'Loja'])} ${nome}-${i},-${1 + sorteio.ate(50)}.00`);
        importarComo(app, nome, ['data,descricao,valor', ...linhas].join('\n'));
        tamanhos.set(nome, quantas);
      };
      importarNovo(abas[0]);
      avisarAbas();
      for (let passo = 0; passo < 25; passo++) {
        const indice = sorteio.ate(2);
        const app = abas[indice];
        const transacao = lista(app).length ? sorteio.um(lista(app)) : null;
        const sorte = sorteio.ate(8);
        if (sorte < 2 || !transacao) {
          importarNovo(app);
          passos.push(`${indice}:importar`);
        } else if (sorte < 4 && itens(app).length) {
          app.desfazerImportacao(sorteio.um(itens(app)));
          passos.push(`${indice}:desfazerImportacao`);
        } else if (sorte < 6) {
          app.desfazerUltimaAcao();
          passos.push(`${indice}:ctrlZ`);
        } else {
          sorteio.um([
            () => app.corrigirCategoria(transacao.id, sorteio.um(['Lazer', 'Saúde'])),
            () => app.atualizarNota(transacao.id, `n${passo}`),
            () => app.renomearCategoria('Lazer', `Lazer ${passo}`),
          ])();
          passos.push(`${indice}:editar`);
        }
        if (sorteio.ate(2)) {
          avisarAbas();
        }
        const gravadas = JSON.parse(localStorage.getItem(PREFIXO + 'transacoes')!).dados as Transacao[];
        const registros = JSON.parse(localStorage.getItem(PREFIXO + 'importacoes')!).dados as Importacao[];
        const { itens: vistos, semRegistro } = montarHistorico(registros, gravadas);
        if (semRegistro > 0 || vistos.length !== registros.length || vistos.some(({ arquivo, quantidade }) => tamanhos.get(arquivo) !== quantidade)) {
          falhas.push(`${semente}: ${passos.join(',')}; ${JSON.stringify(vistos.map(({ arquivo, quantidade }) => [arquivo, quantidade]))} ${semRegistro}/${registros.length}`);
          break;
        }
      }
      fecharAbas();
    }
    expect(falhas.slice(0, 3), `${falhas.length} de 80`).toEqual([]);
  }, 120_000);
});

describe('histórico na cópia de segurança', () => {
  function comDuas(): App {
    const app = abrir();
    importarComo(app, 'novembro.csv', NOVEMBRO);
    importarComo(app, 'dezembro.csv', DEZEMBRO);
    dividir(app, 'Mercado Central');
    return app;
  }

  it.each(['substituir', 'juntar'] as const)('vai e volta (%s) em outro navegador, e lá a importação se desfaz', async (modo) => {
    const app = comDuas();
    const historico = app['historico']();
    const json = baixarCopia(app);
    const outro = outroNavegador();
    await restaurarCopia(outro, json, modo);
    expect(outro['historico']()).toEqual(historico);
    outro.desfazerImportacao(item(outro, 'novembro.csv'));
    expect(descricoes(abrir())).toEqual(['Padaria Sol', 'Aluguel']);
  });

  it('juntar depois de desfazer traz a importação de volta uma vez só', async () => {
    const app = comDuas();
    const json = baixarCopia(app);
    const total = saldo(app);
    app.desfazerImportacao(item(app, 'novembro.csv'));
    for (let vez = 0; vez < 2; vez++) {
      await restaurarCopia(app, json, 'juntar');
      expect(saldo(app)).toBe(total);
      expect(itens(app).map(({ quantidade }) => quantidade).sort()).toEqual([2, 3]);
    }
  });

  it('juntar com o mesmo extrato já importado aqui não duplica transação nem registro', async () => {
    const json = baixarCopia(comDuas());
    const outro = outroNavegador();
    importarComo(outro, 'meu-novembro.csv', NOVEMBRO);
    await restaurarCopia(outro, json, 'juntar');
    expect(itens(outro).map(({ arquivo, quantidade }) => [arquivo, quantidade]).sort()).toEqual([
      ['dezembro.csv', 2],
      ['meu-novembro.csv', 3],
    ]);
    outro.desfazerImportacao(item(outro, 'meu-novembro.csv'));
    expect(descricoes(outro)).toEqual(['Padaria Sol', 'Aluguel']);
  });

  it('cópia feita antes do histórico continua valendo, e o que ela traz fica sem importação', async () => {
    const app = comDuas();
    const { importacoes, ...antiga } = JSON.parse(baixarCopia(app));
    expect(importacoes).toHaveLength(2);
    antiga.transacoes = semOrigem(antiga.transacoes);
    const outro = outroNavegador();
    await restaurarCopia(outro, JSON.stringify(antiga), 'juntar');
    expect(outro['historico']()).toEqual({ itens: [], semRegistro: 5 });
    await restaurarCopia(app, JSON.stringify(antiga), 'substituir');
    expect(app['historico']()).toEqual({ itens: [], semRegistro: 5 });
  });

  it('histórico em formato errado: a cópia é recusada e nada muda', async () => {
    const app = comDuas();
    const ruim = { ...JSON.parse(baixarCopia(app)), importacoes: [{ id: 'x' }] };
    await restaurarCopia(app, JSON.stringify(ruim), 'substituir');
    expect(lista(app)).toHaveLength(5);
    expect(itens(app)).toHaveLength(2);
  });
});

describe('painel do histórico', () => {
  let fixture: ComponentFixture<App>;
  const painel = () => (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('app-historico-importacoes')!;
  const clicar = async (seletor: string) => {
    (painel().querySelector<HTMLElement>(`${seletor} .iu-btn`) ?? painel().querySelector<HTMLElement>(seletor)!).click();
    await fixture.whenStable();
    fixture.detectChanges();
  };

  beforeEach(async () => {
    fixture = TestBed.createComponent(App);
    document.body.append(fixture.nativeElement);
    fixture.detectChanges();
  });
  afterEach(() => fixture.nativeElement.remove());

  it('só existe com alguma transação, e começa recolhido', () => {
    expect(painel()).toBeNull();
    importarComo(fixture.componentInstance, 'novembro.csv', NOVEMBRO);
    fixture.detectChanges();
    expect(painel().querySelector('details')!.open).toBe(false);
    expect(painel().textContent).toContain('novembro.csv');
    expect(painel().textContent).toContain('3 transações entraram');
  });

  it('sem alteração, um clique desfaz e anuncia; o foco fica no título do painel', async () => {
    const app = fixture.componentInstance;
    importarComo(app, 'novembro.csv', NOVEMBRO);
    importarComo(app, 'dezembro.csv', DEZEMBRO);
    fixture.detectChanges();
    await clicar(`[data-testid="desfazer-importacao-${item(app, 'novembro.csv').id}"]`);
    expect(descricoes(app)).toEqual(['Padaria Sol', 'Aluguel']);
    expect(app['anuncio']()).toBe('Importação de novembro.csv desfeita: 3 transações saíram da lista. Ctrl+Z traz de volta.');
    expect(document.activeElement).toBe(painel().querySelector('summary'));
  });

  it('com alteração, pergunta com a contagem; cancelar não muda nada e confirmar desfaz', async () => {
    const app = fixture.componentInstance;
    importarComo(app, 'novembro.csv', NOVEMBRO);
    app.adicionarEtiqueta(achar(app, 'Uber Trip').id, 'viagem');
    dividir(app, 'Mercado Central');
    fixture.detectChanges();
    const botao = `[data-testid="desfazer-importacao-${itens(app)[0].id}"]`;

    await clicar(botao);
    const pergunta = painel().querySelector<HTMLElement>('[data-testid="confirmacao-desfazer-importacao"]')!;
    expect(pergunta.textContent).toContain('Você mexeu em 2 delas');
    expect(document.activeElement).toBe(pergunta);
    await clicar('[data-testid="botao-cancelar-desfazer-importacao"]');
    expect(lista(app)).toHaveLength(3);

    await clicar(botao);
    await clicar('[data-testid="botao-confirmar-desfazer-importacao"]');
    expect(lista(app)).toEqual([]);
    expect(painel()).toBeNull();

    // Trazida de volta, a importação não reaparece com a pergunta aberta.
    app.desfazerUltimaAcao();
    fixture.detectChanges();
    expect(painel().querySelector('[data-testid="confirmacao-desfazer-importacao"]')).toBeNull();
  });

  it('com uma importação aberta, os botões ficam desligados e o painel diz por quê', () => {
    const app = fixture.componentInstance;
    importarComo(app, 'novembro.csv', NOVEMBRO);
    app.prepararImportacao(DEZEMBRO, 'dezembro.csv');
    fixture.detectChanges();
    expect(painel().querySelector('[data-testid="historico-bloqueado"]')).not.toBeNull();
    expect(painel().querySelector<HTMLElement & { disabled: boolean }>('.historico-item .iu-btn')!.disabled).toBe(true);
  });
});
