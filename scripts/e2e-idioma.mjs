// E2E do idioma da tela, sobre o build de produção: a 1ª visita segue o navegador, a escolha fica salva e
// não mexe nos dados, a tela em inglês não tem português nos fluxos principais, os valores digitados valem
// o que aparece, axe sem violação e 360px sem overflow nos 2 idiomas e nos 2 temas, só o idioma em uso é
// baixado para abrir e os dois funcionam sem internet. Também confere que as páginas de apresentação levam
// a pessoa para o idioma certo.
//
// Este é o único script que abre o navegador em inglês para testar o app; os outros fixam pt-BR.
// Uso: precisa de `npm run build` antes. node scripts/e2e-idioma.mjs
import { createRequire } from 'node:module';
import { readFileSync, readdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TEXTOS_ANO } from '../src/app/idioma/textos-ano.ts';
import { TEXTOS_DIVISAO } from '../src/app/idioma/textos-divisao.ts';
import { TEXTOS_IMPRESSAO } from '../src/app/idioma/textos-impressao.ts';
import { EN } from '../src/app/idioma/textos.en.ts';
import { PT } from '../src/app/idioma/textos.pt.ts';
import { acharPortugues, lerTela, palavrasSoDoPortugues } from '../src/app/testes/portugues-na-tela.ts';
import { abrirRecolhido } from './e2e-shared-server.mjs';
import { resolvePlaywrightModule } from './ng-m3-root.mjs';
import { startServer } from './serve-dist.mjs';

const require = createRequire(import.meta.url);
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const playwrightModule = resolvePlaywrightModule(root);
const AXE_PATH = require.resolve('axe-core');
const CSV_EXEMPLO = path.join(root, 'public', 'dados-exemplo.csv');
const EXEMPLO = readFileSync(CSV_EXEMPLO, 'utf8').trim().split('\n').slice(1).map((linha) => linha.split(',')[1]);
const CHAVE = 'categorizador-transacoes:idioma';

function resolveChromePath() {
  if (process.env.PW_EXECUTABLE) return process.env.PW_EXECUTABLE;
  if (process.env.PW_CHROME) return process.env.PW_CHROME;
  const pwCache = path.join(os.homedir(), '.cache', 'ms-playwright');
  const dir = readdirSync(pwCache)
    .filter((d) => d.startsWith('chromium-') && !d.includes('headless'))
    .sort()
    .pop();
  if (!dir) throw new Error(`nenhum chromium-* encontrado em ${pwCache}; defina PW_EXECUTABLE`);
  return path.join(pwCache, dir, 'chrome-linux64', 'chrome');
}

const resultados = [];
function assert(nome, condicao, detalhe = '') {
  resultados.push(!!condicao);
  console.log(`[${condicao ? 'OK' : 'FALHOU'}] ${nome}${detalhe && !condicao ? ` — ${detalhe}` : ''}`);
}

const id = (testid) => `[data-testid="${testid}"]`;
/** Os textos do app inteiro, somando os que só são baixados com a parte deles. */
const todos = (textos, idioma) => ({ ...textos, ano: TEXTOS_ANO[idioma], divisao: { ...textos.divisao, ...TEXTOS_DIVISAO[idioma] }, impressao: TEXTOS_IMPRESSAO[idioma] });
const SO_DO_PORTUGUES = palavrasSoDoPortugues(todos(PT, 'pt'), todos(EN, 'en'));
/** Dados da pessoa: aparecem como estão, em qualquer idioma. */
const DADOS = [...EXEMPLO, 'dados-exemplo.csv', 'Transferencia Pix', 'iFood Pedido', 'viagem', 'pagar depois', 'Presentes', 'data', 'descricao', 'valor', 'extrato-de-março', 'março'];

async function assertSemPortugues(page, onde) {
  const trechos = [await page.title(), ...(await page.evaluate(lerTela))];
  const achados = acharPortugues(trechos, SO_DO_PORTUGUES, DADOS);
  assert(`inglês sem português: ${onde}`, trechos.length > 20 && achados.length === 0, JSON.stringify(achados));
}

async function assertAxe(page, onde) {
  await page.waitForTimeout(350); // animações do Material assentarem
  await page.addScriptTag({ path: AXE_PATH });
  const violacoes = await page.evaluate(async () => {
    const { violations } = await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } });
    return violations.map((v) => `${v.id}: ${v.nodes.map((no) => no.target.join(' ')).join(', ')}`);
  });
  assert(`axe sem violação: ${onde}`, violacoes.length === 0, violacoes.join(' | '));
}

async function assertSemOverflow(page, onde) {
  const [conteudo, tela] = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
  assert(`360px sem overflow: ${onde}`, conteudo <= tela, `${conteudo}px em ${tela}px`);
}

const guardado = (page) =>
  page.evaluate((chave) => JSON.stringify(Object.entries({ ...localStorage }).filter(([nome]) => nome !== chave).sort()), CHAVE);
const escolher = async (page, idioma, titulo) => {
  await page.click(id(`idioma-${idioma}`));
  await page.waitForFunction((esperado) => document.title === esperado, titulo);
};
const importarExemplo = async (page) => {
  await page.setInputFiles(id('input-csv'), CSV_EXEMPLO);
  await page.click(id('botao-confirmar-importacao'));
  await page.waitForSelector('.painel-tabela table');
};
const digitar = async (page, testid, valor) => {
  await page.fill(id(testid), valor);
  await page.press(id(testid), 'Tab');
  // O campo mostra o valor formatado quando a tela é redesenhada, no quadro seguinte.
  await page.evaluate(() => new Promise((pronto) => requestAnimationFrame(() => requestAnimationFrame(pronto))));
  return page.inputValue(id(testid));
};
const corrigir = (page, trecho, categoria) =>
  page.evaluate(
    ([texto, valor]) => {
      const linha = [...document.querySelectorAll('.tabela-transacoes tbody tr')].find((tr) => tr.getAttribute('aria-label')?.includes(texto));
      const select = linha.querySelector('md-outlined-select');
      select.value = valor;
      select.dispatchEvent(new Event('change', { bubbles: true }));
    },
    [trecho, categoria],
  );

const { server, port } = await startServer(0);
const url = `http://localhost:${port}/`;
const { chromium } = require(playwrightModule);
const browser = await chromium.launch({ executablePath: resolveChromePath(), args: ['--no-sandbox'] });

/** Navegador novo, sem nada salvo, com a data no mês do CSV de exemplo. */
async function visitante(locale, { ajuda = false, celular = false, tema } = {}) {
  const contexto = await browser.newContext({
    locale,
    viewport: celular ? { width: 360, height: 760 } : { width: 1280, height: 900 },
    acceptDownloads: true,
    colorScheme: tema === 'escuro' ? 'dark' : 'light',
  });
  const page = await contexto.newPage();
  await page.clock.setFixedTime(new Date('2026-01-28T12:00:00'));
  if (!ajuda) await page.addInitScript(() => localStorage.setItem('categorizador-transacoes:ajuda-vista', '1'));
  return page;
}

try {
  // --- 1ª visita: segue o navegador; a escolha vale depois de recarregar.
  for (const [locale, titulo, lang] of [
    ['pt-BR', PT.app.titulo, 'pt-BR'],
    ['pt-PT', PT.app.titulo, 'pt-BR'],
    ['en-GB', EN.app.titulo, 'en-US'],
    ['fr-FR', EN.app.titulo, 'en-US'],
  ]) {
    const page = await visitante(locale);
    await page.goto(url);
    await page.waitForSelector('h1');
    const visto = await page.evaluate(() => [document.title, document.documentElement.lang, document.querySelector('h1').textContent.trim()]);
    assert(`1ª visita com o navegador em ${locale} abre em "${titulo}"`, visto.join() === [titulo, lang, titulo].join(), visto.join());
    await page.context().close();
  }

  const page = await visitante('en-US', { ajuda: true });
  await page.goto(url);
  await page.waitForSelector(id('painel-ajuda'));
  await assertSemPortugues(page, 'ajuda da 1ª visita');
  await assertAxe(page, 'ajuda em inglês');
  await page.keyboard.press('Escape');
  await page.waitForSelector(id('painel-ajuda'), { state: 'detached' });
  await assertSemPortugues(page, 'tela vazia');

  // --- Teclado: o seletor é alcançado e acionado só com Tab e Enter, e o foco continua nele.
  await page.focus(id('idioma-en'));
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Enter');
  await page.waitForFunction((titulo) => document.title === titulo, PT.app.titulo);
  assert(
    'só com o teclado, troca para português e o foco continua no seletor',
    await page.evaluate(() => document.activeElement?.getAttribute('data-testid') === 'idioma-pt' && document.activeElement.getAttribute('aria-pressed') === 'true'),
  );
  await page.reload();
  await page.waitForSelector('h1');
  assert('recarregar mantém a escolha, mesmo com o navegador em inglês', (await page.title()) === PT.app.titulo, await page.title());
  await escolher(page, 'en', EN.app.titulo);

  // --- Importar: conferência, com linhas ignoradas e repetidas.
  await importarExemplo(page);
  await page.setInputFiles(id('input-csv'), {
    name: 'extrato-de-março.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('date,description,amount\n2026-01-02,Uber Trip Centro,-18.40\n2026-02-30,Uber Trip Centro,-1\n2026-01-02,,-1\n2026-01-02,Uber Trip Centro,1.234'),
  });
  await page.waitForSelector(id('aviso-linhas-ignoradas'));
  await assertSemPortugues(page, 'conferência com repetidas e linhas ignoradas');
  await assertAxe(page, 'conferência em inglês');
  await page.click(id('botao-cancelar-importacao'));

  // --- Valores: o que aparece no campo é o que fica guardado.
  assert('"3,000" vira 3,000.00', (await digitar(page, 'orcamento-input', '3,000')) === '3,000.00', await page.inputValue(id('orcamento-input')));
  assert('"1.5" vira 1.50, e não mil e quinhentos', (await digitar(page, 'meta-input-Saúde', '1.5')) === '1.50');
  await digitar(page, 'meta-input-Moradia', '1,500');
  await digitar(page, 'meta-input-Transporte', 'lots');
  const metas = await page.evaluate(() => JSON.parse(localStorage.getItem('categorizador-transacoes:metas')).dados);
  assert('as metas guardadas são as que aparecem', JSON.stringify(metas) === JSON.stringify({ Saúde: 1.5, Moradia: 1500 }), JSON.stringify(metas));

  // --- Tela principal com tudo aberto.
  await corrigir(page, 'Netflix', 'Alimentação');
  await corrigir(page, 'iFood Pedido', 'Lazer');
  const etiqueta = page.locator('app-editor-etiquetas input').first();
  await etiqueta.fill('viagem');
  await etiqueta.press('Enter');
  await digitar(page, await page.locator('.coluna-nota input').first().getAttribute('data-testid'), 'pagar depois');
  await page.fill(id('input-nova-categoria'), 'Presentes');
  await page.press(id('input-nova-categoria'), 'Enter');
  await page.click(`${id('categoria-arquivar-Outros')} .iu-btn`);
  await abrirRecolhido(page, 'mais-filtros');
  await abrirRecolhido(page, 'tabela-recorte');
  await abrirRecolhido(page, 'painel-total-por-etiqueta');
  await abrirRecolhido(page, 'painel-importar-lote');
  await abrirRecolhido(page, 'painel-backup-dados');
  await abrirRecolhido(page, 'painel-historico-importacoes');
  await page.click('[data-testid^="desfazer-importacao-"] .iu-btn');
  await page.waitForSelector(id('confirmacao-desfazer-importacao'));
  await page.locator('[data-testid^="dividir-"]').first().click();
  await page.waitForSelector(id('painel-dividir-transacao'));
  await page.fill(id('dividir-transacao-valor-0'), '-10.40');
  await page.click(id('botao-apagar-tudo'));
  await assertSemPortugues(page, 'tela principal com filtros, divisão, regras, etiqueta e metas');
  const colunas = await page.locator('.tabela-transacoes tbody tr').first().innerText();
  assert('valor e data no formato do inglês, em reais', colunas.includes('Jan 2, 2026') && colunas.includes('-R$18.40'), colunas);
  assert('o resto da divisão usa o valor digitado', (await page.innerText(id('dividir-transacao-valor-resto'))) === '-R$8.00');

  // --- Trocar de idioma no meio: nada do que está salvo muda, e o que estava digitado é reescrito.
  const antes = await guardado(page);
  await escolher(page, 'pt', PT.app.titulo);
  assert('trocar de idioma não altera nada do que está salvo', (await guardado(page)) === antes);
  assert('valor digitado na divisão é reescrito no formato do português', (await page.inputValue(id('dividir-transacao-valor-0'))) === '-10,40');
  const seletor = await page.locator('.painel-tabela md-outlined-select').first().evaluate((el) => [el.value, el.shadowRoot.textContent.includes('Transporte')]);
  assert('o seletor de categoria mostra o nome em português', seletor.join() === 'Transporte,true', seletor.join());
  await escolher(page, 'en', EN.app.titulo);
  assert('e volta a mostrar em inglês', await page.locator('.painel-tabela md-outlined-select').first().evaluate((el) => el.shadowRoot.textContent.includes('Transportation')));
  await page.click(id('dividir-transacao-cancelar'));

  // --- Exportar: mesmo conteúdo nos 2 idiomas.
  const exportar = async () => {
    const [baixado] = await Promise.all([page.waitForEvent('download'), page.click(id('botao-exportar-csv'))]);
    return [baixado.suggestedFilename(), readFileSync(await baixado.path(), 'utf8')];
  };
  const [nomeIngles, csvIngles] = await exportar();
  await assertSemPortugues(page, 'aviso depois de exportar');
  await escolher(page, 'pt', PT.app.titulo);
  const [, csvPortugues] = await exportar();
  await escolher(page, 'en', EN.app.titulo);
  assert('CSV exportado é idêntico nos 2 idiomas', csvIngles === csvPortugues && csvIngles.includes('data;descricao;valor;categoria'), csvIngles.slice(0, 200));
  assert('nome do arquivo exportado em inglês', nomeIngles === 'categorized-transactions-2026-01-28.csv', nomeIngles);

  // --- Vários arquivos, cópia de segurança e resumo para impressão.
  await page.setInputFiles(id('input-lote'), [
    { name: 'dados-exemplo.csv', mimeType: 'text/csv', buffer: readFileSync(CSV_EXEMPLO) },
    { name: 'extrato-de-março.csv', mimeType: 'text/csv', buffer: Buffer.from('a,b\n1,2') },
  ]);
  await page.waitForSelector(id('resumo-lote'));
  await assertSemPortugues(page, 'vários arquivos');
  await page.click(id('botao-cancelar-lote'));
  const [copia] = await Promise.all([page.waitForEvent('download'), page.click(id('botao-backup-baixar'))]);
  await page.setInputFiles(id('input-backup-restaurar'), await copia.path());
  await page.waitForSelector(id('painel-backup-previa'));
  await assertSemPortugues(page, 'prévia da cópia de segurança');
  await page.click(id('botao-backup-cancelar'));
  await page.click(id('botao-abrir-resumo-impressao'));
  await page.waitForSelector(id('folha-resumo'));
  await assertSemPortugues(page, 'resumo para impressão');
  await page.emulateMedia({ media: 'print' });
  await assertSemPortugues(page, 'folha impressa');
  await page.emulateMedia({ media: 'screen' });
  await assertAxe(page, 'resumo para impressão em inglês');
  await page.context().close();

  // --- Dados de exemplo: descrições no idioma da tela, e as mesmas categorias e valores nos dois.
  const exemplos = [];
  for (const [locale, arquivo, descricao] of [['pt-BR', 'dados-exemplo.csv', 'Mercado Bom Preco'], ['en-US', 'sample-data.csv', 'Whole Foods Market']]) {
    const exemplo = await visitante(locale);
    await exemplo.goto(url);
    const [baixado] = await Promise.all([exemplo.waitForEvent('download'), exemplo.click('.estado-vazio-acoes .link-exemplo')]);
    await exemplo.click(id('botao-carregar-exemplo'));
    await exemplo.waitForSelector('.painel-tabela table');
    const salvas = await exemplo.evaluate(() => JSON.parse(localStorage.getItem('categorizador-transacoes:transacoes')).dados);
    exemplos.push(JSON.stringify(salvas.map(({ data, valor, categoria }) => [data, valor, categoria])));
    assert(`dados de exemplo em ${locale}: ${arquivo}`, baixado.suggestedFilename() === arquivo && salvas.some((item) => item.descricao === descricao), baixado.suggestedFilename());
    assert(`dados de exemplo em ${locale}: só a transferência fica sem categoria`, salvas.filter((item) => item.categoria === 'Outros').length === 1);
    await exemplo.context().close();
  }
  assert('o exemplo em inglês tem as mesmas datas, valores e categorias do exemplo em português', exemplos[0] === exemplos[1], exemplos.join(' x '));

  // --- axe e 360px, nos 2 idiomas e nos 2 temas.
  for (const [locale, nome] of [['pt-BR', 'português'], ['en-US', 'inglês']]) {
    for (const tema of ['claro', 'escuro']) {
      const celular = await visitante(locale, { celular: true, tema });
      await celular.goto(url);
      await celular.waitForSelector(id('estado-vazio'));
      const onde = `${nome}, tema ${tema}`;
      await assertAxe(celular, `tela vazia, ${onde}`);
      await assertSemOverflow(celular, `tela vazia, ${onde}`);
      await importarExemplo(celular);
      await digitar(celular, 'orcamento-input', '2000');
      await digitar(celular, 'meta-input-Transporte', '100');
      await corrigir(celular, 'Uber', 'Lazer');
      await abrirRecolhido(celular, 'mais-filtros');
      await abrirRecolhido(celular, 'painel-backup-dados');
      await abrirRecolhido(celular, 'painel-historico-importacoes');
      await celular.locator('[data-testid^="dividir-"]').first().click();
      await celular.waitForSelector(id('painel-dividir-transacao'));
      await assertAxe(celular, `tela principal, ${onde}`);
      await assertSemOverflow(celular, `tela principal, ${onde}`);
      await celular.click(id('botao-abrir-resumo-impressao'));
      await celular.waitForSelector(id('folha-resumo'));
      await assertAxe(celular, `resumo para impressão, ${onde}`);
      await assertSemOverflow(celular, `resumo para impressão, ${onde}`);
      await celular.context().close();
    }
  }

  // --- Só o idioma em uso é baixado para abrir; depois da 1ª visita, os dois funcionam sem internet.
  const nomeDoArquivo = (idioma) => {
    const pasta = path.join(root, 'dist', 'categorizador-transacoes', 'browser');
    const frase = idioma === 'pt' ? PT.vazio.titulo : EN.vazio.titulo;
    return readdirSync(pasta).filter((nome) => nome.endsWith('.js') && readFileSync(path.join(pasta, nome), 'utf8').includes(frase));
  };
  const [arquivoPt, arquivoEn] = [nomeDoArquivo('pt'), nomeDoArquivo('en')];
  assert('cada idioma está num arquivo só dele', arquivoPt.length === 1 && arquivoEn.length === 1 && arquivoPt[0] !== arquivoEn[0], [...arquivoPt, ...arquivoEn].join());
  const offline = await visitante('en-US');
  const baixados = [];
  offline.on('request', (pedido) => baixados.push(new URL(pedido.url()).pathname.slice(1)));
  await offline.goto(url);
  await offline.waitForSelector('h1');
  assert('para abrir em inglês, baixa o inglês e não o português', baixados.includes(arquivoEn[0]) && !baixados.includes(arquivoPt[0]), baixados.join());
  await offline.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await offline.reload();
  await offline.waitForFunction(async () => (await Promise.all((await caches.keys()).map(async (nome) => (await (await caches.open(nome)).keys()).length))).reduce((a, b) => a + b, 0) > 8);
  await offline.context().setOffline(true);
  await offline.reload();
  await offline.waitForSelector('h1');
  assert('sem internet, abre em inglês', (await offline.title()) === EN.app.titulo);
  await escolher(offline, 'pt', PT.app.titulo);
  assert('sem internet, troca para português, que ainda não tinha sido usado', (await offline.innerText('h1')) === PT.app.titulo);
  await offline.reload();
  await offline.waitForSelector('h1');
  assert('sem internet, reabre no idioma escolhido', (await offline.title()) === PT.app.titulo);
  await offline.context().close();

  // --- Página de apresentação: entrada do site.
  const entrada = `${url}apresentacao/index.html`;
  let visita = await visitante('en-US');
  await visita.goto(entrada);
  await visita.waitForURL('**/index.en.html');
  assert('apresentação: navegador em inglês cai na página em inglês', (await visita.innerText('h1')).startsWith('Sort your bank statement'));
  await assertSemPortugues(visita, 'página de apresentação');
  await visita.click('.cabecalho__idiomas [data-idioma="pt"]');
  await visita.waitForURL('**/index.html#pt');
  await visita.locator('.botao-cta').first().click();
  await visita.waitForSelector('app-root h1');
  assert('apresentação: quem escolhe PT nela abre o app em português', (await visita.title()) === PT.app.titulo);
  await visita.context().close();
  visita = await visitante('pt-BR');
  await visita.goto(entrada);
  assert('apresentação: navegador em português fica na página em português', visita.url() === entrada);
  await visita.goto(`${url}apresentacao/index.en.html`);
  await visita.locator('.botao-cta').first().click();
  await visita.waitForSelector('app-root h1');
  assert('apresentação: quem abre o app pela página em inglês o recebe em inglês', (await visita.title()) === EN.app.titulo);
  await visita.context().close();
} finally {
  await browser.close();
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
}

const ok = resultados.filter(Boolean).length;
console.log(`\nScore: ${ok}/${resultados.length}`);
process.exitCode = ok === resultados.length ? 0 : 1;
