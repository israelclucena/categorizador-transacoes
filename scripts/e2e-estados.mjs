// E2E dos 4 estados da tela principal (vazio, carregando,
// erro, com dados). Verifica contraste AA e ausência de overflow em 360px
// para vazio/carregando/erro, e gera os 3 screenshots de portfólio desses
// estados em docs/screenshots/. Sobe `ng serve` temporariamente e mata o
// servidor ao final (zero-serving).
//
// Playwright/Chromium: mesma convenção de scripts/e2e-fluxo-completo.mjs --
// NUNCA roda `playwright install` neste projeto; reusa o Chromium já
// instalado no ng-m3 (PW_PLAYWRIGHT/PW_EXECUTABLE) a partir do cache
// compartilhado ~/.cache/ms-playwright.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { mkdirSync, readdirSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolvePlaywrightModule } from './ng-m3-root.mjs';
import { portaCompartilhada, subindoServidorProprio, matarServidorProprio } from './e2e-shared-server.mjs';

const require = createRequire(import.meta.url);
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const outDir = path.join(root, 'docs', 'screenshots');
mkdirSync(outDir, { recursive: true });

// Resolve já no topo: sem Playwright o script falha (ou pula, só com
// EVALS_PERMITIR_PULO=1) antes de subir qualquer servidor.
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

const port = portaCompartilhada() ?? Number(process.env.E2E_ESTADOS_PORT ?? 4323);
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

function parseRgb(corTexto) {
  const m = corTexto.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : [255, 255, 255];
}

function luminanciaRelativa([r, g, b]) {
  const [R, G, B] = [r, g, b].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * R + 0.7152 * G + 0.0722 * B;
}

function razaoContraste(rgbA, rgbB) {
  const la = luminanciaRelativa(rgbA);
  const lb = luminanciaRelativa(rgbB);
  const [claro, escuro] = la > lb ? [la, lb] : [lb, la];
  return (claro + 0.05) / (escuro + 0.05);
}

async function coresEfetivas(page, selector) {
  return page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const estiloTexto = getComputedStyle(el);
    let bgEl = el;
    let fundo = getComputedStyle(bgEl).backgroundColor;
    while ((fundo === 'rgba(0, 0, 0, 0)' || fundo === 'transparent') && bgEl.parentElement) {
      bgEl = bgEl.parentElement;
      fundo = getComputedStyle(bgEl).backgroundColor;
    }
    return { cor: estiloTexto.color, fundo };
  }, selector);
}

async function assertContraste(page, nome, selector, minimo) {
  const cores = await coresEfetivas(page, selector);
  if (!cores) {
    assert(nome, false, `elemento não encontrado: ${selector}`);
    return;
  }
  const razao = razaoContraste(parseRgb(cores.cor), parseRgb(cores.fundo));
  assert(
    nome,
    razao >= minimo,
    `razão=${razao.toFixed(2)}:1 (mínimo ${minimo}:1) cor=${cores.cor} fundo=${cores.fundo}`,
  );
}

async function assertSemOverflow(page, nome) {
  const semOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
  );
  assert(nome, semOverflow);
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
    // --- Estado 1: vazio (primeira visita) ---
    const page = await browser.newPage({ locale: 'pt-BR', viewport: { width: 360, height: 760 } });
    // O painel "Como usar" abre sozinho na primeira visita e a
    // sobreposição dele intercepta os cliques deste fluxo -- marca como já
    // visto antes de navegar, igual a um usuário que já passou por ele. A
    // primeira visita em si é coberta por scripts/e2e-ajuda-atalhos.mjs.
    await page.addInitScript(() => {
      localStorage.setItem('categorizador-transacoes:ajuda-vista', '1');
    });
    await page.goto(url);

    assert('vazio: mensagem explicativa visível', await page.locator('[data-testid="estado-vazio"]').isVisible());
    assert(
      'vazio: botão "Carregar dados de exemplo" visível',
      await page.locator('[data-testid="botao-carregar-exemplo"]').isVisible(),
    );
    assert('vazio: nenhuma tela em branco (header visível)', await page.locator('h1').isVisible());
    await assertContraste(page, 'contraste AA (vazio): parágrafo explicativo', '.estado-vazio', 4.5);
    await assertSemOverflow(page, '360px sem overflow horizontal (vazio)');
    await page.screenshot({ path: path.join(outDir, 'mobile-360-vazio.png') });

    // --- Estado 2: carregando (atraso artificial no fetch do CSV de exemplo) ---
    await page.route('**/dados-exemplo.csv', async (route) => {
      await delay(1200);
      await route.continue();
    });
    await page.locator('[data-testid="botao-carregar-exemplo"]').click();
    await page.waitForSelector('[data-testid="estado-carregando"]');

    assert(
      'carregando: aparece enquanto busca o CSV de exemplo',
      await page.locator('[data-testid="estado-carregando"]').isVisible(),
    );
    await assertContraste(page, 'contraste AA (carregando): texto "Carregando arquivo…"', '.estado-carregando', 4.5);
    await assertSemOverflow(page, '360px sem overflow horizontal (carregando)');
    await page.screenshot({ path: path.join(outDir, 'mobile-360-carregando.png') });

    // `table`/`tbody tr` soltos não provam nada: a tabela de categorias existe
    // desde o estado vazio -- o alvo é a tabela de transações.
    await page.waitForSelector('.painel-tabela table');
    assert(
      'carregando: some depois de importar (dados de exemplo aparecem na tabela)',
      (await page.locator('.painel-tabela tbody tr').count()) > 0,
    );
    await page.unroute('**/dados-exemplo.csv');
    await page.close();

    // --- Estado 3: erro (fetch do CSV de exemplo falha) ---
    const pageErro = await browser.newPage({ locale: 'pt-BR', viewport: { width: 360, height: 760 } });
    await pageErro.route('**/dados-exemplo.csv', (route) => route.abort('failed'));
    await pageErro.addInitScript(() => {
      localStorage.setItem('categorizador-transacoes:ajuda-vista', '1');
    });
    await pageErro.goto(url);
    await pageErro.locator('[data-testid="botao-carregar-exemplo"]').click();
    await pageErro.waitForSelector('.mensagem-erro');

    const mensagemErro = await pageErro.locator('.mensagem-erro').textContent();
    assert(
      'erro: mensagem diz como corrigir (menciona o link de download alternativo)',
      !!mensagemErro && mensagemErro.includes('Baixar CSV de exemplo'),
      `mensagem="${mensagemErro}"`,
    );
    assert(
      'erro: sai do estado de carregando (não trava no spinner)',
      !(await pageErro.locator('[data-testid="estado-carregando"]').isVisible()),
    );
    await assertContraste(pageErro, 'contraste AA (erro): mensagem de erro', '.mensagem-erro', 4.5);
    await assertSemOverflow(pageErro, '360px sem overflow horizontal (erro)');
    await pageErro.screenshot({ path: path.join(outDir, 'mobile-360-erro.png') });
    await pageErro.close();

    console.log('Screenshots dos estados vazio/carregando/erro salvos em', outDir);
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
