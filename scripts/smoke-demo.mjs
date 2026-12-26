// Smoke do build estático: serve dist/categorizador-transacoes/browser numa
// porta efêmera (em processo, sem subprocesso), abre a home com Playwright
// real e importa o
// CSV de exemplo -- prova que o build gerado por `npm run build` funciona
// fora do `ng serve` (base href relativo). Fecha o servidor e o browser ao
// final (zero-serving); NÃO builda por conta própria, rode `npm run build`
// antes.
//
// Playwright/Chromium: mesma convenção de scripts/e2e-fluxo-completo.mjs --
// NUNCA roda `playwright install` neste projeto; reusa o Chromium já
// instalado no ng-m3 (PW_PLAYWRIGHT/PW_EXECUTABLE) a partir do cache
// compartilhado ~/.cache/ms-playwright.
import { createRequire } from 'node:module';
import { readFileSync, readdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from './serve-dist.mjs';
import { apareceu } from './e2e-shared-server.mjs';
import { resolvePlaywrightModule } from './ng-m3-root.mjs';

const require = createRequire(import.meta.url);
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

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

const { server, port } = await startServer(0);
const url = `http://localhost:${port}/`;

try {
  const { chromium } = require(playwrightModule);
  const executablePath = resolveChromePath();
  const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage({ locale: 'pt-BR' });
    const errosConsole = [];
    page.on('pageerror', (erro) => errosConsole.push(String(erro)));
    // O painel "Como usar" abre sozinho na primeira visita e a
    // sobreposição dele intercepta os cliques deste fluxo -- marca como já
    // visto antes de navegar, igual a um usuário que já passou por ele. A
    // primeira visita em si é coberta por scripts/e2e-ajuda-atalhos.mjs.
    await page.addInitScript(() => {
      localStorage.setItem('categorizador-transacoes:ajuda-vista', '1');
    });
    await page.goto(url);

    assert(
      'home do build estático abre sem erro de página (base href relativo resolve JS/CSS)',
      errosConsole.length === 0,
      errosConsole.join('; '),
    );
    assert('estado inicial mostra mensagem de "nenhuma transação"', await apareceu(page, '.estado-vazio'));

    const amostraCsv = path.join(root, 'public', 'dados-exemplo.csv');
    const linhasAmostra = readFileSync(amostraCsv, 'utf8').trim().split(/\r?\n/).slice(1);

    await page.setInputFiles('[data-testid="input-csv"]', amostraCsv);
    // A seleção do arquivo abre a conferência de colunas; só depois de
    // confirmar a tabela de transações existe. Antes este smoke contava
    // `tbody tr` solto SEM confirmar e dava 15 por coincidência (3 do
    // mapeamento + 5 da prévia + 7 de categorias) -- nunca olhou a tabela de
    // transações. Agora confirma e conta só `.painel-tabela`.
    await page.waitForSelector('[data-testid="painel-conferencia"]');
    await page.click('[data-testid="botao-confirmar-importacao"]');
    await page.waitForSelector('.painel-tabela table');

    const linhasTabela = page.locator('.painel-tabela tbody tr');
    assert(
      'importar o CSV de exemplo no build estático preenche a tabela',
      (await linhasTabela.count()) === linhasAmostra.length,
      `esperado ${linhasAmostra.length}, obtido ${await linhasTabela.count()}`,
    );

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
