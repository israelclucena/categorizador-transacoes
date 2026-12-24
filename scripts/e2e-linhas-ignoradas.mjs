// E2E: um extrato com 2 linhas que não dá para entender, num Chromium real. A prévia diz quantas
// foram ignoradas, com linha e motivo, anuncia ao leitor de tela, não estoura a largura em 360px e
// importa só as boas; a importação de vários arquivos mostra o mesmo por arquivo. Fixtures
// sintéticas de fixtures/extratos/. Mesma convenção de servidor e Chromium das demais suítes e2e
// (ver e2e-importar-formatos-extrato.mjs).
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
const fixturesDir = path.join(root, 'fixtures', 'extratos');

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

const port = portaCompartilhada() ?? Number(process.env.E2E_LINHAS_IGNORADAS_PORT ?? 4351);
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

async function abrirPaginaLimpa(browser, viewport) {
  const page = await browser.newPage({ locale: 'pt-BR', viewport });
  // Mesmo truque de e2e-fluxo-completo.mjs: evita a sobreposição do painel
  // "Como usar" (1a visita) interceptar os cliques deste fluxo.
  await page.addInitScript(() => {
    localStorage.setItem('categorizador-transacoes:ajuda-vista', '1');
  });
  await page.goto(url);
  return page;
}

function semOverflow(page) {
  return page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
}

async function main() {
  await waitForServer(url);

  const { chromium } = require(playwrightModule);
  const executablePath = resolveChromePath();
  const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });
  try {
    for (const viewport of [
      { width: 1280, height: 800 },
      { width: 360, height: 760 },
    ]) {
      const tela = `${viewport.width}px`;
      const page = await abrirPaginaLimpa(browser, viewport);

      // --- Prévia de um arquivo com 2 linhas ignoradas
      await page.setInputFiles('[data-testid="input-csv"]', path.join(fixturesDir, 'duas-linhas-ignoradas.csv'));
      await page.waitForSelector('[data-testid="painel-conferencia"]');
      const resumo = (await page.locator('[data-testid="aviso-linhas-ignoradas"] summary').innerText()).replace(/\s+/g, ' ');
      assert(`${tela}: prévia diz "2 linhas ignoradas"`, resumo.includes('2 linhas ignoradas'), resumo);

      const itens = page.locator('[data-testid="linha-ignorada"]');
      const visiveis = await itens.evaluateAll((lista) => lista.every((item) => item.checkVisibility()));
      const motivos = await itens.allInnerTexts();
      assert(`${tela}: as 2 linhas aparecem sem precisar abrir a lista`, motivos.length === 2 && visiveis, JSON.stringify(motivos));
      assert(
        `${tela}: cada uma diz o número da linha e o motivo`,
        /^Linha 3: .*31\/02\/2026.* não existe/.test(motivos[0] ?? '') && /^Linha 5: .*dez reais/.test(motivos[1] ?? ''),
        JSON.stringify(motivos),
      );

      const anuncio = page.locator('[data-testid="anuncio-correcao"]');
      const textoAnuncio = await anuncio.innerText();
      assert(
        `${tela}: região lida pelo leitor de tela anuncia as linhas ignoradas`,
        (await anuncio.getAttribute('aria-live')) === 'polite' && textoAnuncio.includes('2 linhas ignoradas'),
        textoAnuncio,
      );
      assert(`${tela}: prévia sem overflow horizontal`, await semOverflow(page));

      await page.click('[data-testid="botao-confirmar-importacao"]');
      await page.waitForSelector('.painel-tabela table');
      const importadas = await page.locator('.painel-tabela tbody tr').count();
      assert(`${tela}: confirmar importa só as 3 linhas boas`, importadas === 3, String(importadas));
      const tabela = await page.locator('.painel-tabela').innerText();
      assert(`${tela}: descrição com o separador entre aspas chega inteira`, tabela.includes('Loja Exemplo; Filial'), tabela);
      await page.close();

      // --- Vários arquivos: o aviso fica no arquivo certo e entra no total
      const lote = await abrirPaginaLimpa(browser, viewport);
      await lote.setInputFiles('[data-testid="input-lote"]', [
        path.join(fixturesDir, 'duas-linhas-ignoradas.csv'),
        path.join(fixturesDir, 'aspas-com-virgula.csv'),
      ]);
      await lote.waitForSelector('[data-testid="resumo-lote"]');
      const porArquivo = await lote
        .locator('[data-testid="item-fila-lote"]')
        .evaluateAll((lista) => lista.map((item) => item.querySelectorAll('[data-testid="linha-ignorada"]').length));
      assert(`${tela}: vários arquivos mostram as ignoradas no arquivo certo`, JSON.stringify(porArquivo) === '[2,0]', JSON.stringify(porArquivo));
      const total = await lote.locator('[data-testid="resumo-lote"]').innerText();
      assert(`${tela}: total do lote inclui as 2 linhas ignoradas`, /2 linha\(s\) ignorada\(s\)/.test(total), total);
      assert(`${tela}: fila de arquivos sem overflow horizontal`, await semOverflow(lote));
      await lote.close();
    }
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
