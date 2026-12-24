// E2E do comparativo "ver o que subiu e o que caiu em relação ao mês
// anterior" na página de resumo de impressão: importar um CSV sintético
// com 2 meses -> abrir o resumo (mês mais recente) -> conferir a tabela
// comparativa por categoria (categoria nova, categoria que sumiu, igual)
// e os destaques de maiores altas/quedas -> trocar pro mês sem anterior
// (explicação em vez de números) -> voltar -> 360px sem overflow. Sobe
// `ng serve` temporariamente e mata o servidor ao final (zero-serving).
//
// Playwright/Chromium: mesma convenção de scripts/capture-screenshots.mjs --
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

const port = portaCompartilhada() ?? Number(process.env.E2E_COMPARATIVO_PORT ?? 4329);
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
// usado em e2e-fluxo-completo.mjs / e2e-resumo-categoria-tela.mjs.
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

const CSV_DOIS_MESES = `data,descricao,valor
2026-01-03,Mercado Bom Preco,-100.00
2026-01-02,Uber Trip Centro,-50.00
2026-01-10,Pagamento Folha Salario,1000.00
2026-02-05,Uber Aeroporto,-80.00
2026-02-06,Aluguel Apartamento,-200.00
2026-02-25,Pagamento Folha Salario,1000.00`;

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
    const csvPath = path.join(os.tmpdir(), `categorizador-e2e-comparativo-${process.pid}.csv`);
    writeFileSync(csvPath, CSV_DOIS_MESES, 'utf-8');

    const page = await browser.newPage({ locale: 'pt-BR', viewport: { width: 1440, height: 900 } });
    await page.addInitScript(() => {
      localStorage.setItem('categorizador-transacoes:ajuda-vista', '1');
    });
    await page.goto(url);
    await page.setInputFiles('[data-testid="input-csv"]', csvPath);
    await page.waitForSelector('[data-testid="painel-conferencia"]');
    await page.click('[data-testid="botao-confirmar-importacao"]');
    await page.waitForSelector('.painel-tabela table');

    await page.click('[data-testid="botao-abrir-resumo-impressao"]');
    await page.waitForSelector('[data-testid="folha-resumo"]');

    // --- Mês mais recente (2026-02): tem mês anterior com dado -> tabela comparativa, não explicação.
    await page.waitForSelector('[data-testid="tabela-comparativo-categorias"]');
    assert(
      'com mês anterior disponível, a tabela comparativa aparece (não a explicação)',
      (await page.locator('[data-testid="comparativo-sem-anterior"]').count()) === 0,
    );

    const linhaTransporte = page.locator('[data-testid="tabela-comparativo-categorias"] tbody tr', {
      hasText: 'Transporte',
    });
    const sinalTransporte = (await linhaTransporte.locator('[data-label="Sinal"]').textContent()) ?? '';
    assert(
      'Transporte (gastou mais em fev que em jan) aparece com o texto "subiu"',
      sinalTransporte.includes('subiu'),
      `texto="${sinalTransporte}"`,
    );

    const linhaMoradia = page.locator('[data-testid="tabela-comparativo-categorias"] tbody tr', { hasText: 'Moradia' });
    const diferencaMoradia = (await linhaMoradia.locator('[data-label="Diferença"]').textContent()) ?? '';
    assert(
      'Moradia (categoria nova em fevereiro) aparece como "nova", sem % infinito',
      diferencaMoradia.includes('nova') && !diferencaMoradia.includes('Infinity'),
      `texto="${diferencaMoradia}"`,
    );

    const linhaSalario = page.locator('[data-testid="tabela-comparativo-categorias"] tbody tr', { hasText: 'Salário' });
    const sinalSalario = (await linhaSalario.locator('[data-label="Sinal"]').textContent()) ?? '';
    assert(
      'Salário (mesmo valor nos dois meses) aparece com o texto "estável", não "subiu"/"caiu"',
      sinalSalario.includes('estável'),
      `texto="${sinalSalario}"`,
    );

    const linhasComparativo = await page.locator('[data-testid="tabela-comparativo-categorias"] tbody tr').count();
    assert('Alimentação (sumiu em fevereiro) não vira linha na tabela comparativa', linhasComparativo === 3, `linhas=${linhasComparativo}`);

    const destaquesAltas = (await page.locator('[data-testid="comparativo-maiores-altas"]').textContent()) ?? '';
    assert('"Maiores altas" destaca a categoria que subiu, com o texto "subiu"', destaquesAltas.includes('subiu'));

    // --- Trocar para o mês sem anterior (2026-01, o anterior seria 2025-12, sem transação nenhuma).
    await definirValorSelect(page, 'select-mes-resumo-impressao', '2026-01');
    await page.waitForSelector('[data-testid="comparativo-sem-anterior"]');
    assert(
      'ao trocar pro mês sem anterior, a explicação aparece em vez de números',
      (await page.locator('[data-testid="comparativo-sem-anterior"]').isVisible()) &&
        (await page.locator('[data-testid="tabela-comparativo-categorias"]').count()) === 0,
    );
    const textoExplicacao = (await page.locator('[data-testid="comparativo-sem-anterior"]').textContent()) ?? '';
    assert('a explicação cita o mês 12/2025 (mês anterior sem dado)', textoExplicacao.includes('12/2025'), `texto="${textoExplicacao}"`);

    // --- Voltar pro mês com anterior: a tabela comparativa reaparece.
    await definirValorSelect(page, 'select-mes-resumo-impressao', '2026-02');
    await page.waitForSelector('[data-testid="tabela-comparativo-categorias"]');
    assert(
      'ao voltar pro mês com anterior, a tabela comparativa reaparece',
      await page.locator('[data-testid="tabela-comparativo-categorias"]').isVisible(),
    );

    await page.close();

    // --- Mobile 360px: comparativo legível, sem overflow horizontal.
    const pageMobile = await browser.newPage({ locale: 'pt-BR', viewport: { width: 360, height: 760 } });
    await pageMobile.addInitScript(() => {
      localStorage.setItem('categorizador-transacoes:ajuda-vista', '1');
    });
    await pageMobile.goto(url);
    await pageMobile.setInputFiles('[data-testid="input-csv"]', csvPath);
    await pageMobile.waitForSelector('[data-testid="painel-conferencia"]');
    await pageMobile.click('[data-testid="botao-confirmar-importacao"]');
    await pageMobile.waitForSelector('.painel-tabela table');
    await pageMobile.click('[data-testid="botao-abrir-resumo-impressao"]');
    await pageMobile.waitForSelector('[data-testid="tabela-comparativo-categorias"]');

    const semOverflow360 = await pageMobile.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    );
    assert('360px sem overflow horizontal com o comparativo visível', semOverflow360);
    assert(
      'em 360px a tabela comparativa continua visível (não cortada)',
      await pageMobile.locator('[data-testid="tabela-comparativo-categorias"]').isVisible(),
    );

    const outDir = process.env.SCREENSHOTS_OUT_DIR
      ? path.resolve(process.env.SCREENSHOTS_OUT_DIR)
      : path.join(root, 'docs', 'screenshots');
    mkdirSync(outDir, { recursive: true });
    await pageMobile.locator('[data-testid="folha-resumo-comparativo"]').scrollIntoViewIfNeeded();
    await pageMobile.screenshot({ path: path.join(outDir, 'mobile-360-comparativo-mes-anterior.png') });

    await pageMobile.close();

    // --- Tema escuro, desktop: screenshot de portfólio do comparativo (contraste AA já medido estaticamente em eval_contraste_aa.py).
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
    await pageEscuro.click('[data-testid="botao-abrir-resumo-impressao"]');
    await pageEscuro.waitForSelector('[data-testid="tabela-comparativo-categorias"]');
    await pageEscuro.locator('[data-testid="folha-resumo-comparativo"]').scrollIntoViewIfNeeded();
    await pageEscuro.screenshot({ path: path.join(outDir, 'desktop-tema-escuro-comparativo-mes-anterior.png') });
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
