// E2E do aviso de transação repetida na importação: importa o extrato de novembro e, na
// mesma sessão (mesmo localStorage), importa um segundo extrato que cobre 15/11-15/12 e repete 2
// das transações de novembro. Prova de ponta a ponta que (a) a prévia avisa "N já estavam na
// lista", (b) o padrão "pular repetidas" não dobra o total do mês, (c) a escolha é alcançável só
// de teclado, e (d) "importar todas mesmo assim" de fato reimporta quando escolhida.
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
const fixturesDir = path.join(root, 'fixtures', 'repetidas');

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

const port = portaCompartilhada() ?? Number(process.env.E2E_PORT ?? 4324);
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

    // --- Importação 1: extrato de novembro (4 transações, nada repetido ainda)
    await page.setInputFiles('[data-testid="input-csv"]', path.join(fixturesDir, 'novembro.csv'));
    await page.waitForSelector('[data-testid="painel-conferencia"]');
    assert(
      'primeira importação: sem aviso de repetidas (lista estava vazia)',
      (await page.locator('[data-testid="aviso-transacoes-repetidas"]').count()) === 0,
    );
    await page.click('[data-testid="botao-confirmar-importacao"]');
    await page.waitForSelector('.painel-tabela table');
    await delay(100);
    const linhasApos1aImportacao = await page.locator('.painel-tabela tbody tr').count();
    assert('primeira importação: 4 transações de novembro na tabela', linhasApos1aImportacao === 4, String(linhasApos1aImportacao));

    // --- Importação 2: extrato 15/11-15/12, repete 2 transações de novembro + 3 novas de dezembro
    await page.setInputFiles(
      '[data-testid="input-csv"]',
      path.join(fixturesDir, 'novembro-dezembro-sobreposto.csv'),
    );
    await page.waitForSelector('[data-testid="painel-conferencia"]');

    const avisoRepetidas = page.locator('[data-testid="aviso-transacoes-repetidas"]');
    await avisoRepetidas.waitFor();
    const textoAviso = await avisoRepetidas.innerText();
    assert('segunda importação: avisa "2" transações já estavam na lista', textoAviso.includes('2'), textoAviso);

    const opcaoPular = page.locator('[data-testid="opcao-pular-repetidas"]');
    const opcaoTodas = page.locator('[data-testid="opcao-importar-todas-repetidas"]');
    assert('segunda importação: "pular as repetidas" é a opção marcada por padrão', await opcaoPular.isChecked());
    assert('segunda importação: "importar todas" começa desmarcada', !(await opcaoTodas.isChecked()));

    // Confirma com o padrão (pular) -- nenhum clique de mouse nas opções, só no botão de confirmar.
    await page.click('[data-testid="botao-confirmar-importacao"]');
    await page.waitForFunction(
      () => document.querySelectorAll('.painel-tabela tbody tr').length === 7,
    );
    const linhasApos2aImportacao = await page.locator('.painel-tabela tbody tr').count();
    assert(
      'segunda importação (pular repetidas): total vira 7 (4 + 3 novas, as 2 repetidas foram puladas)',
      linhasApos2aImportacao === 7,
      String(linhasApos2aImportacao),
    );

    // --- Confere o total do mês: novembro não dobrou, dezembro só tem as 3 novas
    await definirValorSelect(page, 'filtro-mes', '2026-11');
    const resumoNovembro = await page.locator('[data-testid="filtros-resumo"]').innerText();
    assert(
      'total de novembro continua 2.735,00 (não dobrou com a reimportação sobreposta)',
      resumoNovembro.includes('4 transa') && resumoNovembro.includes('2.735,00'),
      resumoNovembro,
    );

    await definirValorSelect(page, 'filtro-mes', '2026-12');
    const resumoDezembro = await page.locator('[data-testid="filtros-resumo"]').innerText();
    assert(
      'total de dezembro é -275,00 (só as 3 transações novas, sem as 2 repetidas de novembro)',
      resumoDezembro.includes('3 transa') && resumoDezembro.includes('-R$\u00a0275,00'),
      resumoDezembro,
    );
    await definirValorSelect(page, 'filtro-mes', 'todos');

    // --- Importação 3: reimporta novembro.csv inteiro (4 repetidas) e usa teclado para escolher
    // "importar todas mesmo assim" -- prova que a escolha é alcançável só de teclado e que ela
    // realmente muda o resultado da importação (não é só um rótulo).
    await page.setInputFiles('[data-testid="input-csv"]', path.join(fixturesDir, 'novembro.csv'));
    await page.waitForSelector('[data-testid="painel-conferencia"]');
    await avisoRepetidas.waitFor();

    await opcaoPular.focus();
    await page.keyboard.press('ArrowDown'); // navegação nativa de radio group: seleciona a próxima opção e dispara change
    assert('teclado: ArrowDown move a seleção de "pular" para "importar todas"', await opcaoTodas.isChecked());
    assert('teclado: "pular" deixa de estar marcada', !(await opcaoPular.isChecked()));

    await page.click('[data-testid="botao-confirmar-importacao"]');
    await page.waitForFunction(
      () => document.querySelectorAll('.painel-tabela tbody tr').length === 11,
    );
    const linhasApos3aImportacao = await page.locator('.painel-tabela tbody tr').count();
    assert(
      '"importar todas" escolhida por teclado: as 4 repetidas de novembro entram de novo (7 + 4 = 11)',
      linhasApos3aImportacao === 11,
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
