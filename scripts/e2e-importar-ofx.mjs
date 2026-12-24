// E2E da importação de extrato OFX num Chromium real: (a) importa um .ofx (1.x SGML) com 3
// transações e confere que a prévia detecta a versão e não tem coluna de mapeamento (isso é
// CSV-only); (b) confirma e vê as 3 na tabela; (c) importa um .csv que sobrepõe 2 das 3
// transações do OFX (mesma data/valor/descrição) e confere que o total não duplica; (d) reimporta
// o mesmo extrato em OFX 2.x (XML) com o FITID igual mas a descrição levemente diferente e
// confere que o aviso de repetida pega isso pelo identificador, não pela descrição.
// Mesma convenção de zero-serving/Chromium compartilhado das demais suites e2e deste projeto
// (ver e2e-fluxo-completo.mjs).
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
const fixturesDir = path.join(root, 'fixtures', 'ofx');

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

const port = portaCompartilhada() ?? Number(process.env.E2E_PORT ?? 4327);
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

    // --- Importação 1: extrato OFX 1.x (SGML) com 3 transações
    await page.setInputFiles('[data-testid="input-csv"]', path.join(fixturesDir, 'janeiro.ofx'));
    await page.waitForSelector('[data-testid="painel-conferencia"]');

    const subtitulo = await page.locator('.painel-conferencia .subtitulo').innerText();
    assert('prévia do OFX mostra a versão detectada (1.x)', subtitulo.includes('1.x'), subtitulo);
    assert(
      'prévia do OFX não mostra a tabela de mapeamento de colunas (isso é só do CSV)',
      (await page.locator('[data-testid="tabela-mapeamento-colunas"]').count()) === 0,
    );
    assert(
      'primeira importação (OFX): sem aviso de repetidas (lista estava vazia)',
      (await page.locator('[data-testid="aviso-transacoes-repetidas"]').count()) === 0,
    );

    await page.click('[data-testid="botao-confirmar-importacao"]');
    await page.waitForSelector('.painel-tabela table');
    await delay(100);
    const linhasApos1aImportacao = await page.locator('.painel-tabela tbody tr').count();
    assert('depois do OFX: 3 transações de janeiro na tabela', linhasApos1aImportacao === 3, String(linhasApos1aImportacao));

    // --- Importação 2: CSV que sobrepõe 2 das 3 transações do OFX (mesma data/valor/descrição) + 2 novas de fevereiro
    await page.setInputFiles(
      '[data-testid="input-csv"]',
      path.join(fixturesDir, 'janeiro-fevereiro-sobreposto.csv'),
    );
    await page.waitForSelector('[data-testid="painel-conferencia"]');

    const avisoRepetidas = page.locator('[data-testid="aviso-transacoes-repetidas"]');
    await avisoRepetidas.waitFor();
    const textoAviso = await avisoRepetidas.innerText();
    assert('CSV sobreposto ao OFX: avisa "2" transações já estavam na lista', textoAviso.includes('2'), textoAviso);

    await page.click('[data-testid="botao-confirmar-importacao"]');
    await page.waitForFunction(() => document.querySelectorAll('.painel-tabela tbody tr').length === 5);
    const linhasApos2aImportacao = await page.locator('.painel-tabela tbody tr').count();
    assert(
      'CSV sobreposto ao OFX (pular repetidas): total vira 5 (3 do OFX + 2 novas de fevereiro, sem duplicar)',
      linhasApos2aImportacao === 5,
      String(linhasApos2aImportacao),
    );

    // --- Importação 3: o mesmo extrato reexportado em OFX 2.x (XML), FITID igual mas descrição
    // levemente diferente -- prova que o aviso de repetida pega isso pelo identificador.
    await page.setInputFiles(
      '[data-testid="input-csv"]',
      path.join(fixturesDir, 'janeiro-reexportado-2x.ofx'),
    );
    await page.waitForSelector('[data-testid="painel-conferencia"]');

    const subtitulo2x = await page.locator('.painel-conferencia .subtitulo').innerText();
    assert('prévia do segundo OFX mostra a versão detectada (2.x)', subtitulo2x.includes('2.x'), subtitulo2x);

    await avisoRepetidas.waitFor();
    const textoAviso2 = await avisoRepetidas.innerText();
    assert(
      'OFX reexportado com descrição diferente: as 3 transações (mesmo FITID) são pegas como repetidas pelo identificador',
      textoAviso2.includes('3'),
      textoAviso2,
    );

    await page.click('[data-testid="botao-confirmar-importacao"]');
    await delay(200);
    const linhasApos3aImportacao = await page.locator('.painel-tabela tbody tr').count();
    assert(
      'OFX reexportado (pular repetidas, identificador igual): total continua 5, não dobra',
      linhasApos3aImportacao === 5,
      String(linhasApos3aImportacao),
    );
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
