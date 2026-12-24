// Smoke da landing estática de uma tela (public/apresentacao/) em pt e en.
// Serve public/apresentacao/
// numa porta efêmera (reusa startServer de serve-dist.mjs com rootDir
// próprio), abre as duas páginas num Chromium real em viewport 360px e
// verifica estrutura (3 passos, screenshot real carregada, link pra demo
// local), contraste AA e ausência de overflow horizontal. Fecha servidor
// e browser ao final (zero-serving).
//
// Playwright/Chromium: mesma convenção de scripts/e2e-fluxo-completo.mjs --
// NUNCA roda `playwright install` neste projeto; reusa o Chromium já
// instalado no ng-m3 (PW_PLAYWRIGHT/PW_EXECUTABLE) a partir do cache
// compartilhado ~/.cache/ms-playwright.
import { createRequire } from 'node:module';
import { readdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from './serve-dist.mjs';
import { resolvePlaywrightModule } from './ng-m3-root.mjs';

const require = createRequire(import.meta.url);
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const apresentacaoDir = path.join(root, 'public', 'apresentacao');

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
  assert(nome, razao >= minimo, `razão=${razao.toFixed(2)}:1 (mínimo ${minimo}:1) cor=${cores.cor} fundo=${cores.fundo}`);
}

async function assertSemOverflow(page, nome) {
  const semOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
  );
  assert(nome, semOverflow);
}

const { server, port } = await startServer(0, apresentacaoDir);
const baseUrl = `http://localhost:${port}`;

const PAGINAS = [
  { arquivo: 'index.html', nome: 'pt' },
  { arquivo: 'index.en.html', nome: 'en' },
];

try {
  const { chromium } = require(playwrightModule);
  const executablePath = resolveChromePath();
  const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });
  try {
    for (const { arquivo, nome } of PAGINAS) {
      const page = await browser.newPage({ locale: 'pt-BR', viewport: { width: 360, height: 760 } });
      const errosConsole = [];
      page.on('pageerror', (erro) => errosConsole.push(String(erro)));
      await page.goto(`${baseUrl}/${arquivo}`);

      assert(`[${nome}] abre sem erro de página`, errosConsole.length === 0, errosConsole.join('; '));
      assert(`[${nome}] título e tagline (o que o app faz) visíveis`, await page.locator('.hero h1').isVisible());
      assert(`[${nome}] exatamente 3 passos`, (await page.locator('.passo').count()) === 3, `count=${await page.locator('.passo').count()}`);

      const imagem = page.locator('.demo__captura img');
      assert(`[${nome}] captura da demo presente`, await imagem.isVisible());
      const larguraNatural = await imagem.evaluate((img) => img.naturalWidth);
      assert(`[${nome}] captura da demo carrega de fato (não é imagem quebrada)`, larguraNatural > 0, `naturalWidth=${larguraNatural}`);

      const linkDemo = page.locator('a[href="../index.html"]').first();
      assert(`[${nome}] link relativo pra demo local presente`, (await linkDemo.count()) > 0);

      await assertContraste(page, `[${nome}] contraste AA — tagline do hero`, '.hero__tagline', 4.5);
      await assertContraste(page, `[${nome}] contraste AA — texto do passo`, '.passo__texto', 4.5);
      await assertContraste(page, `[${nome}] contraste AA — botão CTA`, '.botao-cta', 4.5);
      await assertSemOverflow(page, `[${nome}] 360px sem overflow horizontal`);

      await page.close();
    }
  } finally {
    await browser.close();
  }
} finally {
  await new Promise((resolve) => server.close(resolve));
}

const total = resultados.length;
const ok = resultados.filter((r) => r.ok).length;
console.log(`\nScore: ${ok}/${total}`);
process.exitCode = ok === total ? 0 : 1;
