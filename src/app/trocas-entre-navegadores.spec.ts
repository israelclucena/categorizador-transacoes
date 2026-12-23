import { TestBed } from '@angular/core/testing';
import { App } from './app';
import { ImportarLoteService, LinhaLoteNova } from './services/importar-lote.service';
import { abrir, baixarCopia, exportarCsv, importar, lista, restaurarCopia, saldo } from './testes/navegador';
import { Sorteio, sortear } from './testes/sorteio';

/**
 * Dois navegadores trocam extratos do banco, CSV exportado e cópia de segurança, em ordem sorteada, e às
 * vezes dividem ou renomeiam algo no meio. O que tem de valer sempre: o saldo de cada um é o das
 * transações do banco que já chegaram até ele, sem perder compra igual nem contar em dobro.
 */
const SEQUENCIAS = 40;
const PASSOS = 12;
/** Em ms: são centenas de apps por teste, e a máquina pode estar ocupada. */
const TEMPO_LIMITE = 300_000;

interface TransacaoDoBanco {
  data: string;
  nome: string;
  centavos: number;
  id: string;
}

interface Navegador {
  disco: Record<string, string>;
  recebeu: Set<TransacaoDoBanco>;
}

interface Opcoes {
  /** Trocar CSV exportado e cópia entre os navegadores, além dos extratos. */
  trocar: boolean;
  formatos: readonly Formato[];
  editar: boolean;
}

type Formato = 'csv-br' | 'csv-en' | 'csv-dc' | 'ofx';
const CSV = ['csv-br', 'csv-en', 'csv-dc'] as const;
const TODOS = [...CSV, 'ofx'] as const;

const entreAspas = (texto: string) => `"${texto.replace(/"/g, '""')}"`;
const emReais = (centavos: number) => (centavos / 100).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?=,))/g, '.');
const diaPrimeiro = (data: string) => data.split('-').reverse().join('/');
const dia = ({ data }: TransacaoDoBanco) => Number(data.slice(8));
const somar = (itens: Iterable<TransacaoDoBanco>) => [...itens].reduce((soma, item) => soma + item.centavos, 0);

function extrato(itens: TransacaoDoBanco[], formato: Formato): string {
  switch (formato) {
    case 'csv-br':
      return ['Data;Descrição;Valor', ...itens.map((t) => `${diaPrimeiro(t.data)};${entreAspas(t.nome)};${emReais(t.centavos)}`)].join('\n');
    case 'csv-en':
      return ['date,amount,description', ...itens.map((t) => `${t.data},${(t.centavos / 100).toFixed(2)},${entreAspas(t.nome)}`)].join('\n');
    case 'csv-dc':
      return [
        'Data;Histórico;Valor;D/C',
        ...itens.map((t) => `${diaPrimeiro(t.data)};${entreAspas(t.nome)};${emReais(Math.abs(t.centavos))};${t.centavos < 0 ? 'D' : 'C'}`),
      ].join('\n');
    case 'ofx': {
      const lancamentos = itens.map(
        (t) =>
          `<STMTTRN>\n<DTPOSTED>${t.data.replace(/-/g, '')}\n<TRNAMT>${(t.centavos / 100).toFixed(2)}\n<FITID>${t.id}\n<NAME>${t.nome}\n</STMTTRN>`,
      );
      return `<OFX>${lancamentos.join('\n')}</OFX>`;
    }
  }
}

/** Duas semanas de conta, com nomes que dão trabalho e compras iguais no mesmo dia. */
function sortearConta(sorteio: Sorteio): TransacaoDoBanco[] {
  const nomes = ['Uber', 'Mercado Bom', 'Padaria "Zé"', 'Cinema; sala 2', '=Loja', 'Farmacia'];
  const conta: TransacaoDoBanco[] = [];
  for (let numero = 10; numero < 24; numero++) {
    for (let faltam = sorteio.ate(4); faltam > 0; faltam--) {
      const data = `2026-03-${numero}`;
      const anterior = conta.at(-1);
      const repetir = anterior?.data === data && sorteio.ate(3) === 0;
      conta.push({
        data,
        nome: repetir ? anterior.nome : sorteio.um(nomes),
        centavos:
          repetir && sorteio.ate(2) ? anterior.centavos : (sorteio.ate(4) ? -1 : 1) * sorteio.um([1000, 2000, 3000, 1 + sorteio.ate(200_000)]),
        id: `N${conta.length}x${sorteio.ate(1e6)}`,
      });
    }
  }
  return conta;
}

function guardarDisco(): Record<string, string> {
  return Object.fromEntries(Object.keys(localStorage).map((chave) => [chave, localStorage.getItem(chave)!]));
}

function usar(navegador: Navegador): App {
  localStorage.clear();
  Object.entries(navegador.disco).forEach(([chave, valor]) => localStorage.setItem(chave, valor));
  return abrir();
}

let serie = 0;

function editar(app: App, sorteio: Sorteio): void {
  if (lista(app).length === 0) {
    return;
  }
  const transacao = sorteio.um(lista(app));
  const categoria = sorteio.um(app['categorias']());
  const acao = sorteio.ate(5);
  const total = Math.round(transacao.valor * 100);
  if (acao < 3 && Math.abs(total) > 100) {
    const primeira = Math.trunc(total / sorteio.um([2, 3]));
    const partes = [primeira, total - primeira].map((valor) => ({
      id: `parte${++serie}`,
      categoria: sorteio.um(app['categorias']()).nome,
      valor: valor / 100,
    }));
    app.confirmarDivisao(transacao.id, partes);
  } else if (acao === 3) {
    app.renomearCategoria(categoria.id, `Categoria ${++serie}`);
  } else {
    app.corrigirCategoria(transacao.id, categoria.nome);
  }
}

/** Devolve o que deu errado, ou null se o saldo bateu depois de cada passo. */
async function rodar(semente: number, { trocar, formatos, editar: podeEditar }: Opcoes): Promise<string | null> {
  const sorteio = sortear(semente);
  const conta = sortearConta(sorteio);
  const navegadores: Navegador[] = [0, 1].map(() => ({ disco: {}, recebeu: new Set() }));
  const passos: string[] = [];
  const sortearPeriodo = () => {
    const inicio = 10 + sorteio.ate(12);
    const fim = inicio + 1 + sorteio.ate(8);
    return conta.filter((item) => dia(item) >= inicio && dia(item) <= fim);
  };

  for (let passo = 0; passo < PASSOS; passo++) {
    const qual = sorteio.ate(2);
    const [este, outro] = [navegadores[qual], navegadores[1 - qual]];
    const acao = sorteio.ate(trocar ? 7 : 4);
    if (acao < 2) {
      const periodo = sortearPeriodo();
      if (periodo.length === 0) {
        continue;
      }
      const formato = sorteio.um(formatos);
      const previa = importar(usar(este), extrato(periodo, formato));
      periodo.forEach((item) => este.recebeu.add(item));
      passos.push(`${qual}: ${formato} de ${dia(periodo[0])} a ${dia(periodo.at(-1)!)} ${JSON.stringify(previa)}`);
    } else if (acao === 2) {
      const app = usar(este);
      const linhas: LinhaLoteNova[] = [];
      for (let arquivo = 0; arquivo < 3; arquivo++) {
        const periodo = sortearPeriodo();
        if (periodo.length > 0) {
          const conteudo = extrato(periodo, sorteio.um(formatos));
          linhas.push(...TestBed.inject(ImportarLoteService).processarArquivo('extrato', conteudo, lista(app), linhas).linhasNovas);
          periodo.forEach((item) => este.recebeu.add(item));
          passos.push(`${qual}: lote de ${dia(periodo[0])} a ${dia(periodo.at(-1)!)}`);
        }
      }
      app.confirmarLoteImportacao(linhas);
    } else if (acao === 3) {
      if (!podeEditar) {
        continue;
      }
      editar(usar(este), sorteio);
      passos.push(`${qual}: editar`);
    } else {
      if (outro.recebeu.size === 0) {
        continue;
      }
      if (acao < 6) {
        const csv = exportarCsv(usar(outro));
        const previa = importar(usar(este), csv);
        passos.push(`${qual}: CSV do outro ${JSON.stringify(previa)}`);
      } else {
        const copia = baixarCopia(usar(outro));
        await restaurarCopia(usar(este), copia, 'juntar');
        passos.push(`${qual}: cópia do outro`);
      }
      outro.recebeu.forEach((item) => este.recebeu.add(item));
    }
    este.disco = guardarDisco();

    const app = usar(este);
    const [tem, esperado] = [Math.round(saldo(app) * 100), somar(este.recebeu)];
    if (tem !== esperado) {
      const linhas = lista(app).map(({ data, descricao, valor, identificador, identificadorOriginal }) =>
        [data, descricao, valor, identificador, identificadorOriginal].join(' '),
      );
      return `semente ${semente}: ${tem} em vez de ${esperado}\n${passos.join('\n')}\n${linhas.sort().join('\n')}`;
    }
  }
  return null;
}

beforeEach(() => (serie = 0));
afterEach(() => {
  TestBed.resetTestingModule();
  localStorage.clear();
});

describe('trocas sorteadas entre dois navegadores', () => {
  it.each<[string, Opcoes]>([
    ['só CSV do banco', { trocar: false, formatos: CSV, editar: true }],
    ['só OFX', { trocar: false, formatos: ['ofx'], editar: true }],
    ['CSV e OFX misturados', { trocar: false, formatos: TODOS, editar: true }],
    ['CSV, com CSV exportado e cópia entre os dois', { trocar: true, formatos: CSV, editar: false }],
    ['CSV e OFX, com CSV exportado e cópia entre os dois', { trocar: true, formatos: TODOS, editar: false }],
    ['CSV, com trocas e transações divididas', { trocar: true, formatos: CSV, editar: true }],
    ['CSV e OFX, com trocas e transações divididas', { trocar: true, formatos: TODOS, editar: true }],
  ])(
    'saldo certo a cada passo: %s',
    async (_nome, opcoes) => {
      const falhas: string[] = [];
      for (let semente = 1; semente <= SEQUENCIAS; semente++) {
        const falha = await rodar(semente, opcoes);
        if (falha) {
          falhas.push(falha);
        }
      }
      falhas.sort((a, b) => a.length - b.length);
      expect(falhas.slice(0, 2), `${falhas.length} de ${SEQUENCIAS} sequências falharam`).toEqual([]);
    },
    TEMPO_LIMITE,
  );
});
