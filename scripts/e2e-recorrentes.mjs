// E2E do bloco "Todo mês" (cobranças recorrentes): importa um extrato com 3 meses sintéticos
// (Netflix.com e Internet Exemplo recorrentes em valor estável, Mercado Exemplo com valores que
// variam demais pra ser assinatura, Salario Exemplo como receita) e prova de ponta a ponta que
// (a) só as 2 cobranças realmente recorrentes aparecem, (b) o total mensal e a projeção de 12
// meses batem, (c) "Não é recorrente" é alcançável só de teclado e remove o item, e (d) a escolha
// persiste depois de recarregar a página (mesmo localStorage).
// Mesma convenção de zero-serving/Chromium compartilhado das demais suites e2e deste projeto
// (ver e2e-fluxo-completo.mjs).
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolvePlaywrightModule } from './ng-m3-root.mjs';
import { portaCompartilhada, subindoServidorProprio, matarServidorProprio } from './e2e-shared-server.mjs';

const require = createRequire(import.meta.url);
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const fixturesDir = path.join(root, 'fixtures', 'recorrentes');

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

const port = portaCompartilhada() ?? Number(process.env.E2E_PORT ?? 4332);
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

async function tabAte(page, testid, max = 80) {
  for (let i = 0; i < max; i++) {
    const chegou = await page.evaluate(
      (id) => document.activeElement?.closest(`[data-testid^="${id}"]`) != null,
      testid,
    );
    if (chegou) return true;
    await page.keyboard.press('Tab');
  }
  return false;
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
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    await page.addInitScript(() => {
      localStorage.setItem('categorizador-transacoes:ajuda-vista', '1');
    });
    await page.goto(url);

    // --- Importa os 3 meses sintéticos de uma vez
    await page.setInputFiles('[data-testid="input-csv"]', path.join(fixturesDir, 'tres-meses.csv'));
    await page.waitForSelector('[data-testid="painel-conferencia"]');
    await page.click('[data-testid="botao-confirmar-importacao"]');
    await page.waitForFunction(() => document.querySelectorAll('.painel-tabela tbody tr').length === 12);

    const painel = page.locator('[data-testid="painel-recorrentes"]');
    await painel.waitFor();
    const itens = page.locator('[data-testid="recorrentes-lista"] li');
    assert('bloco "Todo mês" mostra exatamente 2 recorrentes (Netflix.com e Internet Exemplo)', (await itens.count()) === 2, String(await itens.count()));

    const textoPainel = await painel.innerText();
    assert('Netflix.com aparece como recorrente', textoPainel.includes('Netflix.com'), textoPainel);
    assert('Internet Exemplo aparece como recorrente', textoPainel.toLowerCase().includes('internet exemplo'), textoPainel);
    assert('Mercado Exemplo (valores variam demais) NÃO aparece como recorrente', !textoPainel.includes('Mercado'), textoPainel);
    assert('Salario Exemplo (receita) NÃO aparece como recorrente', !textoPainel.includes('Salario') && !textoPainel.includes('Salário'), textoPainel);

    const totais = await page.locator('[data-testid="recorrentes-totais"]').innerText();
    assert('total mensal soma Netflix (39,90) + Internet (99,90) = 139,80', totais.includes('139.80') || totais.includes('139,80'), totais);
    assert('total em 12 meses é 139,80 x 12 = 1.677,60', totais.includes('1,677.60') || totais.includes('1.677,60'), totais);

    assert(
      'cada recorrente mostra "3 meses seguidos" (out, nov, dez)',
      (await painel.innerText()).match(/3 meses seguidos/g)?.length === 2,
      textoPainel,
    );

    // --- "Não é recorrente" alcançável só de teclado (Tab até o botão, Enter), para o item do Netflix
    const chegouNoDispensarNetflix = await tabAte(page, 'botao-dispensar-recorrente-netflix');
    assert('Tab chega no botão "Não é recorrente" do Netflix', chegouNoDispensarNetflix);
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.querySelectorAll('[data-testid="recorrentes-lista"] li').length === 1);
    const itensApos = page.locator('[data-testid="recorrentes-lista"] li');
    assert('depois de dispensar por teclado, só sobra 1 recorrente', (await itensApos.count()) === 1, String(await itensApos.count()));
    assert('o item que sobrou é o Internet Exemplo, não o Netflix', (await painel.innerText()).toLowerCase().includes('internet exemplo'));

    const anuncio = await page.locator('[data-testid="anuncio-correcao"]').innerText();
    assert(
      'leitor de tela: região aria-live anuncia "Netflix.com" marcada como não recorrente',
      anuncio.includes('Netflix.com') && anuncio.toLowerCase().includes('não recorrente'),
      anuncio,
    );

    // --- Escolha persiste depois de recarregar a página (mesmo localStorage)
    await page.reload();
    await page.waitForSelector('[data-testid="painel-recorrentes"]');
    const itensAposReload = page.locator('[data-testid="recorrentes-lista"] li');
    assert('Netflix dispensado continua fora da lista depois de recarregar a página', (await itensAposReload.count()) === 1, String(await itensAposReload.count()));

    // --- 360px: o bloco "Todo mês" não causa overflow horizontal
    const pageMobile = await browser.newPage({ viewport: { width: 360, height: 760 } });
    await pageMobile.addInitScript(() => {
      localStorage.setItem('categorizador-transacoes:ajuda-vista', '1');
    });
    await pageMobile.goto(url);
    await pageMobile.setInputFiles('[data-testid="input-csv"]', path.join(fixturesDir, 'tres-meses.csv'));
    await pageMobile.waitForSelector('[data-testid="painel-conferencia"]');
    await pageMobile.click('[data-testid="botao-confirmar-importacao"]');
    await pageMobile.waitForSelector('[data-testid="painel-recorrentes"]');
    const semOverflow360 = await pageMobile.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    );
    assert('360px sem overflow horizontal com o bloco "Todo mês" visível', semOverflow360);
    await pageMobile.close();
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
