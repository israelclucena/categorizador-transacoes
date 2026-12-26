// E2E da importação em lote (vários arquivos de uma vez) num Chromium real: solta 3 arquivos
// sintéticos no seletor de lote -- 1 CSV bom, 1 OFX bom (CSV e OFX misturados no mesmo lote) e 1
// CSV sem colunas reconhecíveis -- e confere que (a) a fila mostra o andamento e o resultado por
// arquivo, (b) o arquivo inválido não trava o processamento dos outros, (c) o resumo final soma o
// total certo, (d) confirmar soma as transações novas à tabela numa única vez, (e) o fluxo é
// operável só de teclado e o andamento é anunciado (aria-live), e (f) em 360px a tela não estoura
// a largura. Mesma convenção de zero-serving/Chromium compartilhado das demais suites e2e deste
// projeto (ver e2e-importar-ofx.mjs).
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
const fixturesDir = path.join(root, 'fixtures', 'lote');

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

const port = portaCompartilhada() ?? Number(process.env.E2E_LOTE_PORT ?? 4328);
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
    const page = await browser.newPage({ locale: 'pt-BR', viewport: { width: 1280, height: 900 } });
    await page.addInitScript(() => {
      localStorage.setItem('categorizador-transacoes:ajuda-vista', '1');
    });
    await page.goto(url);

    // --- Só teclado até o seletor de lote: Tab a partir do topo da página chega no input de lote
    // sem precisar de mouse.
    await page.waitForSelector('[data-testid="input-lote"]', { state: 'attached' });
    let alvoFocado = null;
    for (let tentativas = 0; tentativas < 40; tentativas++) {
      await page.keyboard.press('Tab');
      alvoFocado = await page.evaluate(() => document.activeElement?.getAttribute('data-testid'));
      if (alvoFocado === 'input-lote') break;
    }
    assert('Tab (só teclado, sem mouse) alcança o input de lote', alvoFocado === 'input-lote', String(alvoFocado));

    // --- Solta 3 arquivos no seletor de lote: 1 CSV bom, 1 OFX bom (formatos misturados), 1 CSV inválido.
    await page.setInputFiles('[data-testid="input-lote"]', [
      path.join(fixturesDir, 'extrato-marco.csv'),
      path.join(fixturesDir, 'extrato-abril.ofx'),
      path.join(fixturesDir, 'planilha-sem-colunas-reconheciveis.csv'),
    ]);

    await page.waitForSelector('[data-testid="fila-lote"]');
    const itens = page.locator('[data-testid="item-fila-lote"]');
    await page.waitForFunction(() => document.querySelectorAll('[data-testid="item-fila-lote"]').length === 3);
    assert('fila mostra os 3 arquivos do lote', (await itens.count()) === 3);

    const textoFila = await page.locator('[data-testid="fila-lote"]').innerText();
    assert('fila mostra o CSV bom como concluído com 2 nova(s)', /extrato-marco\.csv[\s\S]*?2 nova\(s\)/.test(textoFila), textoFila);
    assert(
      'fila mostra o OFX bom (formato misturado com o CSV no mesmo lote) como concluído com 2 nova(s)',
      /extrato-abril\.ofx[\s\S]*?2 nova\(s\)/.test(textoFila),
      textoFila,
    );
    assert(
      'fila mostra o arquivo inválido com erro e o motivo, sem travar os outros 2',
      /planilha-sem-colunas-reconheciveis\.csv/.test(textoFila) && /erro/i.test(textoFila) && /colunas/.test(textoFila),
      textoFila,
    );

    // --- Resumo final com o total (1 confirmação só, não uma por arquivo).
    const resumo = page.locator('[data-testid="resumo-lote"]');
    await resumo.waitFor();
    const textoResumo = await resumo.innerText();
    assert(
      'resumo final soma o total certo: 4 novas, 0 duplicadas, 1 arquivo com erro',
      /Total:\s*4\s*nova\(s\),\s*0\s*duplicada\(s\) ignorada\(s\),\s*1\s*arquivo\(s\) com erro/.test(textoResumo),
      textoResumo,
    );
    assert(
      'botão de confirmar só aparece DEPOIS de todos os arquivos processados (1 confirmação no fim, não por arquivo)',
      (await page.locator('[data-testid="botao-confirmar-lote"]').count()) === 1,
    );

    // --- Andamento anunciado (aria-live) pra leitor de tela.
    const anuncio = await page.locator('[data-testid="anuncio-lote"]').getAttribute('aria-live');
    assert('região do andamento tem aria-live=polite', anuncio === 'polite', String(anuncio));
    const textoAnuncio = await page.locator('[data-testid="anuncio-lote"]').innerText();
    assert('anúncio final menciona o resultado do lote', /conclu[ií]do/i.test(textoAnuncio), textoAnuncio);

    // --- Confirmar só de teclado (Tab até o botão + Enter), soma as 4 transações novas à tabela numa vez.
    let alvoBotaoConfirmar = null;
    for (let tentativas = 0; tentativas < 40; tentativas++) {
      await page.keyboard.press('Tab');
      alvoBotaoConfirmar = await page.evaluate(() =>
        document.activeElement?.closest('[data-testid="botao-confirmar-lote"]') ? 'botao-confirmar-lote' : null,
      );
      if (alvoBotaoConfirmar === 'botao-confirmar-lote') break;
    }
    assert('botão "Confirmar importação do lote" é alcançável só de teclado', alvoBotaoConfirmar === 'botao-confirmar-lote');
    await page.keyboard.press('Enter');

    await page.waitForFunction(() => document.querySelectorAll('.painel-tabela tbody tr').length === 4);
    const linhas = await page.locator('.painel-tabela tbody tr').count();
    assert('depois de confirmar: as 4 transações novas (2 do CSV + 2 do OFX) entram na tabela numa única vez', linhas === 4, String(linhas));

    assert(
      'a fila volta ao estado inicial depois de confirmar (pronta pra um novo lote)',
      (await page.locator('[data-testid="fila-lote"]').count()) === 0,
    );

    // --- 360px: a tela com a fila do lote (nomes de arquivo longos) não estoura a largura.
    const pageMobile = await browser.newPage({ locale: 'pt-BR', viewport: { width: 360, height: 760 } });
    await pageMobile.addInitScript(() => {
      localStorage.setItem('categorizador-transacoes:ajuda-vista', '1');
    });
    await pageMobile.goto(url);
    await pageMobile.setInputFiles('[data-testid="input-lote"]', [
      path.join(fixturesDir, 'extrato-marco.csv'),
      path.join(fixturesDir, 'extrato-abril.ofx'),
      path.join(fixturesDir, 'planilha-sem-colunas-reconheciveis.csv'),
    ]);
    await pageMobile.waitForSelector('[data-testid="resumo-lote"]');
    const semOverflow360 = await pageMobile.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    );
    assert('360px sem overflow horizontal da página com a fila do lote (3 arquivos, 1 com erro) visível', semOverflow360);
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
