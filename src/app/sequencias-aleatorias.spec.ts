import { EnvironmentInjector, Type, createComponent, createEnvironmentInjector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { App } from './app';
import { Transacao } from './models/transaction';
import { CategoriesService } from './services/categories.service';
import { CategorizerService } from './services/categorizer.service';
import { MetasService } from './services/metas.service';
import { OrcamentoService } from './services/orcamento.service';
import { PersistenceService } from './services/persistence.service';
import { RecorrenciaService } from './services/recorrencia.service';
import { RulesService } from './services/rules.service';
import { UndoService } from './services/undo.service';
import { Sorteio, sortear } from './testes/sorteio';

/**
 * Sequências sorteadas de ações do usuário (semente fixa: a falha se repete) contra o que tem de
 * valer sempre: desfazer tudo volta ao começo, o saldo só muda ao importar e nada aponta para uma
 * categoria que não existe.
 */
const SEQUENCIAS = 120;
/** Em ms: são centenas de apps por teste, e a máquina pode estar ocupada. */
const TEMPO_LIMITE = 120_000;
const PREFIXO = 'categorizador-transacoes:';
const DOMINIOS = ['transacoes', 'regras', 'nomes-antigos', 'categorias', 'metas'];
const COM_ESTADO: Type<unknown>[] = [
  PersistenceService,
  RulesService,
  CategoriesService,
  CategorizerService,
  MetasService,
  OrcamentoService,
  RecorrenciaService,
  UndoService,
];

let injetores: EnvironmentInjector[] = [];
let serie = 0;

/** Uma aba: o app com serviços próprios sobre o mesmo localStorage. */
function abrirAba(): App {
  const injetor = createEnvironmentInjector(
    COM_ESTADO.map((servico) => ({ provide: servico, useClass: servico })),
    TestBed.inject(EnvironmentInjector),
  );
  injetores.push(injetor);
  return createComponent(App, { environmentInjector: injetor }).instance;
}

function fecharAbas(): void {
  injetores.forEach((injetor) => injetor.destroy());
  injetores = [];
}

function avisarAbas(): void {
  for (const dominio of DOMINIOS) {
    window.dispatchEvent(new StorageEvent('storage', { key: PREFIXO + dominio, storageArea: localStorage }));
  }
}

const centavos = (valor: number) => Math.round(valor * 100);
const saldo = (lista: Transacao[]) => lista.reduce((soma, item) => soma + centavos(item.valor), 0);

/** O que o usuário vê. Etiquetas e nota vazias equivalem a não ter. */
function foto(app: App) {
  const dados = { transacoes: app['transacoes'](), regras: app['regras'](), categorias: app['categorias'](), metas: app['metas']() };
  return JSON.parse(JSON.stringify(dados).replace(/,"(etiquetas|nota)":(\[\]|"")/g, '')) as typeof dados;
}

function importar(app: App, sorteio: Sorteio): { soma: number; quantidade: number } {
  const linhas = Array.from({ length: 1 + sorteio.ate(3) }, () => ({
    data: `2026-0${1 + sorteio.ate(6)}-${10 + sorteio.ate(18)}`,
    descricao: `${sorteio.um(['Uber', 'Mercado', 'Farmacia', 'Cinema', 'Loja'])} ${++serie}`,
    valor: (sorteio.ate(3) ? -1 : 1) * (1 + sorteio.ate(99999)),
  }));
  app.importarCsv(['data,descricao,valor', ...linhas.map((l) => `${l.data},${l.descricao},${(l.valor / 100).toFixed(2)}`)].join('\n'));
  return { soma: linhas.reduce((soma, linha) => soma + linha.valor, 0), quantidade: linhas.length };
}

/** Uma ação desfazível qualquer; devolve o nome dela para a mensagem de erro. */
function agir(app: App, sorteio: Sorteio): string {
  const transacao = sorteio.um(app['transacoes']());
  const ativas = app['categorias']().filter((item) => !item.arquivada);
  const categoria = sorteio.um(ativas);
  const regras = app['regras']();
  const acoes: Record<string, () => void> = {
    corrigir: () => app.corrigirCategoria(transacao.id, categoria.nome),
    dividir: () => {
      const total = centavos(transacao.valor);
      if (Math.abs(total) > 2) {
        const primeira = Math.sign(total) * (1 + sorteio.ate(Math.abs(total) - 1));
        const partes = [primeira, total - primeira].map((valor) => ({ id: `p${++serie}`, categoria: sorteio.um(ativas).nome, valor: valor / 100 }));
        app.confirmarDivisao(transacao.id, partes);
      }
    },
    juntarPartes: () => app.reverterDivisao(transacao.id),
    renomear: () => app.renomearCategoria(categoria.id, `Categoria ${++serie}`),
    renomearParaPadrao: () => app.renomearCategoria(categoria.id, sorteio.um(['Transporte', 'Lazer', 'Outros'])),
    arquivar: () => ativas.length > 3 && app.arquivarCategoria(categoria.id),
    etiquetar: () => app.adicionarEtiqueta(transacao.id, `e${sorteio.ate(5)}`),
    tirarEtiqueta: () => transacao.etiquetas?.length && app.removerEtiquetaDaTransacao(transacao.id, sorteio.um(transacao.etiquetas)),
    renomearEtiqueta: () => app.renomearEtiquetaGlobal({ antiga: `e${sorteio.ate(5)}`, nova: `e${sorteio.ate(5)}` }),
    anotar: () => app.atualizarNota(transacao.id, sorteio.um(['', 'abc', `n${++serie}`])),
    editarRegra: () => regras.length && app.atualizarCategoriaRegra(sorteio.um(regras).id, categoria.nome),
    apagarRegra: () => regras.length && app.confirmarRemoverRegra(sorteio.um(regras).id),
    aceitarOferta: () => app['aceitarOfertaRegra'](),
  };
  const nome = sorteio.um(Object.keys(acoes));
  acoes[nome]();
  return nome;
}

function inexistentes({ transacoes, regras, categorias, metas }: ReturnType<typeof foto>): string[] {
  const nomes = new Set(categorias.map((item) => item.nome));
  const usados = [...transacoes.flatMap((item) => [item, ...(item.partes ?? [])]), ...regras].map((item) => item.categoria);
  return [...usados, ...Object.keys(metas)].filter((nome) => !nomes.has(nome));
}

/** O mesmo que `foto`, mas do que está gravado. */
function disco(padrao: App): ReturnType<typeof foto> {
  const ler = (dominio: string) => JSON.parse(localStorage.getItem(PREFIXO + dominio) ?? 'null')?.dados;
  return {
    transacoes: ler('transacoes') ?? [],
    regras: ler('regras') ?? [],
    categorias: ler('categorias') ?? foto(padrao).categorias,
    metas: ler('metas') ?? {},
  };
}

/** Toda falha começa pelo número da semente. */
const resumo = (falhas: string[]) => `${new Set(falhas.map((falha) => parseInt(falha, 10))).size} de ${SEQUENCIAS} sequências falharam`;

beforeEach(() => {
  localStorage.clear();
  serie = 0;
});
afterEach(() => {
  fecharAbas();
  TestBed.resetTestingModule();
  localStorage.clear();
});

describe('Sequências aleatórias', () => {
  for (const comOutraAba of [false, true]) {
    it(`desfazer tudo volta ao começo (${comOutraAba ? 'com outra aba aberta' : 'uma aba'})`, () => {
      const falhas: string[] = [];
      for (let semente = 1; semente <= SEQUENCIAS; semente++) {
        localStorage.clear();
        const sorteio = sortear(semente);
        const app = abrirAba();
        importar(app, sorteio);
        importar(app, sorteio);
        app.atualizarMeta('Saúde', '10');
        const outra = comOutraAba ? abrirAba() : null;
        const antes = foto(app);
        const doComeco = new Set(antes.transacoes.map((item) => item.id));
        let total = antes.transacoes.length;
        const passos: string[] = [];
        const conferir = () => {
          if (outra) {
            avisarAbas();
          }
          for (const estado of [foto(app), disco(app), ...(outra ? [foto(outra)] : [])]) {
            const nomes = inexistentes(estado);
            if (nomes.length > 0) {
              falhas.push(`${semente}: ${passos.join(',')} deixou ${nomes}`);
            }
          }
        };

        while (app['undoService'].pilha().length < 3 + (semente % 15)) {
          if (sorteio.ate(6) === 0) {
            total += importar(app, sorteio).quantidade;
            passos.push('importar');
          } else {
            passos.push(agir(app, sorteio));
          }
          conferir();
        }
        while (app['podeDesfazer']()) {
          app.desfazerUltimaAcao();
          passos.push('desfazer');
          conferir();
        }

        // Importar não se desfaz: o que entrou no meio fica, e todo o resto volta.
        for (const aba of outra ? [app, outra] : [app]) {
          const depois = foto(aba);
          const quantidade = depois.transacoes.length;
          depois.transacoes = depois.transacoes.filter((item) => doComeco.has(item.id));
          if (quantidade !== total || JSON.stringify(depois) !== JSON.stringify(antes)) {
            falhas.push(`${semente}: ${passos.join(',')}\n  ${JSON.stringify(antes)}\n  ${JSON.stringify(depois)}`);
          }
        }
        fecharAbas();
      }
      expect(falhas.slice(0, 3), resumo(falhas)).toEqual([]);
    }, TEMPO_LIMITE);
  }

  for (const comAviso of [true, false]) {
    it(`duas abas mexendo e desfazendo: saldo certo, nenhuma categoria inexistente (${comAviso ? 'com' : 'sem'} aviso imediato)`, () => {
      const falhas: string[] = [];
      for (let semente = 1; semente <= SEQUENCIAS; semente++) {
        localStorage.clear();
        const sorteio = sortear(1000 + semente);
        const abas = [abrirAba(), abrirAba()];
        let { soma, quantidade } = importar(abas[0], sorteio);
        avisarAbas();
        const passos: string[] = [];
        const conferir = (estado: ReturnType<typeof foto>, onde: string) => {
          const nomes = inexistentes(estado);
          if (nomes.length > 0 || estado.transacoes.length !== quantidade || saldo(estado.transacoes) !== soma) {
            falhas.push(`${semente} (${onde}): ${passos.join(',')}; inexistentes: ${nomes}`);
          }
        };
        const passo = (nome: string) => {
          passos.push(nome);
          if (comAviso) {
            avisarAbas();
            abas.forEach((aba, indice) => conferir(foto(aba), `aba ${indice}`));
          }
          conferir(disco(abas[0]), 'disco');
        };

        for (let i = 0; i < 25; i++) {
          const indice = sorteio.ate(2);
          const app = abas[indice];
          const sorte = sorteio.ate(10);
          if (sorte < 2) {
            const novas = importar(app, sorteio);
            soma += novas.soma;
            quantidade += novas.quantidade;
            passo(`${indice}:importar`);
          } else if (sorte < 5) {
            app.desfazerUltimaAcao();
            passo(`${indice}:desfazer`);
          } else {
            passo(`${indice}:${agir(app, sorteio)}`);
          }
        }
        while (abas.some((aba) => aba['podeDesfazer']())) {
          abas.forEach((aba) => aba.desfazerUltimaAcao());
          passo('desfazer nas duas');
        }

        document.dispatchEvent(new Event('visibilitychange'));
        conferir(foto(abas[0]), 'fim');
        if (JSON.stringify(foto(abas[0])) !== JSON.stringify(foto(abas[1]))) {
          falhas.push(`${semente}: as abas terminaram diferentes: ${passos.join(',')}\n  ${JSON.stringify(foto(abas[0]))}\n  ${JSON.stringify(foto(abas[1]))}`);
        }
        fecharAbas();
      }
      expect(falhas.slice(0, 3), resumo(falhas)).toEqual([]);
    }, TEMPO_LIMITE);
  }
});
