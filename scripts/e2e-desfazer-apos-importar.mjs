// E2E de desfazer depois de importar: importa um extrato, etiqueta uma
// transação, importa mais 2 e aperta Ctrl+Z. As 2 importadas depois têm que
// continuar na tela e no navegador (conferido recarregando a página) e só a
// etiqueta some. Depois, "Apagar tudo" seguido de Ctrl+Z não pode trazer nada
// de volta. Dados sintéticos, montados aqui mesmo. Sobe `ng serve`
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
import { portaCompartilhada, subindoServidorProprio, matarServidorProprio, abrirRecolhido } from './e2e-shared-server.mjs';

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

const port = portaCompartilhada() ?? Number(process.env.E2E_DESFAZER_APOS_IMPORTAR_PORT ?? 4334);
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
    const page = await browser.newPage({ locale: 'pt-BR', viewport: { width: 1440, height: 900 } });
    await page.addInitScript(() => {
      localStorage.setItem('categorizador-transacoes:ajuda-vista', '1');
    });
    await page.goto(url);

    const linhas = page.locator('.tabela-transacoes tbody tr');
    const importar = async (nome, conteudo, totalEsperado) => {
      await page.setInputFiles('[data-testid="input-csv"]', {
        name: nome,
        mimeType: 'text/csv',
        buffer: Buffer.from(conteudo, 'utf8'),
      });
      await page.waitForSelector('[data-testid="painel-conferencia"]');
      await page.click('[data-testid="botao-confirmar-importacao"]');
      await page.waitForFunction(
        (total) => document.querySelectorAll('.tabela-transacoes tbody tr').length === total,
        totalEsperado,
      );
    };
    // O atalho é ignorado com o foco num campo de texto: tira o foco antes.
    const apertarCtrlZ = async () => {
      await page.evaluate(() => document.activeElement?.blur());
      await page.keyboard.press('Control+z');
    };
    const temTexto = async (texto) => (await linhas.filter({ hasText: texto }).count()) === 1;

    // --- Primeiro extrato: 3 transações, etiqueta na 1a.
    await importar(
      'janeiro.csv',
      'data,descricao,valor\n2026-01-02,Uber Trip Centro,-18.40\n2026-01-03,Mercado Bom Preco,-152.30\n2026-01-10,Pagamento Folha Salario,4500.00',
      3,
    );
    const id = (await linhas.first().getAttribute('data-testid')).replace('linha-transacao-', '');
    const etiqueta = page.locator(`[data-testid="etiqueta-${id}-viagem"]`);
    const campo = page.locator(`[data-testid="nova-etiqueta-${id}"]`);
    await campo.fill('viagem');
    await campo.press('Enter');
    await etiqueta.waitFor();
    assert('etiqueta "viagem" aplicada na 1a transação', (await etiqueta.count()) === 1);

    // --- Segundo extrato: mais 2 transações.
    await importar(
      'fevereiro.csv',
      'data,descricao,valor\n2026-02-04,Farmacia Exemplo,-31.00\n2026-02-05,Cinema Exemplo,-42.00',
      5,
    );
    assert('depois do 2o extrato a tabela tem 5 transações', (await linhas.count()) === 5);
    assert('a etiqueta continua lá depois de importar', (await etiqueta.count()) === 1);

    // --- Ctrl+Z: some a etiqueta, ficam as 5 transações.
    await apertarCtrlZ();
    await etiqueta.waitFor({ state: 'detached' });
    assert('Ctrl+Z tira a etiqueta', (await etiqueta.count()) === 0);
    assert('Ctrl+Z mantém as 5 transações na tela', (await linhas.count()) === 5, `obtido ${await linhas.count()}`);
    assert('"Farmacia Exemplo" (importada depois) continua na tela', await temTexto('Farmacia Exemplo'));
    assert('"Cinema Exemplo" (importada depois) continua na tela', await temTexto('Cinema Exemplo'));

    // --- Recarregar: o que foi gravado no navegador bate com a tela.
    await page.reload();
    await page.waitForSelector('.tabela-transacoes');
    assert('recarregar mantém as 5 transações', (await linhas.count()) === 5, `obtido ${await linhas.count()}`);
    assert(
      'recarregar mantém as 2 importadas depois',
      (await temTexto('Farmacia Exemplo')) && (await temTexto('Cinema Exemplo')),
    );
    assert('recarregar não traz a etiqueta de volta', (await etiqueta.count()) === 0);

    // --- Apagar tudo e Ctrl+Z: nada volta, nem recarregando.
    await campo.fill('mercado');
    await campo.press('Enter');
    await page.locator(`[data-testid="etiqueta-${id}-mercado"]`).waitFor();
    await abrirRecolhido(page, 'painel-backup-dados');
    await page.click('[data-testid="botao-apagar-tudo"]');
    await page.click('[data-testid="botao-confirmar-apagar-tudo"]');
    await page.waitForFunction(() => document.querySelectorAll('.tabela-transacoes tbody tr').length === 0);
    await apertarCtrlZ();
    await delay(300);
    assert('Ctrl+Z depois de "Apagar tudo" não traz transação de volta', (await linhas.count()) === 0);
    await page.reload();
    await page.waitForSelector('[data-testid="botao-desfazer"]');
    await delay(300);
    assert('recarregar depois disso continua sem transação', (await linhas.count()) === 0);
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
