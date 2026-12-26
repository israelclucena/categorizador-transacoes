// Smoke do build publicável em página estática: serve dist/pages/
// (gerado por `npm run build:pages`) montado num SUBCAMINHO fixo, igual a
// um projeto no GitHub Pages (https://usuario.github.io/<repo>/) em vez da
// raiz do domínio -- prova que BASE_HREF realmente funciona fora da raiz,
// não só no "./ " padrão. Abre a apresentação (entrada do site) com
// Playwright real, segue o link "Abrir demo" até o app Angular dentro de
// app/, e confere que as duas páginas carregam sem erro de console nesse
// subcaminho. NÃO builda por conta própria -- rode `npm run build:pages`
// com o BASE_HREF desejado antes. Fecha servidor e browser ao final
// (zero-serving).
//
// Playwright/Chromium: mesma convenção de scripts/smoke-demo.mjs -- NUNCA
// roda `playwright install` neste projeto; reusa o Chromium já instalado
// no ng-m3 (PW_PLAYWRIGHT/PW_EXECUTABLE) via cache compartilhado
// ~/.cache/ms-playwright.
//
// Variáveis de ambiente:
//   MOUNT_PREFIX   subcaminho onde dist/pages/ é servido (ex.:
//                  "/categorizador-transacoes"). Padrão: "" (raiz).
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { existsSync, readdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { apareceu } from './e2e-shared-server.mjs';
import { resolvePlaywrightModule } from './ng-m3-root.mjs';

const require = createRequire(import.meta.url);
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const pagesDir = path.join(root, 'dist', 'pages');
const mountPrefix = (process.env.MOUNT_PREFIX ?? '').replace(/\/$/, '');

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

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.ico': 'image/x-icon',
  '.png': 'image/png',
  '.json': 'application/json; charset=utf-8',
};

// Servidor estático simples, só pra este smoke: monta pagesDir sob
// mountPrefix (igual a um host de página estática servindo um projeto num
// subcaminho) e cai pra 404.html (status 404, igual ao GitHub Pages de
// verdade) em qualquer caminho fora do prefixo ou inexistente.
function startServer() {
  if (!existsSync(path.join(pagesDir, 'index.html'))) {
    return Promise.reject(new Error(`"index.html" não encontrado em ${pagesDir} -- rode "npm run build:pages" antes.`));
  }
  const server = createServer(async (req, res) => {
    try {
      const urlPath = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
      if (mountPrefix && urlPath !== mountPrefix && !urlPath.startsWith(`${mountPrefix}/`)) {
        const corpo404 = await readFile(path.join(pagesDir, '404.html'));
        res.writeHead(404, { 'Content-Type': MIME['.html'] }).end(corpo404);
        return;
      }
      const semPrefixo = mountPrefix ? urlPath.slice(mountPrefix.length) : urlPath;
      let filePath = path.join(pagesDir, semPrefixo === '' || semPrefixo === '/' ? 'index.html' : `.${semPrefixo}`);
      if (!filePath.startsWith(pagesDir)) {
        res.writeHead(403).end('forbidden');
        return;
      }
      let info;
      try {
        info = await stat(filePath);
        if (info.isDirectory()) filePath = path.join(filePath, 'index.html');
      } catch {
        const corpo404 = await readFile(path.join(pagesDir, '404.html'));
        res.writeHead(404, { 'Content-Type': MIME['.html'] }).end(corpo404);
        return;
      }
      const body = await readFile(filePath);
      const ext = path.extname(filePath);
      res.writeHead(200, { 'Content-Type': MIME[ext] ?? 'application/octet-stream' });
      res.end(body);
    } catch (erro) {
      res.writeHead(500).end(String(erro));
    }
  });
  return new Promise((resolve, reject) => {
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

const resultados = [];
function assert(nome, condicao, detalhe = '') {
  resultados.push({ nome, ok: !!condicao, detalhe });
  const status = condicao ? 'OK' : 'FALHOU';
  console.log(`[${status}] ${nome}${detalhe && !condicao ? ` — ${detalhe}` : ''}`);
}

const { server, port } = await startServer();
const baseUrl = `http://127.0.0.1:${port}${mountPrefix}/`;

try {
  const { chromium } = require(playwrightModule);
  const executablePath = resolveChromePath();
  const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage({ locale: 'pt-BR' });
    const errosConsole = [];
    page.on('pageerror', (erro) => errosConsole.push(String(erro)));

    await page.goto(baseUrl);
    assert(
      `apresentação (entrada) abre sem erro em ${baseUrl}`,
      errosConsole.length === 0,
      errosConsole.join('; '),
    );
    assert('apresentação mostra o hero (o que o app faz)', await page.locator('.hero h1').isVisible());

    const linkDemo = page.locator('a[href="app/index.html"]').first();
    assert('apresentação linka a demo via "app/index.html"', (await linkDemo.count()) > 0);

    errosConsole.length = 0;
    await linkDemo.click();
    await page.waitForLoadState('load');
    assert(
      `demo (app/) abre sem erro em ${page.url()}`,
      errosConsole.length === 0,
      errosConsole.join('; '),
    );
    assert(
      'URL da demo fica dentro do subcaminho esperado (app/index.html)',
      page.url() === `${baseUrl}app/index.html`,
      page.url(),
    );
    assert('demo carrega de fato (estado inicial do app visível)', await apareceu(page, '.estado-vazio'));

    await page.close();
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
