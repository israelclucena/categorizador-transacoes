// E2E só-com-teclado do painel "Regras aprendidas": editar a categoria de uma
// regra reclassifica na hora a transação que ela governava (sem reimportar);
// apagar pede confirmação inline e também reclassifica; Ctrl+Z desfaz a
// remoção (regra E categoria da transação voltam). Sobe `ng serve`
// temporariamente e mata o servidor ao final (zero-serving).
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

const port = portaCompartilhada() ?? Number(process.env.E2E_REGRAS_PORT ?? 4327);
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

// Pressiona Tab repetidamente até o foco chegar no elemento que bate com `testid`
// (ou um descendente dele), ou esgotar `max` tentativas.
async function tabAte(page, testid, max = 200) {
  for (let i = 0; i < max; i++) {
    const chegou = await page.evaluate(
      (id) => document.activeElement?.closest(`[data-testid="${id}"]`) != null,
      testid,
    );
    if (chegou) return true;
    await page.keyboard.press('Tab');
  }
  return await page.evaluate(
    (id) => document.activeElement?.closest(`[data-testid="${id}"]`) != null,
    testid,
  );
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
    const page = await browser.newPage({ locale: 'pt-BR', viewport: { width: 1280, height: 1100 } });
    await page.goto(url);

    // --- Fecha o painel "Como usar" só com teclado e carrega os dados de exemplo.
    await page.waitForSelector('[data-testid="painel-ajuda"]');
    await page.keyboard.press('Escape');
    await page.waitForSelector('[data-testid="painel-ajuda"]', { state: 'detached' });

    const chegouNoExemplo = await tabAte(page, 'botao-carregar-exemplo');
    assert('Tab (sem mouse) chega no botão "Carregar dados de exemplo"', chegouNoExemplo);
    await page.keyboard.press('Enter');
    await page.waitForSelector('.tabela-transacoes');

    const idsLinhas = await page.evaluate(() =>
      Array.from(document.querySelectorAll('.tabela-transacoes tbody tr')).map((tr) =>
        tr.getAttribute('data-testid'),
      ),
    );
    assert('tabela de transações carregou com os dados de exemplo', idsLinhas.length > 0, `obtido ${idsLinhas.length}`);
    const primeiraLinhaId = idsLinhas[0];

    // --- Cria uma regra corrigindo a categoria da 1a transação, só com teclado
    // (Tab até a linha, Enter abre o seletor daquela linha, ArrowDown+Enter escolhe).
    const chegouNaLinha0 = await tabAte(page, primeiraLinhaId);
    assert('Tab chega na 1a linha da tabela de transações', chegouNaLinha0);
    const categoriaOriginal = await page.evaluate(
      (testid) => document.querySelector(`[data-testid="${testid}"] md-outlined-select`)?.value,
      primeiraLinhaId,
    );
    await page.keyboard.press('Enter');
    await delay(150);
    await page.keyboard.press('ArrowDown');
    await delay(150);
    await page.keyboard.press('Enter');
    await page.waitForFunction(
      (args) => document.querySelector(`[data-testid="${args.testid}"] md-outlined-select`)?.value !== args.antes,
      { testid: primeiraLinhaId, antes: categoriaOriginal },
    );
    const categoriaCorrigida = await page.evaluate(
      (testid) => document.querySelector(`[data-testid="${testid}"] md-outlined-select`)?.value,
      primeiraLinhaId,
    );
    assert(
      'corrigir a categoria da 1a transação cria a regra aprendida',
      await page.locator('[data-testid="painel-regras"] tbody tr').count() === 1,
    );

    const regraId = await page.evaluate(() =>
      document.querySelector('[data-testid^="regra-padrao-"]')?.getAttribute('data-testid')?.replace('regra-padrao-', ''),
    );
    assert('regra criada tem um id identificável no DOM', !!regraId, String(regraId));

    // ====================== CASO 1: EDITAR ======================
    // Troca a categoria da regra (não o padrão) só com teclado: Tab até o
    // seletor da regra, abre e escolhe uma categoria diferente da atual.
    const categoriaRegraAntes = categoriaCorrigida;
    const chegouNoSeletorRegra = await tabAte(page, `regra-categoria-${regraId}`);
    assert('Tab chega no seletor de categoria da regra', chegouNoSeletorRegra);
    await page.keyboard.press('Enter');
    await delay(150);
    await page.keyboard.press('ArrowDown');
    await delay(150);
    await page.keyboard.press('Enter');
    await page.waitForFunction(
      (args) => document.querySelector(`[data-testid="${args.testid}"] md-outlined-select`)?.value !== args.antes,
      { testid: `regra-categoria-${regraId}`, antes: categoriaRegraAntes },
    );
    const categoriaRegraDepois = await page.evaluate(
      (testid) => document.querySelector(`[data-testid="${testid}"] md-outlined-select`)?.value,
      `regra-categoria-${regraId}`,
    );
    assert(
      'editar a categoria da regra (teclado) muda o valor do seletor',
      categoriaRegraDepois !== categoriaRegraAntes,
      `antes="${categoriaRegraAntes}" depois="${categoriaRegraDepois}"`,
    );

    // O select da transação é reclassificado pelo mesmo tick de signals que atualizou o
    // select da regra, mas o valor exposto por `iu-select`/`md-outlined-select` (web
    // component) só reflete o novo `[selected]` depois da própria reconciliação
    // assíncrona do componente -- ler `.value` uma única vez aqui corre com essa
    // reconciliação. Espera por condição (não por tempo fixo) até estabilizar.
    let categoriaTransacaoAposEditar;
    try {
      await page.waitForFunction(
        (args) => document.querySelector(`[data-testid="${args.testid}"] md-outlined-select`)?.value === args.esperado,
        { testid: primeiraLinhaId, esperado: categoriaRegraDepois },
      );
      categoriaTransacaoAposEditar = categoriaRegraDepois;
    } catch {
      categoriaTransacaoAposEditar = await page.evaluate(
        (testid) => document.querySelector(`[data-testid="${testid}"] md-outlined-select`)?.value,
        primeiraLinhaId,
      );
    }
    assert(
      'editar a regra reclassifica NA HORA a transação já importada (sem reimportar)',
      categoriaTransacaoAposEditar === categoriaRegraDepois,
      `transação="${categoriaTransacaoAposEditar}" regra="${categoriaRegraDepois}"`,
    );

    // ====================== CASO 2: APAGAR (com confirmação) ======================
    const chegouNoRemover = await tabAte(page, `regra-remover-${regraId}`);
    assert('Tab chega no botão "Remover" da regra', chegouNoRemover);
    await page.keyboard.press('Enter');
    await page.waitForSelector(`[data-testid="confirmacao-remover-regra-${regraId}"]`);
    assert(
      'apertar "Remover" (teclado) só abre a confirmação, não apaga direto',
      await page.locator('[data-testid="painel-regras"] tbody tr').count() === 1,
    );

    const chegouNoConfirmar = await tabAte(page, `confirmar-remover-regra-${regraId}`, 10);
    assert('Tab chega no botão "Sim, remover" da confirmação', chegouNoConfirmar);
    await page.keyboard.press('Enter');
    await page.waitForSelector('.regras-vazio');
    assert('confirmar a remoção (teclado) apaga a regra', await page.locator('.regras-vazio').count() === 1);

    let categoriaTransacaoAposApagar;
    try {
      await page.waitForFunction(
        (args) => document.querySelector(`[data-testid="${args.testid}"] md-outlined-select`)?.value === args.esperado,
        { testid: primeiraLinhaId, esperado: categoriaOriginal },
      );
      categoriaTransacaoAposApagar = categoriaOriginal;
    } catch {
      categoriaTransacaoAposApagar = await page.evaluate(
        (testid) => document.querySelector(`[data-testid="${testid}"] md-outlined-select`)?.value,
        primeiraLinhaId,
      );
    }
    assert(
      'apagar a regra reclassifica NA HORA a transação de volta à categoria automática',
      categoriaTransacaoAposApagar === categoriaOriginal,
      `obtido="${categoriaTransacaoAposApagar}" esperado="${categoriaOriginal}"`,
    );

    // ====================== CASO 3: DESFAZER ======================
    await page.keyboard.press('Control+z');
    await page.waitForSelector('[data-testid="painel-regras"] tbody tr');
    assert('Ctrl+Z depois de apagar restaura a regra na lista', await page.locator('[data-testid="painel-regras"] tbody tr').count() === 1);

    let categoriaTransacaoAposDesfazer;
    try {
      await page.waitForFunction(
        (args) => document.querySelector(`[data-testid="${args.testid}"] md-outlined-select`)?.value === args.esperado,
        { testid: primeiraLinhaId, esperado: categoriaRegraDepois },
      );
      categoriaTransacaoAposDesfazer = categoriaRegraDepois;
    } catch {
      categoriaTransacaoAposDesfazer = await page.evaluate(
        (testid) => document.querySelector(`[data-testid="${testid}"] md-outlined-select`)?.value,
        primeiraLinhaId,
      );
    }
    assert(
      'Ctrl+Z também restaura a categoria da transação (não só a regra)',
      categoriaTransacaoAposDesfazer === categoriaRegraDepois,
      `obtido="${categoriaTransacaoAposDesfazer}" esperado="${categoriaRegraDepois}"`,
    );

    const textoAnuncioUndo = await page.locator('[data-testid="anuncio-correcao"]').innerText();
    assert('aria-live anuncia o desfazer da remoção da regra', textoAnuncioUndo.toLowerCase().includes('desfeito'), textoAnuncioUndo);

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
