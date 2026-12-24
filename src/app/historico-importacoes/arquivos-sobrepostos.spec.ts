import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { App } from '../app';
import { Transacao } from '../models/transaction';
import { foiAlterada } from '../services/importacoes.service';
import { ImportarLoteService, LinhaLoteNova } from '../services/importar-lote.service';
import { PREFIXO, abrirAba, avisarAbas, fecharAbas } from '../testes/abas';
import { baixarCopia, lista, ofx, restaurarCopia } from '../testes/navegador';
import { Sorteio, sortear } from '../testes/sorteio';

/** Sequências sorteadas com arquivos que se sobrepõem, em CSV, OFX e lote. */
const SEQUENCIAS = 150;
/** Trocar para sortear outras sequências. */
const DESLOCAMENTO = 0;
beforeEach(() => localStorage.clear());
afterEach(() => {
  fecharAbas();
  vi.restoreAllMocks();
  TestBed.resetTestingModule();
  localStorage.clear();
});

type L = { data: string; desc: string; cent: number; id: string };
type Arq = { nome: string; formato: 'csv' | 'ofx'; linhas: L[] };
const chave = (t: { data: string; descricao: string; valor: number }) => `${t.data}|${t.descricao}|${Math.round(t.valor * 100)}`;
const multiconjunto = (ts: Transacao[]) => ts.map(chave).sort();
const foto = (x: unknown) => JSON.parse(JSON.stringify(x).replace(/,"(etiquetas|nota)":(\[\]|"")/g, ''));
const estado = (app: App) => foto({ t: lista(app), r: app['regras'](), c: app['categorias'](), m: app['metas'](), i: app['importacoes']() });
const disco = (d: string) => JSON.parse(localStorage.getItem(PREFIXO + d) ?? 'null')?.dados ?? [];

/** Um "banco": extrato corrido de onde saem arquivos que se sobrepõem, com compras iguais no mesmo dia. */
function banco(s: Sorteio): L[] {
  const linhas: L[] = [];
  for (let dia = 10; dia < 26; dia++) {
    const quantas = 1 + s.ate(2);
    for (let i = 0; i < quantas; i++) {
      const l = { data: `2026-11-${dia}`, desc: s.um(['Uber Trip', 'Mercado Sol', 'Cafe Lua', 'Loja X']), cent: -(100 + s.ate(3) * 50), id: '' };
      linhas.push(l);
      if (s.ate(4) === 0) linhas.push({ ...l });
    }
  }
  return linhas.map((l, i) => ({ ...l, id: `FIT${i}` }));
}
const texto = ({ formato, linhas }: Arq) =>
  formato === 'csv'
    ? ['data,descricao,valor', ...linhas.map((l) => `${l.data},${l.desc},${(l.cent / 100).toFixed(2)}`)].join('\n')
    : ofx(...linhas.map((l) => [l.data.replaceAll('-', ''), (l.cent / 100).toFixed(2), l.id, l.desc] as [string, string, string, string]));
/** Recorte por dias inteiros. */
function arquivo(s: Sorteio, b: L[], n: number, formato?: 'csv' | 'ofx'): Arq {
  const ini = 10 + s.ate(12);
  const fim = ini + 1 + s.ate(6);
  const linhas = b.filter((l) => +l.data.slice(8) >= ini && +l.data.slice(8) <= fim);
  return { nome: `arq${n}`, formato: formato ?? s.um(['csv', 'ofx']), linhas };
}
function importar(app: App, a: Arq): void {
  if (a.formato === 'csv') app.prepararImportacao(texto(a), a.nome);
  else app.prepararImportacaoOfx(texto(a), a.nome);
  app.confirmarImportacao();
}
function importarLote(app: App, arqs: Arq[]): void {
  const lote = TestBed.inject(ImportarLoteService);
  const acumulado: LinhaLoteNova[] = [];
  for (const a of arqs) acumulado.push(...lote.processarArquivo(a.nome, texto(a), lista(app), acumulado).linhasNovas);
  app.confirmarLoteImportacao(acumulado);
}
let serie = 0;
function editar(app: App, s: Sorteio): string {
  const ts = lista(app);
  const cats = app['categorias']().filter((c) => !c.arquivada);
  const c = s.um(cats);
  const t = ts.length ? s.um(ts) : null;
  const acoes: [string, () => void][] = [
    ['renomear', () => app.renomearCategoria(c.id, `Cat ${++serie}`)],
    ['renomearPadrao', () => app.renomearCategoria(c.id, s.um(['Transporte', 'Lazer', 'Outros', 'Saúde']))],
    ['arquivar', () => cats.length > 3 && app.arquivarCategoria(c.id)],
  ];
  if (t) {
    acoes.push(
      ['corrigir', () => app.corrigirCategoria(t.id, c.nome)],
      ['nota', () => app.atualizarNota(t.id, s.um(['', `n${++serie}`]))],
      ['etiqueta', () => app.adicionarEtiqueta(t.id, `e${s.ate(4)}`)],
      ['renomearEtiqueta', () => app.renomearEtiquetaGlobal({ antiga: `e${s.ate(4)}`, nova: `e${s.ate(4)}` })],
      ['dividir', () => app.confirmarDivisao(t.id, [{ id: `p${++serie}`, categoria: c.nome, valor: -0.4 }, { id: `p${++serie}`, categoria: s.um(cats).nome, valor: (Math.round(t.valor * 100) + 40) / 100 }])],
      ['juntar', () => app.reverterDivisao(t.id)],
      ['oferta', () => app['aceitarOfertaRegra']()],
    );
  }
  const [nome, f] = s.um(acoes);
  f();
  return nome;
}

describe('desfazer importação: sequências sorteadas com arquivos que se sobrepõem', () => {
  it('tira exatamente as daquele arquivo, a contagem confere e o Ctrl+Z imediato devolve tudo igual', () => {
    const falhas: string[] = [];
    let desfeitas = 0;
    for (let semente = 1; semente <= SEQUENCIAS; semente++) {
      localStorage.clear();
      const s = sortear(DESLOCAMENTO + semente);
      const b = banco(s);
      const app = abrirAba();
      for (let n = 0; n < 4; n++) {
        if (s.ate(3)) importar(app, arquivo(s, b, n));
        else importarLote(app, [arquivo(s, b, n), arquivo(s, b, n + 100)]);
        for (let i = s.ate(4); i > 0; i--) editar(app, s);
      }
      const itens = app['historico']().itens;
      if (app['historico']().semRegistro) falhas.push(`${semente}: sem registro`);
      for (const item of itens) {
        const antes = estado(app);
        const [ficam, saem] = [antes.t.filter((t: Transacao) => t.importacao !== item.id), antes.t.filter((t: Transacao) => t.importacao === item.id)];
        if (item.quantidade !== saem.length || item.alteradas !== saem.filter(foiAlterada).length) falhas.push(`${semente}: contagem`);
        app.desfazerImportacao(item);
        desfeitas++;
        if (JSON.stringify(estado(app).t) !== JSON.stringify(ficam)) falhas.push(`${semente}: tirou errado`);
        if (JSON.stringify(foto(disco('transacoes'))) !== JSON.stringify(ficam)) falhas.push(`${semente}: disco`);
        app.desfazerUltimaAcao();
        if (JSON.stringify(estado(app)) !== JSON.stringify(antes)) falhas.push(`${semente}: ctrlZ não devolveu igual`);
        if (JSON.stringify(foto(disco('transacoes'))) !== JSON.stringify(antes.t)) falhas.push(`${semente}: disco ctrlZ`);
      }
      fecharAbas();
    }
    expect(desfeitas).toBeGreaterThan(400);
    expect(falhas.slice(0, 5), `${falhas.length}`).toEqual([]);
  }, 180_000);

  it('esvaziar a pilha de Ctrl+Z com desfazer importação, edições e renomeações volta ao começo, na ordem', () => {
    const falhas: string[] = [];
    for (let semente = 1; semente <= SEQUENCIAS; semente++) {
      localStorage.clear();
      const s = sortear(DESLOCAMENTO + 5000 + semente);
      const b = banco(s);
      const app = abrirAba();
      for (let n = 0; n < 5; n++) importar(app, arquivo(s, b, n));
      for (let i = 0; i < 6; i++) editar(app, s);
      app['undoService'].limpar();
      const antes = estado(app);
      const passos: string[] = [];
      while (app['undoService'].pilha().length < 14 && passos.length < 40) {
        const itens = app['historico']().itens;
        if (s.ate(4) === 0 && itens.length) { app.desfazerImportacao(s.um(itens)); passos.push('DESFAZER'); }
        else passos.push(editar(app, s));
      }
      while (app['podeDesfazer']()) app.desfazerUltimaAcao();
      const depois = estado(app);
      for (const d of ['t', 'c', 'i', 'r', 'm']) {
        if (JSON.stringify(depois[d]) !== JSON.stringify(antes[d])) falhas.push(`${semente} ${d}: ${passos.join(',')}\n${JSON.stringify(antes[d]).slice(0, 1500)}\n${JSON.stringify(depois[d]).slice(0, 1500)}`);
      }
      fecharAbas();
    }
    expect(falhas.slice(0, 2), `${falhas.length}`).toEqual([]);
  }, 180_000);

  for (const modo of ['csv', 'ofx', 'lote'] as const) {
    it(`reimportar o mesmo arquivo depois de desfazer traz tudo, uma vez só (${modo})`, () => {
      const falhas: string[] = [];
      for (let semente = 1; semente <= SEQUENCIAS; semente++) {
        localStorage.clear();
        const s = sortear(DESLOCAMENTO + 9000 + semente);
        const b = banco(s);
        const app = abrirAba();
        const arqs = [0, 1, 2].map((n) => arquivo(s, b, n, modo === 'lote' ? undefined : modo));
        const vai = (a: Arq) => (modo === 'lote' ? importarLote(app, [a]) : importar(app, a));
        arqs.forEach(vai);
        const antes = multiconjunto(lista(app));
        const item = s.um(app['historico']().itens);
        app.desfazerImportacao(item);
        if (s.ate(2)) editar(app, s);
        vai(arqs.find((a) => a.nome === item.arquivo)!);
        if (JSON.stringify(multiconjunto(lista(app))) !== JSON.stringify(antes)) {
          falhas.push(`${semente}: ${item.arquivo} antes ${antes.length} depois ${lista(app).length}`);
        }
        // Ctrl+Z depois de reimportar não pode dobrar nada.
        while (app['podeDesfazer']()) app.desfazerUltimaAcao();
        if (lista(app).length > antes.length) falhas.push(`${semente}: dobrou`);
        fecharAbas();
      }
      expect(falhas.slice(0, 5), `${falhas.length}`).toEqual([]);
    }, 180_000);
  }

  it('Ctrl+Z com o arquivo já reimportado: nenhuma nota, etiqueta ou correção se perde, e nada dobra', () => {
    const falhas: string[] = [];
    for (let semente = 1; semente <= SEQUENCIAS; semente++) {
      localStorage.clear();
      const s = sortear(DESLOCAMENTO + 12000 + semente);
      const b = banco(s);
      const app = abrirAba();
      const arqs = [0, 1, 2].map((n) => arquivo(s, b, n));
      arqs.forEach((a) => importar(app, a));
      for (let i = 0; i < 12; i++) {
        const t = s.um(lista(app));
        s.um([
          () => app.atualizarNota(t.id, `n${i}`),
          () => app.adicionarEtiqueta(t.id, `e${i}`),
          () => app.corrigirCategoria(t.id, s.um(['Lazer', 'Saúde'])),
        ])();
      }
      const resumo = () => lista(app).map((t) => `${chave(t)}|${t.nota ?? ''}|${t.etiquetas ?? ''}|${t.categoriaCorrigida ? t.categoria : ''}`).sort();
      const antes = resumo();
      const item = s.um(app['historico']().itens);
      app.desfazerImportacao(item);
      importar(app, arqs.find((a) => a.nome === item.arquivo)!);
      app.desfazerUltimaAcao();
      if (JSON.stringify(resumo()) !== JSON.stringify(antes)) falhas.push(`${semente}: ${JSON.stringify(antes)}\n${JSON.stringify(resumo())}`);
      if (app['historico']().semRegistro) falhas.push(`${semente}: sem registro`);
      fecharAbas();
    }
    expect(falhas.slice(0, 2), `${falhas.length}`).toEqual([]);
  }, 180_000);

  it('armazenamento cheio: o que não foi para o disco está sempre avisado, e volta quando cabe', () => {
    const falhas: string[] = [];
    let avisos = 0;
    for (let semente = 1; semente <= SEQUENCIAS; semente++) {
      localStorage.clear();
      const s = sortear(DESLOCAMENTO + 20000 + semente);
      const b = banco(s);
      const app = abrirAba();
      importar(app, arquivo(s, b, 0));
      let limite = 3000 + s.ate(9000);
      const original = Storage.prototype.setItem;
      const espia = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, k: string, v: string) {
        let total = 0;
        for (let i = 0; i < this.length; i++) { const c = this.key(i)!; if (c !== k) total += c.length + this.getItem(c)!.length; }
        if (total + k.length + v.length > limite) throw new DOMException('cheio', 'QuotaExceededError');
        original.call(this, k, v);
      });
      const igual = () => JSON.stringify(foto(disco('transacoes'))) === JSON.stringify(foto(lista(app))) && JSON.stringify(disco('importacoes')) === JSON.stringify(app['importacoes']());
      const passos: string[] = [];
      for (let p = 0; p < 15; p++) {
        const itens = app['historico']().itens;
        const x = s.ate(5);
        if (x === 0) { importar(app, arquivo(s, b, p + 1)); passos.push('importar'); }
        else if (x === 1 && itens.length) { app.desfazerImportacao(s.um(itens)); passos.push('desfazer'); }
        else if (x === 2) { app.desfazerUltimaAcao(); passos.push('ctrlz'); }
        else passos.push(editar(app, s));
        const avisado = app['persistence'].temMudancaNaoSalva();
        avisos += +avisado;
        if (!igual() && !avisado) { falhas.push(`${semente}: calado ${passos}`); break; }
        if (avisado && !app['avisoArmazenamento']()) { falhas.push(`${semente}: sem texto ${passos}`); break; }
      }
      limite = 1e9;
      app.atualizarMeta('Saúde', String(1 + s.ate(50)));
      if (!igual()) falhas.push(`${semente}: não voltou a gravar ${passos}`);
      espia.mockRestore();
      fecharAbas();
    }
    expect(avisos).toBeGreaterThan(50);
    expect(falhas.slice(0, 5), `${falhas.length}`).toEqual([]);
  }, 180_000);

  it('cópia de segurança (substituir e juntar) no meio de sequências sorteadas mantém quantidade, dono e saldo', async () => {
    const falhas: string[] = [];
    for (let semente = 1; semente <= 60; semente++) {
      TestBed.resetTestingModule();
      localStorage.clear();
      const s = sortear(DESLOCAMENTO + 30000 + semente);
      const b = banco(s);
      const app = TestBed.createComponent(App).componentInstance;
      for (let n = 0; n < 4; n++) { importar(app, arquivo(s, b, n)); editar(app, s); }
      const antes = estado(app);
      const json = baixarCopia(app);
      const modo = s.um(['substituir', 'juntar'] as const);
      const item = s.um(app['historico']().itens);
      app.desfazerImportacao(item);
      await restaurarCopia(app, json, modo);
      const dep = estado(app);
      const porId = (ts: Transacao[]) => JSON.stringify([...ts].sort((x, y) => (x.id < y.id ? -1 : 1)).map(({ id, importacao, valor, nota, partes, etiquetas }) => ({ id, importacao, valor, nota, partes, etiquetas })));
      if (porId(dep.t) !== porId(antes.t)) falhas.push(`${semente} ${modo}: ${antes.t.length} -> ${dep.t.length}`);
      if (app['historico']().semRegistro) falhas.push(`${semente} ${modo}: sem registro`);
      if (modo === 'substituir' && JSON.stringify(dep.t) !== JSON.stringify(antes.t)) falhas.push(`${semente}: ordem`);
      app.desfazerUltimaAcao();
      if (JSON.stringify(estado(app)) !== JSON.stringify(dep)) falhas.push(`${semente}: ctrlZ depois de restaurar mexeu`);
    }
    expect(falhas.slice(0, 5), `${falhas.length}`).toEqual([]);
  }, 180_000);

  it('duas abas com arquivos sobrepostos: terminam iguais ao disco, sem id repetido nem transação sem importação', () => {
    const falhas: string[] = [];
    let acoes = 0;
    for (let semente = 1; semente <= SEQUENCIAS; semente++) {
      localStorage.clear();
      const s = sortear(DESLOCAMENTO + 40000 + semente);
      const b = banco(s);
      const abas = [abrirAba(), abrirAba()];
      const passos: string[] = [];
      importar(abas[0], arquivo(s, b, 0));
      avisarAbas();
      for (let p = 0; p < 20; p++) {
        const i = s.ate(2);
        const app = abas[i];
        const itens = app['historico']().itens;
        const x = s.ate(5);
        if (x === 0) importar(app, arquivo(s, b, p + 1));
        else if (x === 1 && itens.length) { app.desfazerImportacao(s.um(itens)); acoes++; }
        else if (x === 2) app.desfazerUltimaAcao();
        else editar(app, s);
        passos.push(`${i}:${x}`);
        if (s.ate(3)) avisarAbas();
      }
      avisarAbas();
      const [um, dois] = abas.map(estado);
      const ids = lista(abas[0]).map(({ id }) => id);
      if (JSON.stringify(um) !== JSON.stringify(dois)) falhas.push(`${semente}: abas diferentes ${passos}`);
      if (JSON.stringify(foto(disco('transacoes'))) !== JSON.stringify(um.t)) falhas.push(`${semente}: disco diferente ${passos}`);
      if (new Set(ids).size !== ids.length) falhas.push(`${semente}: id repetido`);
      if (abas[0]['historico']().semRegistro) falhas.push(`${semente}: sem registro ${passos}`);
      fecharAbas();
    }
    expect(acoes).toBeGreaterThan(200);
    expect(falhas.slice(0, 5), `${falhas.length}`).toEqual([]);
  }, 180_000);
});
