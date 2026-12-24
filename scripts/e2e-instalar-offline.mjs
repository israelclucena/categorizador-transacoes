// E2E de "funciona sem rede depois da primeira visita": serve o build de
// produção (dist/, service worker habilitado -- `ng serve` em modo
// desenvolvimento desliga o service worker via isDevMode()), abre a home
// pela primeira vez online (o service worker instala e pré-busca os
// recursos), recarrega pra ficar sob controle dele, CORTA A REDE de
// verdade (context.setOffline) e recarrega de novo -- a página inteira
// (shell + o exemplo de dados embutido) precisa vir só do cache do
// service worker, sem nenhum request de rede. Importa o exemplo offline e
// confere que o resumo aparece, igual a um usuário reabrindo o app sem
// internet.
//
// NÃO builda por conta própria -- rode `npm run build` antes (ver
// scripts/eval_instalar_como_app.py, que builda e chama este e2e).
//
// Playwright/Chromium: mesma convenção das demais suítes e2e deste
// projeto -- NUNCA roda `playwright install` aqui; reusa o Chromium já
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

/** Espera o service worker ficar ativo pra este escopo, com prazo (sem
 * prazo, uma falha real de registro trava o processo pra sempre). */
async function esperarServiceWorkerAtivo(page, prazoMs = 20000) {
  return page.evaluate(
    (prazo) =>
      Promise.race([
        navigator.serviceWorker.ready.then(() => true),
        new Promise((resolve) => setTimeout(() => resolve(false), prazo)),
      ]),
    prazoMs,
  );
}

/** Nomes `md-*` presentes na tela que o navegador não conhece (ficariam invisíveis, sem erro). */
async function componentesSemRegistro(page) {
  return page.evaluate(() => {
    const nomes = [];
    const visitar = (raiz) => {
      for (const el of raiz.querySelectorAll('*')) {
        if (el.localName.startsWith('md-') && !customElements.get(el.localName)) nomes.push(el.localName);
        if (el.shadowRoot) visitar(el.shadowRoot);
      }
    };
    visitar(document);
    return [...new Set(nomes)];
  });
}

async function assertComponentes(page, tela) {
  const faltando = await componentesSemRegistro(page);
  assert(`${tela}: todo componente do Material está registrado`, faltando.length === 0, faltando.join(', '));
}

const { server, port } = await startServer(0);
const url = `http://localhost:${port}/`;

try {
  const { chromium } = require(playwrightModule);
  const executablePath = resolveChromePath();
  const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });
  try {
    const context = await browser.newContext({ locale: 'pt-BR', viewport: { width: 1280, height: 900 } });
    const page = await context.newPage();
    const errosConsole = [];
    page.on('pageerror', (erro) => errosConsole.push(String(erro)));
    await page.addInitScript(() => {
      localStorage.setItem('categorizador-transacoes:ajuda-vista', '1');
    });

    // --- 1ª visita, online: o service worker registra e pré-busca o app shell + o exemplo embutido ---
    await page.goto(url);
    assert('1ª visita (online) ativa o service worker', await esperarServiceWorkerAtivo(page));

    // --- recarrega: esta navegação passa a ficar sob controle do service worker já ativo ---
    await page.reload();
    const controlado = await page.evaluate(() => !!navigator.serviceWorker.controller);
    assert('depois de recarregar (ainda online), a página fica sob controle do service worker', controlado);

    const jsBaixados = () =>
      page.evaluate(() => performance.getEntriesByType('resource').map((r) => r.name).filter((n) => n.endsWith('.js')).length);

    // --- corta a rede de verdade (não é só "offline visual": o contexto do navegador para de responder requests) ---
    await context.setOffline(true);
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));

    // --- recarrega offline: shell inteiro (JS/CSS/HTML/manifesto) precisa vir do cache do service worker ---
    await page.reload();
    assert(
      'recarregar offline não gera erro de página (shell veio do cache do service worker)',
      errosConsole.length === 0,
      errosConsole.join('; '),
    );
    assert('offline, logo após recarregar, mostra o estado vazio (app shell funcionando)', await page.locator('[data-testid="estado-vazio"]').isVisible());

    await assertComponentes(page, 'estado vazio');

    // --- importa o exemplo offline: fetch('dados-exemplo.csv') também precisa vir do cache (ver ngsw-config.json) ---
    await page.locator('[data-testid="botao-carregar-exemplo"]').click();
    await page.waitForSelector('[data-testid="painel-resumo"]', { timeout: 10000 });
    assert('offline, "Carregar dados de exemplo" chega no resumo', await page.locator('[data-testid="painel-resumo"]').isVisible());

    const linhasTabela = page.locator('.painel-tabela tbody tr');
    assert('offline, o resumo mostra transações importadas do exemplo', (await linhasTabela.count()) > 0, `total=${await linhasTabela.count()}`);

    // --- etiqueta e correção de categoria: mostram o chip removível e a lista de regras ---
    const etiqueta = page.locator('app-editor-etiquetas input').first();
    await etiqueta.fill('offline');
    await etiqueta.press('Enter');
    await page.locator('app-editor-etiquetas md-input-chip').first().waitFor({ timeout: 10000 });
    await page.evaluate(() => {
      const select = document.querySelector('.painel-tabela md-outlined-select');
      select.value = [...select.options].find((o) => o.value !== select.value).value;
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await page.locator('.tabela-regras md-icon-button').first().waitFor({ timeout: 10000 });
    await assertComponentes(page, 'lista, filtros e regras');

    // --- partes sob demanda, nunca abertas antes: só existem no cache do service worker ---
    let antes = await jsBaixados();
    await page.locator('[data-testid^="dividir-"]').first().click();
    await page.waitForSelector('[data-testid="painel-dividir-transacao"]', { timeout: 10000 });
    assert('offline, a divisão abre pela 1ª vez com o código vindo do cache', (await jsBaixados()) > antes);
    await assertComponentes(page, 'divisão');

    antes = await jsBaixados();
    await page.locator('[data-testid="botao-abrir-resumo-impressao"]').click();
    await page.waitForSelector('[data-testid="folha-resumo"]', { timeout: 10000 });
    assert('offline, o resumo para impressão abre pela 1ª vez com o código vindo do cache', (await jsBaixados()) > antes);
    await assertComponentes(page, 'resumo para impressão');

    assert('nenhum erro de página no fluxo offline inteiro', errosConsole.length === 0, errosConsole.join('; '));
    await page.close();
  } finally {
    await browser.close();
  }
} finally {
  if (server.listening) await new Promise((resolve) => server.close(resolve));
}

const total = resultados.length;
const ok = resultados.filter((r) => r.ok).length;
console.log(`\nScore: ${ok}/${total}`);
process.exitCode = ok === total ? 0 : 1;
