// E2E do histórico de importações: importa 2 extratos, desfaz o 1º e recarrega; mexe numa transação e
// confere a pergunta com a contagem; Ctrl+Z traz de volta; reimporta sem repetidas; outra aba aberta
// acompanha; transação salva antes de o histórico existir aparece como "antes do histórico". Tudo de novo
// só com o teclado, axe e 360px nos 2 temas e nos 2 idiomas. Dados sintéticos, montados aqui mesmo. Sobe
// `ng serve` temporariamente e mata o servidor ao final.
//
// Playwright/Chromium: mesma convenção dos demais scripts/e2e-*.mjs --
// NUNCA roda `playwright install` neste projeto; reusa o Chromium já
// instalado no ng-m3 (PW_PLAYWRIGHT/PW_EXECUTABLE) a partir do cache
// compartilhado ~/.cache/ms-playwright.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolvePlaywrightModule } from './ng-m3-root.mjs';
import { portaCompartilhada, subindoServidorProprio, matarServidorProprio, abrirRecolhido } from './e2e-shared-server.mjs';

const require = createRequire(import.meta.url);
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

const playwrightModule = resolvePlaywrightModule(root);

function resolveChromePath() {
  if (process.env.PW_EXECUTABLE) return process.env.PW_EXECUTABLE;
  if (process.env.PW_CHROME) return process.env.PW_CHROME;
  const pwCache = path.join(os.homedir(), '.cache', 'ms-playwright');
  const dir = readdirSync(pwCache)
    .filter((d) => d.startsWith('chromium-') && !d.includes('headless'))
    .sort()
    .pop();
  if (!dir) {
    throw new Error(
      `nenhum chromium-* encontrado em ${pwCache} -- NÃO rode "playwright install" ` +
        'neste cache compartilhado; defina PW_EXECUTABLE ou instale num ' +
        'PLAYWRIGHT_BROWSERS_PATH próprio.',
    );
  }
  return path.join(pwCache, dir, 'chrome-linux64', 'chrome');
}

const port = portaCompartilhada() ?? Number(process.env.E2E_HISTORICO_IMPORTACOES_PORT ?? 4347);
const url = `http://localhost:${port}`;

function waitForServer(target, tentativas = 60) {
  return new Promise((resolve, reject) => {
    const tentar = async (restantes) => {
      try {
        const resposta = await fetch(target);
        if (resposta.ok) return resolve();
      } catch {
        // servidor ainda não está de pé
      }
      if (restantes <= 0) return reject(new Error('timeout aguardando ng serve'));
      await delay(1000);
      tentar(restantes - 1);
    };
    tentar(tentativas);
  });
}

const resultados = [];
function assert(nome, condicao, detalhe = '') {
  resultados.push({ nome, ok: !!condicao, detalhe });
  const status = condicao ? 'OK' : 'FALHOU';
  console.log(`[${status}] ${nome}${detalhe && !condicao ? ` — ${detalhe}` : ''}`);
}

const NOVEMBRO = 'data,descricao,valor\n2026-11-02,Uber Trip,-20.00\n2026-11-20,Mercado Central,-100.00\n2026-11-25,Farmacia Boa,-30.00';
const SOBREPOSTO = 'data,descricao,valor\n2026-11-20,Mercado Central,-100.00\n2026-11-25,Farmacia Boa,-30.00\n2026-12-03,Cinema Exemplo,-40.00';
const DEZEMBRO = 'data,descricao,valor\n2026-12-05,Padaria Sol,-8.00\n2026-12-06,Aluguel,-900.00';
const AXE_PATH = require.resolve('axe-core');

async function assertAxe(pagina, onde) {
  await pagina.waitForTimeout(350); // animações do Material assentarem
  await pagina.addScriptTag({ path: AXE_PATH });
  const violacoes = await pagina.evaluate(async () => {
    const { violations } = await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } });
    return violations.map((v) => `${v.id}: ${v.nodes.map((no) => no.target.join(' ')).join(', ')}`);
  });
  assert(`axe sem violação: ${onde}`, violacoes.length === 0, violacoes.join(' | '));
}

const servidor = subindoServidorProprio()
  ? spawn('npx', ['ng', 'serve', '--port', String(port), '--no-live-reload', '--no-hmr'], {
      cwd: root,
      detached: true,
      stdio: 'ignore',
    })
  : null;

async function main() {
  await waitForServer(url);

  const { chromium } = require(playwrightModule);
  const executablePath = resolveChromePath();
  const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });
  try {
    const contextoPrincipal = await browser.newContext({ locale: 'pt-BR', viewport: { width: 1440, height: 900 } });
    const page = await contextoPrincipal.newPage();
    await page.addInitScript(() => {
      localStorage.setItem('categorizador-transacoes:ajuda-vista', '1');
    });
    await page.goto(url);

    const id = (testid) => `[data-testid="${testid}"]`;
    const linhas = page.locator('.tabela-transacoes tbody tr');
    const importar = async (pagina, nome, conteudo) => {
      await pagina.setInputFiles(id('input-csv'), { name: nome, mimeType: 'text/csv', buffer: Buffer.from(conteudo, 'utf8') });
      await pagina.waitForSelector(id('painel-conferencia'));
      await pagina.click(id('botao-confirmar-importacao'));
      await pagina.waitForSelector(id('painel-conferencia'), { state: 'detached' });
    };
    const esperarTotal = (pagina, total) =>
      pagina.waitForFunction((n) => document.querySelectorAll('.tabela-transacoes tbody tr').length === n, total);
    const item = (pagina, nome) => pagina.locator(id('historico-item')).filter({ hasText: nome });
    const desfazer = (pagina, nome) => item(pagina, nome).locator('[data-testid^="desfazer-importacao-"]').click();
    const focado = (pagina) => pagina.evaluate(() => document.activeElement?.closest('[data-testid]')?.getAttribute('data-testid') ?? document.activeElement?.tagName);

    // --- Duas importações, desfaz a 1ª, recarrega.
    await importar(page, 'novembro.csv', NOVEMBRO);
    await importar(page, 'dezembro.csv', DEZEMBRO);
    await esperarTotal(page, 5);
    await abrirRecolhido(page, 'painel-historico-importacoes');
    const texto = await page.innerText(id('historico-lista'));
    assert('o histórico mostra os 2 arquivos, o mais recente primeiro', texto.indexOf('dezembro.csv') < texto.indexOf('novembro.csv') && texto.includes('3 transações entraram'), texto);
    assert('e a data com a hora', /\d{2}\/\d{2}\/\d{4}, \d{2}:\d{2}/.test(texto), texto);
    await desfazer(page, 'novembro.csv');
    await esperarTotal(page, 2);
    assert('desfazer a 1ª deixa só as da 2ª', (await linhas.filter({ hasText: 'Padaria Sol' }).count()) === 1 && (await linhas.filter({ hasText: 'Uber' }).count()) === 0);
    assert('o que aconteceu é anunciado', (await page.innerText(id('anuncio-correcao'))).includes('Importação de novembro.csv desfeita: 3 transações'));
    await page.reload();
    await page.waitForSelector('.tabela-transacoes');
    assert('recarregar mantém: a 1ª continua fora', (await linhas.count()) === 2, `obtido ${await linhas.count()}`);

    // --- Reimportar não acusa repetida; o que a pessoa alterou pede confirmação.
    await page.setInputFiles(id('input-csv'), { name: 'novembro.csv', mimeType: 'text/csv', buffer: Buffer.from(NOVEMBRO) });
    await page.waitForSelector(id('painel-conferencia'));
    assert('importar de novo o arquivo desfeito não acusa repetidas', (await page.locator(id('aviso-transacoes-repetidas')).count()) === 0);
    await abrirRecolhido(page, 'painel-historico-importacoes');
    assert('com o arquivo aberto, o histórico avisa e desliga o botão', (await page.locator(id('historico-bloqueado')).count()) === 1);
    await page.click(id('botao-confirmar-importacao'));
    await esperarTotal(page, 5);
    const linhaUber = linhas.filter({ hasText: 'Uber' });
    const campo = linhaUber.locator('app-editor-etiquetas input');
    await campo.fill('viagem');
    await campo.press('Enter');
    await linhaUber.locator('[data-testid^="etiqueta-"]').first().waitFor();
    await desfazer(page, 'novembro.csv');
    const pergunta = page.locator(id('confirmacao-desfazer-importacao'));
    await pergunta.waitFor();
    assert('com 1 alterada, pergunta e diz a contagem', (await pergunta.innerText()).includes('Você mexeu em 1 delas'), await pergunta.innerText());
    assert('nada saiu antes da confirmação', (await linhas.count()) === 5);
    await assertAxe(page, 'pergunta aberta');
    if (process.env.PRINTS_DIR) {
      await page.locator('.grade-dois').screenshot({ path: path.join(process.env.PRINTS_DIR, 'historico-desktop.png') });
    }

    // --- Só com o teclado: cancelar volta ao botão, confirmar leva ao título do painel.
    assert('o foco vai para a pergunta', (await focado(page)) === 'confirmacao-desfazer-importacao', await focado(page));
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await pergunta.waitFor({ state: 'detached' });
    await page.waitForFunction(() => document.activeElement?.closest('[data-testid^="desfazer-importacao-"]'));
    assert('Tab, Tab, Enter cancela e o foco volta ao botão', (await linhas.count()) === 5);
    await page.keyboard.press('Enter');
    await pergunta.waitFor();
    await page.waitForFunction(() => document.activeElement?.getAttribute('data-testid') === 'confirmacao-desfazer-importacao');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await esperarTotal(page, 2);
    await page.waitForFunction(() => document.activeElement?.tagName === 'SUMMARY');
    assert('Enter, Tab, Enter desfaz e o foco fica no título do painel', (await linhas.count()) === 2);

    // --- Ctrl+Z traz de volta com a etiqueta, e a outra aba acompanha.
    const outra = await contextoPrincipal.newPage();
    await outra.goto(url);
    await esperarTotal(outra, 2);
    await page.bringToFront();
    await page.keyboard.press('Control+z');
    await esperarTotal(page, 5);
    assert('Ctrl+Z traz a importação de volta, com a etiqueta', (await linhas.filter({ hasText: 'Uber' }).locator('[data-testid^="etiqueta-"]').count()) > 0);
    await esperarTotal(outra, 5);
    assert('a outra aba acompanha', (await outra.locator(id('historico-item')).count()) === 2);
    await desfazer(page, 'dezembro.csv');
    await esperarTotal(outra, 3);
    assert('desfazer aqui tira também na outra aba', (await outra.locator(id('historico-item')).count()) === 1);
    await outra.close();

    // --- Dado salvo antes de o histórico existir.
    await page.evaluate(() => {
      const chave = 'categorizador-transacoes:transacoes';
      const salvo = JSON.parse(localStorage.getItem(chave));
      salvo.dados.forEach((transacao) => delete transacao.importacao);
      localStorage.setItem(chave, JSON.stringify(salvo));
      localStorage.removeItem('categorizador-transacoes:importacoes');
    });
    await page.reload();
    await page.waitForSelector('.tabela-transacoes');
    await abrirRecolhido(page, 'painel-historico-importacoes');
    assert('transações antigas abrem e aparecem como "antes do histórico"', (await linhas.count()) === 3 && (await page.innerText(id('historico-sem-registro'))).includes('3 transações'));

    // --- 360px e axe, nos 2 temas e nos 2 idiomas.
    for (const locale of ['pt-BR', 'en-US']) {
      for (const tema of ['light', 'dark']) {
        const contexto = await browser.newContext({ locale, colorScheme: tema, viewport: { width: 360, height: 760 } });
        const celular = await contexto.newPage();
        await celular.addInitScript(() => localStorage.setItem('categorizador-transacoes:ajuda-vista', '1'));
        await celular.goto(url);
        await importar(celular, 'extrato-da-conta-conjunta-com-um-nome-bem-comprido-de-novembro-de-2026.csv', NOVEMBRO);
        await importar(celular, 'sobreposto.csv', SOBREPOSTO);
        await abrirRecolhido(celular, 'painel-historico-importacoes');
        await desfazer(celular, 'extrato-da-conta');
        await celular.waitForSelector(id('confirmacao-desfazer-importacao'));
        const [conteudo, tela] = await celular.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
        assert(`360px sem overflow: ${locale}, ${tema}`, conteudo <= tela, `${conteudo}px em ${tela}px`);
        await assertAxe(celular, `${locale}, ${tema}`);
        if (process.env.PRINTS_DIR) {
          await celular.locator(id('painel-historico-importacoes')).screenshot({ path: path.join(process.env.PRINTS_DIR, `historico-360-${locale}-${tema}.png`) });
        }
        await contexto.close();
      }
    }
    await page.close();
  } finally {
    await browser.close();
  }
}

try {
  await main();
} finally {
  matarServidorProprio(servidor, port, spawn);
}

const total = resultados.length;
const ok = resultados.filter((r) => r.ok).length;
console.log(`\nScore: ${ok}/${total}`);
process.exitCode = ok === total ? 0 : 1;
