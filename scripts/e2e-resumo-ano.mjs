// E2E do resumo do ano, sobre o build de produção: abre por "Últimos meses" só com o teclado, volta para o
// mesmo ponto, troca de ano, e cada mês da tabela é igual à folha impressa daquele mês. Nos 2 idiomas e nos
// 2 temas: cabeçalhos de linha e coluna na árvore de acessibilidade, axe e 360px sem overflow. Também o ano
// com 1 e 2 meses, o estado vazio e o PDF de uma página.
//
// Uso: precisa de `npm run build` antes. node scripts/e2e-resumo-ano.mjs
// Com PRINTS_DIR=<pasta>, salva os prints das telas conferidas.
import { createRequire } from 'node:module';
import { mkdirSync, readdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { EN } from '../src/app/idioma/textos.en.ts';
import { PT } from '../src/app/idioma/textos.pt.ts';
import { TEXTOS_ANO } from '../src/app/idioma/textos-ano.ts';
import { TEXTOS_IMPRESSAO } from '../src/app/idioma/textos-impressao.ts';
import { acharPortugues, lerTela, palavrasSoDoPortugues } from '../src/app/testes/portugues-na-tela.ts';
import { abrirRecolhido, lerReais } from './e2e-shared-server.mjs';
import { CHEIO, DOZE, csvDeExemplo } from './extrato-do-ano.mjs';
import { resolvePlaywrightModule } from './ng-m3-root.mjs';
import { startServer } from './serve-dist.mjs';

const require = createRequire(import.meta.url);
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const playwrightModule = resolvePlaywrightModule(root);
const AXE_PATH = require.resolve('axe-core');
const PRINTS = process.env.PRINTS_DIR;
if (PRINTS) mkdirSync(PRINTS, { recursive: true });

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
const SO_DO_PORTUGUES = palavrasSoDoPortugues({ ...PT, ano: TEXTOS_ANO.pt, impressao: TEXTOS_IMPRESSAO.pt }, { ...EN, ano: TEXTOS_ANO.en, impressao: TEXTOS_IMPRESSAO.en });

const { server, port } = await startServer(0);
const url = `http://localhost:${port}/`;
const { chromium } = require(playwrightModule);
const browser = await chromium.launch({ executablePath: resolveChromePath(), args: ['--no-sandbox'] });

async function visitante(locale, csv, { largura = 1440, tema = 'claro' } = {}) {
  const contexto = await browser.newContext({
    locale,
    viewport: { width: largura, height: largura < 600 ? 760 : 900 },
    colorScheme: tema === 'escuro' ? 'dark' : 'light',
  });
  const page = await contexto.newPage();
  await page.clock.setFixedTime(new Date('2026-01-08T12:00:00'));
  await page.addInitScript(() => {
    localStorage.setItem('categorizador-transacoes:ajuda-vista', '1');
    window.print = () => (window.__impressoes = (window.__impressoes ?? 0) + 1);
  });
  await page.goto(url);
  await page.setInputFiles(id('input-csv'), { name: 'exemplo.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await page.click(id('botao-confirmar-importacao'));
  await page.waitForSelector('.painel-tabela table');
  return page;
}
async function abrirAno(page) {
  await page.click(id('botao-abrir-ano'));
  await page.waitForSelector(id('resumo-ano'));
}
const mudarSeletor = (page, testid, valor) =>
  page.evaluate(
    ([seletor, novo]) => {
      const select = document.querySelector(`${seletor} md-outlined-select`);
      select.value = novo;
      select.dispatchEvent(new Event('change', { bubbles: true }));
    },
    [id(testid), valor],
  );

async function assertAxe(page, onde) {
  await page.waitForTimeout(350); // animações do Material assentarem
  await page.addScriptTag({ path: AXE_PATH });
  const violacoes = await page.evaluate(async () => {
    const { violations } = await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'] } });
    return violations.map((v) => `${v.id}: ${v.nodes.map((no) => no.target.join(' ')).join(', ')}`);
  });
  assert(`axe sem violação: ${onde}`, violacoes.length === 0, violacoes.join(' | '));
}
async function assertSemOverflow(page, onde) {
  const [conteudo, tela] = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
  assert(`sem overflow: ${onde}`, conteudo <= tela, `${conteudo}px em ${tela}px`);
}
async function print(page, nome) {
  if (!PRINTS) return;
  await page.waitForTimeout(400); // o rótulo do seletor termina de subir
  await page.screenshot({ path: path.join(PRINTS, `${nome}.png`), fullPage: true });
}

/** "1 de 842x595": quantas páginas e o tamanho da primeira, em pontos. */
function folhas(pdf) {
  const texto = pdf.toString('latin1');
  const medidas = /\/MediaBox\s*\[\s*[\d.]+\s+[\d.]+\s+([\d.]+)\s+([\d.]+)/.exec(texto) ?? [];
  return `${(texto.match(/\/Type\s*\/Page\b/g) ?? []).length} de ${Math.round(medidas[1])}x${Math.round(medidas[2])}`;
}

/** Papéis e nomes da tabela como o leitor de tela recebe, na ordem. */
async function arvoreDaTabela(page) {
  const cdp = await page.context().newCDPSession(page);
  const { nodes } = await cdp.send('Accessibility.getFullAXTree');
  await cdp.detach();
  const porId = new Map(nodes.map((no) => [no.nodeId, no]));
  const lidos = [];
  const descer = (no) => {
    const papel = no.role?.value;
    if (['columnheader', 'rowheader', 'cell', 'gridcell'].includes(papel)) lidos.push({ papel, nome: no.name?.value ?? '' });
    (no.childIds ?? []).forEach((filho) => porId.has(filho) && descer(porId.get(filho)));
  };
  const tabela = nodes.find((no) => no.role?.value === 'table' && !no.ignored);
  if (tabela) descer(tabela);
  return { nome: tabela?.name?.value ?? null, lidos };
}

/** Cabeçalhos e valores da tabela, em centavos; null onde está "sem dados". */
const lerTabela = (page) =>
  page.evaluate((seletor) => {
    const numero = (td) => {
      const texto = td.textContent.trim();
      return /\d/.test(texto) ? Math.round(Number(texto.replace(/\./g, '').replace(',', '.')) * 100) : null;
    };
    return Object.fromEntries(
      [...document.querySelectorAll(`${seletor} tbody tr`)].map((tr) => [tr.querySelector('th').textContent.trim(), [...tr.querySelectorAll('td')].map(numero)]),
    );
  }, id('tabela-ano'));

try {
  // --- Abrir e voltar só com o teclado.
  const page = await visitante('pt-BR', CHEIO);
  await page.fill(id('orcamento-input'), '3000'); // com orçamento, a folha do mês mostra o gasto
  await page.press(id('orcamento-input'), 'Tab');
  assert('o ano não aparece até a pessoa abrir', (await page.locator(id('resumo-ano')).count()) === 0);
  await page.evaluate(() => document.querySelector('.abrir-ano .iu-btn').focus());
  await page.keyboard.press('Enter');
  await page.waitForSelector(id('resumo-ano'));
  await page.waitForFunction(() => document.activeElement?.tagName === 'H1');
  assert('ao abrir, o foco vai para o título', (await page.evaluate(() => document.activeElement.textContent.trim())) === 'Resumo de 2025');
  assert('ao abrir, os botões acima do título estão à vista', await page.evaluate((s) => document.querySelector(s).getBoundingClientRect().top >= 0, id('botao-voltar-ano')));
  assert('a tela principal sai de cena', (await page.locator(id('painel-resumo')).count()) === 0);
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Enter');
  assert('Imprimir o ano chama a impressão pelo teclado', (await page.evaluate(() => window.__impressoes)) === 1);
  await page.focus(`${id('botao-voltar-ano')} .iu-btn`);
  await page.keyboard.press('Enter');
  await page.waitForSelector(id('painel-resumo'));
  await page.waitForFunction(() => document.activeElement?.closest('.abrir-ano'));
  await page.waitForTimeout(200);
  assert(
    'ao voltar, o foco e a rolagem estão no botão que abriu o ano',
    await page.evaluate(() => {
      const { top, bottom } = document.activeElement.getBoundingClientRect();
      return top >= 0 && bottom <= innerHeight;
    }),
  );

  // --- Cada mês da tabela contra a folha impressa daquele mês.
  await abrirAno(page);
  const tabela = await lerTabela(page);
  assert('abre no ano mais recente, com os 12 meses, total e média', Object.values(tabela).every((valores) => valores.length === 14), JSON.stringify(tabela));
  const somaCerta = Object.values(tabela).every((valores) => valores.slice(0, 12).reduce((soma, valor) => soma + valor, 0) === valores[12]);
  assert('o total de cada linha é a soma dos 12 meses', somaCerta, JSON.stringify(tabela));
  assert('o número grande é o total da linha Gasto', Math.round(lerReais(await page.innerText(id('ano-gasto'))) * 100) === tabela.Gasto[12]);
  const maior = tabela.Gasto.slice(0, 12).indexOf(Math.max(...tabela.Gasto.slice(0, 12)));
  const marcados = await page.locator(`${id('tabela-ano')} thead th`).evaluateAll((ths) => ths.map((th) => th.innerText.includes('mais caro')));
  assert('só o mês de maior gasto diz "mais caro", em texto', marcados.filter(Boolean).length === 1 && marcados[maior + 1], marcados.join());
  await page.click(id('botao-voltar-ano'));
  await page.click(id('botao-abrir-resumo-impressao'));
  await page.waitForSelector(id('folha-resumo'));
  const diferencas = [];
  for (const [indice, mes] of DOZE.entries()) {
    await mudarSeletor(page, 'select-mes-resumo-impressao', mes);
    await page.waitForFunction(([s, rotulo]) => document.querySelector(s).textContent.includes(rotulo), [id('folha-resumo-mes'), `${mes.slice(5)}/2025`]);
    const folha = await page.evaluate(
      ([categorias, total, orcamento]) => ({
        categorias: [...document.querySelectorAll(`${categorias} tbody tr`)].map((tr) => [...tr.children].slice(0, 2).map((td) => td.textContent.trim())),
        total: document.querySelector(total).textContent,
        orcamento: document.querySelector(orcamento)?.textContent ?? '',
      }),
      [id('folha-resumo-categorias'), `${id('folha-resumo-total')} .folha-resumo-total-numero`, id('orcamento-gasto')],
    );
    const impressas = Object.fromEntries(folha.categorias.map(([nome, valor]) => [nome, Math.round(lerReais(valor) * 100)]));
    for (const [nome, valores] of Object.entries(tabela)) {
      const daFolha = { Saldo: folha.total, Gasto: folha.orcamento }[nome];
      const esperado = daFolha === undefined ? (impressas[nome] ?? 0) : Math.round(lerReais(daFolha) * 100);
      if (valores[indice] !== esperado) diferencas.push(`${mes} ${nome}: ${valores[indice]} x ${esperado}`);
    }
  }
  assert('cada categoria, o gasto e o saldo de cada mês são os da folha impressa do mês', diferencas.length === 0, diferencas.join(' | '));
  await page.click(id('botao-voltar-resumo-impressao'));

  // --- Virada de ano: o seletor troca, e o ano anterior só tem os seus 2 meses.
  await abrirAno(page);
  await page.click(id('select-ano'));
  await page.locator('md-select-option', { hasText: '2024' }).click();
  await page.waitForFunction((s) => document.querySelector(`${s} h1`).textContent.includes('2024'), id('resumo-ano'));
  const anterior = await lerTabela(page);
  assert('2024 mostra só novembro, dezembro, total e média', anterior.Gasto.length === 4 && anterior.Gasto[2] === anterior.Gasto[0] + anterior.Gasto[1], JSON.stringify(anterior));
  assert('a frase diz que a média é de 2 meses', (await page.innerText(id('ano-frase'))).includes('só os 2 meses com transações'));
  // O menu do seletor some com uma animação; só depois dele a largura da página é a da tela.
  await page.waitForFunction((s) => !document.querySelector(`${s} md-outlined-select`).open && document.querySelector(`${s} md-outlined-select`).shadowRoot.querySelector('md-menu').getBoundingClientRect().width === 0, id('select-ano'));
  await print(page, '1440-claro-dois-meses');
  await page.setViewportSize({ width: 360, height: 760 });
  await assertSemOverflow(page, '360px, ano com 2 meses');
  await print(page, '360-claro-dois-meses');
  await page.setViewportSize({ width: 1440, height: 900 });
  await mudarSeletor(page, 'select-ano', '2025');
  await page.waitForFunction((s) => document.querySelector(`${s} h1`).textContent.includes('2025'), id('resumo-ano'));

  // --- Papel: os 12 meses numa folha deitada, sem os botões, com a tabela mesmo na largura do celular.
  await page.emulateMedia({ media: 'print' });
  assert('impresso, os botões somem e a tabela fica', !(await page.isVisible(id('botao-imprimir-ano'))) && (await page.isVisible(id('tabela-ano'))) && !(await page.isVisible(id('lista-ano'))));
  const pdf = await page.pdf({ preferCSSPageSize: true, ...(PRINTS ? { path: path.join(PRINTS, 'impresso.pdf') } : {}) });
  assert('o PDF do ano tem uma página A4, deitada', folhas(pdf) === '1 de 842x595', folhas(pdf));
  await page.setViewportSize({ width: 1047, height: 740 });
  const sobra = await page.evaluate((s) => document.querySelector(s).getBoundingClientRect().right - innerWidth, id('tabela-ano'));
  assert('a tabela de 12 meses cabe na largura da folha', sobra <= 0, `${sobra}px para fora`);
  await page.setViewportSize({ width: 360, height: 760 });
  assert('impressa do celular, também é a tabela', (await page.isVisible(id('tabela-ano'))) && !(await page.isVisible(id('lista-ano'))));
  // A folha do mês, já aberta antes nesta visita, continua em pé: uma não muda o papel da outra.
  await page.emulateMedia({ media: null });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.click(id('botao-voltar-ano'));
  await page.click(id('botao-abrir-resumo-impressao'));
  await page.waitForSelector(id('folha-resumo'));
  const doMes = folhas(await page.pdf({ preferCSSPageSize: true }));
  assert('depois do ano, a folha do mês continua A4 em pé', doMes.endsWith('595x842'), doMes);
  await page.context().close();

  // --- 2 idiomas x 2 temas.
  for (const [locale, idioma] of [['pt-BR', 'pt'], ['en-US', 'en']]) {
    const textos = TEXTOS_ANO[idioma];
    for (const tema of ['claro', 'escuro']) {
      const onde = `${idioma}, tema ${tema}`;
      const larga = await visitante(locale, CHEIO, { tema });
      await larga.locator(id('evolucao-meses')).scrollIntoViewIfNeeded();
      if (PRINTS) await larga.locator(id('evolucao-meses')).screenshot({ path: path.join(PRINTS, `entrada-${tema}-${idioma}.png`) });
      await abrirAno(larga);
      const { nome, lidos } = await arvoreDaTabela(larga);
      const colunas = lidos.filter((no) => no.papel === 'columnheader').map((no) => no.nome);
      const linhas = lidos.filter((no) => no.papel === 'rowheader').map((no) => no.nome);
      const celulas = lidos.filter((no) => no.papel.endsWith('cell')).map((no) => no.nome);
      assert(
        `leitor de tela, ${onde}: 15 cabeçalhos de coluna, um de linha por linha e nenhuma célula sem texto`,
        nome === textos.porMes && colunas.length === 15 && colunas.every(Boolean) && colunas.some((coluna) => coluna.includes(textos.seloMaisCaro)) &&
          linhas.length >= 7 && linhas.includes(textos.gasto) && linhas.includes(textos.saldo) && celulas.length === linhas.length * 14 && celulas.every(Boolean),
        JSON.stringify({ nome, colunas, linhas, celulas: celulas.length }),
      );
      await assertAxe(larga, `1440px, ${onde}`);
      await assertSemOverflow(larga, `1440px, ${onde}`);
      const rolagem = await larga.locator('.rolagem').evaluate((el) => el.scrollWidth - el.clientWidth);
      assert(`1440px, ${onde}: os 12 meses cabem sem rolar`, rolagem <= 0, `${rolagem}px a mais`);
      if (idioma === 'en') {
        const achados = acharPortugues([await larga.title(), ...(await larga.evaluate(lerTela))], SO_DO_PORTUGUES, []);
        assert(`inglês sem português, ${onde}`, achados.length === 0, JSON.stringify(achados));
      }
      await print(larga, `1440-${tema}-${idioma}`);
      await larga.setViewportSize({ width: 800, height: 900 });
      await assertSemOverflow(larga, `800px, ${onde}`);
      await larga.context().close();

      const celular = await visitante(locale, CHEIO, { largura: 360, tema });
      await abrirAno(celular);
      await assertSemOverflow(celular, `360px fechado, ${onde}`);
      assert(`360px, ${onde}: lista no lugar da tabela, com os meses recolhidos`, !(await celular.isVisible(id('tabela-ano'))) && (await celular.locator(`${id('lista-ano')} details[open]`).count()) === 0);
      await print(celular, `360-${tema}-${idioma}`);
      await celular.click(`${id('ano-lista-gasto')} summary`);
      const abertos = await celular.locator(`${id('ano-lista-gasto')} dl > div`).allInnerTexts();
      assert(`360px, ${onde}: abrir o gasto mostra os 12 meses e diz qual foi o mais caro`, abertos.length === 12 && abertos.filter((texto) => texto.includes(textos.seloMaisCaro)).length === 1, abertos.join(' | '));
      await celular.locator(`${id('lista-ano')} summary`).nth(1).click();
      assert(`360px, ${onde}: dentro de uma categoria nenhum mês é "o mais caro"`, (await celular.getByText(textos.seloMaisCaro, { exact: true }).filter({ visible: true }).count()) === 1);
      await assertAxe(celular, `360px aberto, ${onde}`);
      await assertSemOverflow(celular, `360px aberto, ${onde}`);
      await print(celular, `360-${tema}-${idioma}-aberto`);
      await celular.context().close();
    }
  }

  // --- Um mês só: sem colunas que repetem o mesmo número.
  const umMes = await visitante('pt-BR', csvDeExemplo(['2026-01']));
  await abrirAno(umMes);
  assert('um mês: só a coluna dele, e a frase explica', Object.values(await lerTabela(umMes)).every((valores) => valores.length === 1) && (await umMes.innerText(id('ano-frase'))).startsWith('Só janeiro de 2026'));
  assert('um ano só: sem seletor de ano', (await umMes.locator(id('select-ano')).count()) === 0);
  await assertAxe(umMes, 'um mês só');
  await print(umMes, '1440-claro-um-mes');
  await umMes.setViewportSize({ width: 360, height: 760 });
  await assertSemOverflow(umMes, '360px, um mês só');
  assert('um mês, 360px: a tabela curta cabe', await umMes.isVisible(id('tabela-ano')));
  await print(umMes, '360-claro-um-mes');

  // --- Tudo apagado em outra aba enquanto o ano está aberto: convite para importar.
  const outra = await umMes.context().newPage();
  await outra.addInitScript(() => localStorage.setItem('categorizador-transacoes:ajuda-vista', '1'));
  await outra.goto(url);
  await abrirRecolhido(outra, 'painel-backup-dados');
  await outra.click(id('botao-apagar-tudo'));
  await outra.click(id('botao-confirmar-apagar-tudo'));
  await umMes.waitForSelector(id('ano-vazio'));
  await assertAxe(umMes, 'ano sem transações');
  await assertSemOverflow(umMes, '360px, ano sem transações');
  await print(umMes, '360-claro-vazio');
  await umMes.click(id('botao-ano-importar'));
  await umMes.waitForSelector(id('estado-vazio'));
  assert('o convite leva de volta à tela de importar', await umMes.locator(id('input-csv')).count() === 1);
  await umMes.context().close();
} finally {
  await browser.close();
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
}

const ok = resultados.filter(Boolean).length;
console.log(`\nScore: ${ok}/${resultados.length}`);
process.exitCode = ok === resultados.length ? 0 : 1;
