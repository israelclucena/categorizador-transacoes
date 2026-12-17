// E2E do resumo por categoria abaixo da tabela de transações: importar o CSV de exemplo ->
// conferir total/quantidade/percentual por categoria na tabela de resumo ->
// corrigir a categoria de 1 transação -> conferir que o resumo atualizou
// (quantidade e total migraram de categoria) -> desfazer -> conferir que o
// resumo voltou ao estado original. Também confere 360px sem overflow e
// acessibilidade básica (caption + cabeçalhos). Sobe `ng serve`
// temporariamente e mata o servidor ao final (zero-serving).
//
// Playwright/Chromium: mesma convenção de scripts/capture-screenshots.mjs --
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
import { portaCompartilhada, subindoServidorProprio, matarServidorProprio } from './e2e-shared-server.mjs';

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

const port = portaCompartilhada() ?? Number(process.env.E2E_RESUMO_CATEGORIA_PORT ?? 4327);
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

// iu-select não é um <select> nativo -- o valor real vive no
// <md-outlined-select> (@material/web) projetado dentro, mesmo padrão já
// usado em e2e-fluxo-completo.mjs.
async function definirValorSelect(page, testid, valor) {
  await page.evaluate(
    ({ t, v }) => {
      const select = document.querySelector(`[data-testid="${t}"] md-outlined-select`);
      select.value = v;
      select.dispatchEvent(new Event('change', { bubbles: true }));
    },
    { t: testid, v: valor },
  );
}

async function linhaResumo(page, categoria) {
  const linha = page.locator(`[data-testid="resumo-mes-categoria-linha-${categoria}"]`);
  if ((await linha.count()) === 0) {
    return null;
  }
  const quantidadeTexto = await linha.locator('[data-label="Quantidade"]').textContent();
  const totalTexto = await linha.locator('[data-label="Total"]').textContent();
  return { quantidade: Number((quantidadeTexto ?? '').trim()), total: (totalTexto ?? '').trim() };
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
    const amostraCsv = path.join(root, 'public', 'dados-exemplo.csv');
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    // O painel "Como usar" abre sozinho na primeira visita e intercepta
    // cliques deste fluxo, que não testa onboarding -- marca como já visto
    // antes de navegar, igual a um usuário que já passou por ele.
    await page.addInitScript(() => {
      localStorage.setItem('categorizador-transacoes:ajuda-vista', '1');
    });
    await page.goto(url);

    await page.setInputFiles('[data-testid="input-csv"]', amostraCsv);
    await page.waitForSelector('[data-testid="painel-conferencia"]');
    await page.click('[data-testid="botao-confirmar-importacao"]');
    await page.waitForSelector('.painel-tabela table');

    await page.waitForSelector('[data-testid="tabela-resumo-mes-categoria"]');
    assert(
      'o resumo por categoria aparece abaixo da tabela de transações, depois de importar',
      await page.locator('[data-testid="tabela-resumo-mes-categoria"]').isVisible(),
    );

    const tabela = page.locator('[data-testid="tabela-resumo-mes-categoria"]');
    assert(
      'a tabela de resumo tem caption acessível (não vazia)',
      ((await tabela.locator('caption').textContent()) ?? '').trim().length > 0,
    );
    const cabecalhos = await tabela.locator('thead th').allTextContents();
    assert(
      'a tabela de resumo tem cabeçalhos Categoria/Total/Quantidade/% do recorte',
      cabecalhos.map((c) => c.trim()).join('|') === 'Categoria|Total|Quantidade|% do recorte',
      `cabecalhos=${JSON.stringify(cabecalhos)}`,
    );

    // --- Estado ANTES da correção: dados-exemplo.csv tem 3 transações de
    // Transporte (Uber, Posto, 99App) e 3 de Lazer (Netflix, Cinema, Spotify).
    const transporteAntes = await linhaResumo(page, 'Transporte');
    const lazerAntes = await linhaResumo(page, 'Lazer');
    assert('Transporte tem 3 transações antes da correção', transporteAntes?.quantidade === 3, JSON.stringify(transporteAntes));
    assert('Lazer tem 3 transações antes da correção', lazerAntes?.quantidade === 3, JSON.stringify(lazerAntes));

    // --- Corrige 1 transação: "Uber Trip Centro" (Transporte) -> Lazer
    await page.waitForSelector('.painel-tabela [data-testid^="categoria-"] md-outlined-select');
    const linhaUber = page.locator('.tabela-transacoes tbody tr', { hasText: 'Uber Trip Centro' });
    const testidUber = await linhaUber.locator('[data-testid^="categoria-"]').getAttribute('data-testid');
    await definirValorSelect(page, testidUber, 'Lazer');
    await page.waitForFunction(
      (t) => document.querySelector(`[data-testid="${t}"] md-outlined-select`)?.value === 'Lazer',
      testidUber,
    );

    // --- Confere que o RESUMO (não só a linha da transação) atualizou: a
    // quantidade e o total migraram de Transporte pra Lazer.
    await page.waitForFunction(
      () => document.querySelector('[data-testid="resumo-mes-categoria-linha-Transporte"]')
        ?.querySelector('[data-label="Quantidade"]')?.textContent?.trim() === '2',
    );
    const transporteDepois = await linhaResumo(page, 'Transporte');
    const lazerDepois = await linhaResumo(page, 'Lazer');
    assert(
      'após corrigir, Transporte cai para 2 transações no resumo',
      transporteDepois?.quantidade === 2,
      JSON.stringify(transporteDepois),
    );
    assert(
      'após corrigir, Lazer sobe para 4 transações no resumo',
      lazerDepois?.quantidade === 4,
      JSON.stringify(lazerDepois),
    );
    assert(
      'o total de Transporte no resumo muda (não fica igual ao de antes)',
      transporteDepois?.total !== transporteAntes?.total,
      `antes=${transporteAntes?.total} depois=${transporteDepois?.total}`,
    );
    assert(
      'o total de Lazer no resumo muda (não fica igual ao de antes)',
      lazerDepois?.total !== lazerAntes?.total,
      `antes=${lazerAntes?.total} depois=${lazerDepois?.total}`,
    );

    // --- Desfaz (Ctrl+Z): resumo tem que voltar exatamente ao estado original
    await page.keyboard.press('Control+z');
    await page.waitForFunction(
      () => document.querySelector('[data-testid="resumo-mes-categoria-linha-Transporte"]')
        ?.querySelector('[data-label="Quantidade"]')?.textContent?.trim() === '3',
    );
    const transporteDesfeito = await linhaResumo(page, 'Transporte');
    const lazerDesfeito = await linhaResumo(page, 'Lazer');
    assert(
      'desfazer (Ctrl+Z) devolve Transporte a 3 transações e ao total original no resumo',
      transporteDesfeito?.quantidade === 3 && transporteDesfeito?.total === transporteAntes?.total,
      JSON.stringify({ transporteDesfeito, transporteAntes }),
    );
    assert(
      'desfazer (Ctrl+Z) devolve Lazer a 3 transações e ao total original no resumo',
      lazerDesfeito?.quantidade === 3 && lazerDesfeito?.total === lazerAntes?.total,
      JSON.stringify({ lazerDesfeito, lazerAntes }),
    );

    await page.close();

    // --- Mobile 360px: resumo por categoria legível, sem overflow horizontal
    const pageMobile = await browser.newPage({ viewport: { width: 360, height: 760 } });
    await pageMobile.addInitScript(() => {
      localStorage.setItem('categorizador-transacoes:ajuda-vista', '1');
    });
    await pageMobile.goto(url);
    await pageMobile.setInputFiles('[data-testid="input-csv"]', amostraCsv);
    await pageMobile.waitForSelector('[data-testid="painel-conferencia"]');
    await pageMobile.click('[data-testid="botao-confirmar-importacao"]');
    await pageMobile.waitForSelector('[data-testid="tabela-resumo-mes-categoria"]');

    const semOverflow360 = await pageMobile.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    );
    assert('360px sem overflow horizontal com o resumo por categoria visível', semOverflow360);

    assert(
      'em 360px o resumo por categoria continua visível (não cortado)',
      await pageMobile.locator('[data-testid="tabela-resumo-mes-categoria"]').isVisible(),
    );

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
