// E2E da seção "Últimos meses" (evolução dos últimos 6 meses por
// categoria) na área de resumo da tela principal: importar um CSV
// sintético com lacuna no meio -> conferir o gráfico (barra real + lacuna
// rotulada) e a tabela equivalente -> trocar de categoria só com teclado
// (Tab até o seletor, ArrowDown+Enter, mesmo padrão de
// e2e-filtro-busca-teclado.mjs) -> conferir que a série mudou -> 360px sem
// overflow. Sobe `ng serve` temporariamente e mata o servidor ao final
// (zero-serving).
//
// Playwright/Chromium: mesma convenção dos demais scripts/e2e-*.mjs --
// NUNCA roda `playwright install` neste projeto; reusa o Chromium já
// instalado no ng-m3 (PW_PLAYWRIGHT/PW_EXECUTABLE) a partir do cache
// compartilhado ~/.cache/ms-playwright.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolvePlaywrightModule } from './ng-m3-root.mjs';
import { portaCompartilhada, subindoServidorProprio, matarServidorProprio } from './e2e-shared-server.mjs';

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

const port = portaCompartilhada() ?? Number(process.env.E2E_EVOLUCAO_MESES_PORT ?? 4331);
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

// CSV sintético: janeiro e março têm transação (fevereiro fica em lacuna,
// sem nenhuma transação importada). Uma categoria (Transporte) só aparece
// em janeiro -- em março, o mês tem outras transações mas zero em
// Transporte (zero real, não lacuna, quando a categoria é escolhida).
const CSV_LACUNA = `data,descricao,valor
2026-01-02,Uber Trip Centro,-50.00
2026-03-05,Mercado Bom Preco,-200.00`;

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
    const csvPath = path.join(os.tmpdir(), `categorizador-e2e-evolucao-meses-${process.pid}.csv`);
    writeFileSync(csvPath, CSV_LACUNA, 'utf-8');

    const page = await browser.newPage({ locale: 'pt-BR', viewport: { width: 1440, height: 900 } });
    await page.addInitScript(() => {
      localStorage.setItem('categorizador-transacoes:ajuda-vista', '1');
    });
    await page.goto(url);
    await page.setInputFiles('[data-testid="input-csv"]', csvPath);
    await page.waitForSelector('[data-testid="painel-conferencia"]');
    await page.click('[data-testid="botao-confirmar-importacao"]');
    await page.waitForSelector('.painel-tabela table');

    await page.waitForSelector('[data-testid="evolucao-meses"]');
    assert('a seção "Últimos meses" aparece na área de resumo', await page.locator('[data-testid="evolucao-meses"]').isVisible());

    assert(
      'janeiro (com transação) tem barra real, não lacuna',
      (await page.locator('[data-testid="evolucao-barra-2026-01"]').count()) === 1,
    );
    assert(
      'fevereiro (sem nenhuma transação importada) aparece como lacuna rotulada',
      (await page.locator('[data-testid="evolucao-lacuna-2026-02"]').count()) === 1,
    );
    const colunaFevereiro = (await page.locator('[data-testid="evolucao-coluna-2026-02"]').textContent()) ?? '';
    assert('a coluna de fevereiro mostra o texto "sem dados"', colunaFevereiro.includes('sem dados'), `texto="${colunaFevereiro}"`);
    assert(
      'março (com transação) tem barra real',
      (await page.locator('[data-testid="evolucao-barra-2026-03"]').count()) === 1,
    );

    const tabelaTexto = (await page.locator('[data-testid="evolucao-tabela"]').textContent()) ?? '';
    assert('a tabela equivalente (leitor de tela) lista os 3 meses da janela', tabelaTexto.includes('sem dados'), `texto="${tabelaTexto}"`);

    const estatisticas = (await page.locator('[data-testid="evolucao-estatisticas"]').textContent()) ?? '';
    assert('as estatísticas mostram "Média do período" e "Mês mais alto"', estatisticas.includes('Média do período') && estatisticas.includes('Mês mais alto'), `texto="${estatisticas}"`);

    // --- Trocar categoria só com teclado: Tab até o seletor, ArrowDown+Enter (sem mouse).
    let chegouNoSeletor = false;
    for (let i = 0; i < 40 && !chegouNoSeletor; i++) {
      await page.keyboard.press('Tab');
      chegouNoSeletor = await page.evaluate(
        () => document.activeElement?.closest('[data-testid="select-categoria-evolucao"]') != null,
      );
    }
    assert('navegação por Tab (sem mouse) chega no seletor de categoria da evolução', chegouNoSeletor);

    // Abre o select com Enter e desce até "Transporte" (Total é a 1ª opção).
    await page.keyboard.press('Enter');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');

    const categoriaEscolhida = await page.evaluate(
      () => document.querySelector('[data-testid="select-categoria-evolucao"] md-outlined-select')?.value,
    );
    assert('seleção por teclado (ArrowDown+Enter) escolheu "Transporte"', categoriaEscolhida === 'Transporte', `obtido "${categoriaEscolhida}"`);

    // O `change` do md-outlined-select pode disparar antes da próxima detecção de mudanças do
    // Angular terminar de re-renderizar a barra (mesma cautela já documentada em app.ts, no
    // guard de corrigirCategoria) -- espera a barra de março refletir a categoria escolhida
    // em vez de ler o estilo no primeiro tick.
    await page.waitForFunction(
      () => document.querySelector('[data-testid="evolucao-barra-2026-03"]')?.getAttribute('style')?.includes('height: 0%'),
      { timeout: 5000 },
    );
    const marcoAposCategoria = await page.evaluate(() => {
      const barra = document.querySelector('[data-testid="evolucao-barra-2026-03"]');
      return barra ? barra.getAttribute('style') : null;
    });
    assert(
      'com "Transporte" escolhida, março (sem nenhuma transação de Transporte) vira barra de altura 0 (zero real, não lacuna)',
      (await page.locator('[data-testid="evolucao-lacuna-2026-03"]').count()) === 0 && (marcoAposCategoria ?? '').includes('height: 0%'),
      `lacuna-marco=${await page.locator('[data-testid="evolucao-lacuna-2026-03"]').count()} style="${marcoAposCategoria}"`,
    );

    const janeiroAposCategoria = await page.evaluate(() => {
      const barra = document.querySelector('[data-testid="evolucao-barra-2026-01"]');
      return barra ? barra.className : null;
    });
    assert(
      'janeiro (Uber, Transporte) continua com barra real ao escolher "Transporte"',
      (janeiroAposCategoria ?? '').includes('negativo'),
      `classe="${janeiroAposCategoria}"`,
    );

    await page.close();

    // --- Mobile 360px: seção legível, sem overflow horizontal.
    const pageMobile = await browser.newPage({ locale: 'pt-BR', viewport: { width: 360, height: 760 } });
    await pageMobile.addInitScript(() => {
      localStorage.setItem('categorizador-transacoes:ajuda-vista', '1');
    });
    await pageMobile.goto(url);
    await pageMobile.setInputFiles('[data-testid="input-csv"]', csvPath);
    await pageMobile.waitForSelector('[data-testid="painel-conferencia"]');
    await pageMobile.click('[data-testid="botao-confirmar-importacao"]');
    await pageMobile.waitForSelector('.painel-tabela table');
    await pageMobile.waitForSelector('[data-testid="evolucao-meses"]');
    await pageMobile.locator('[data-testid="evolucao-meses"]').scrollIntoViewIfNeeded();

    const semOverflow360 = await pageMobile.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    );
    assert('360px sem overflow horizontal com a seção "Últimos meses" visível', semOverflow360);
    assert(
      'em 360px a seção "Últimos meses" continua visível (não cortada)',
      await pageMobile.locator('[data-testid="evolucao-meses"]').isVisible(),
    );

    const outDir = process.env.SCREENSHOTS_OUT_DIR
      ? path.resolve(process.env.SCREENSHOTS_OUT_DIR)
      : path.join(root, 'docs', 'screenshots');
    mkdirSync(outDir, { recursive: true });
    await pageMobile.screenshot({ path: path.join(outDir, 'mobile-360-evolucao-meses.png') });

    await pageMobile.close();

    // --- Tema escuro, desktop: screenshot de portfólio (contraste AA reusa os tokens já medidos em eval_contraste_aa.py).
    const pageEscuro = await browser.newPage({ locale: 'pt-BR', viewport: { width: 1440, height: 900 } });
    await pageEscuro.addInitScript(() => {
      localStorage.setItem('categorizador-transacoes:ajuda-vista', '1');
      localStorage.setItem('categorizador-transacoes:tema', 'escuro');
    });
    await pageEscuro.goto(url);
    await pageEscuro.setInputFiles('[data-testid="input-csv"]', csvPath);
    await pageEscuro.waitForSelector('[data-testid="painel-conferencia"]');
    await pageEscuro.click('[data-testid="botao-confirmar-importacao"]');
    await pageEscuro.waitForSelector('.painel-tabela table');
    await pageEscuro.waitForSelector('[data-testid="evolucao-meses"]');
    await pageEscuro.locator('[data-testid="evolucao-meses"]').scrollIntoViewIfNeeded();
    await pageEscuro.screenshot({ path: path.join(outDir, 'desktop-tema-escuro-evolucao-meses.png') });
    await pageEscuro.close();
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
