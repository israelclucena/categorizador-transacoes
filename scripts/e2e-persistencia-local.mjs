// E2E de "continuar de onde parou ao reabrir": importar um CSV, corrigir uma
// categoria e escolher um mês no filtro, recarregar a página de verdade
// (page.reload(), não só nova instância de componente em teste unitário) e
// conferir que tudo voltou -- depois usar "Apagar tudo" e recarregar de novo
// para confirmar que a limpeza também sobrevive ao reload.
// Mesma convenção de zero-serving/Chromium compartilhado das demais suites
// e2e deste projeto (ver e2e-fluxo-completo.mjs).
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

const port = portaCompartilhada() ?? Number(process.env.E2E_PERSISTENCIA_PORT ?? 4330);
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
    const context = await browser.newContext({ locale: 'pt-BR', viewport: { width: 1280, height: 900 } });
    const page = await context.newPage();
    await page.addInitScript(() => {
      localStorage.setItem('categorizador-transacoes:ajuda-vista', '1');
    });
    await page.goto(url);

    assert('aviso discreto de privacidade visível antes de importar nada', await page.locator('[data-testid="aviso-privacidade-local"]').isVisible());

    await page.locator('[data-testid="botao-carregar-exemplo"]').click();
    await page.waitForSelector('[data-testid="painel-resumo"]');

    const linhasTabela = page.locator('.painel-tabela tbody tr');
    const totalLinhas = await linhasTabela.count();
    assert('importou ao menos uma transação do exemplo', totalLinhas > 0, `total=${totalLinhas}`);

    // Corrige a categoria da primeira transação, pra provar que a correção manual sobrevive ao reload.
    const primeiraLinha = linhasTabela.first();
    const testidLinha = await primeiraLinha.getAttribute('data-testid'); // 'linha-transacao-<id>'
    const idTransacao = testidLinha.replace('linha-transacao-', '');
    const seletorCategoria = `[data-testid="categoria-${idTransacao}"] md-outlined-select`;

    await page.evaluate((sel) => {
      const select = document.querySelector(sel);
      const opcaoDiferente = Array.from(select?.querySelectorAll('md-select-option') ?? [])
        .map((o) => o.value)
        .find((v) => v && v !== select.value);
      if (opcaoDiferente) {
        select.value = opcaoDiferente;
        select.dispatchEvent(new Event('change', { bubbles: true }));
      }
    }, seletorCategoria);
    const categoriaCorrigida = await page.evaluate((sel) => document.querySelector(sel)?.value, seletorCategoria);

    // Escolhe um mês específico no filtro.
    const mesesDisponiveis = await page.evaluate(() => {
      const select = document.querySelector('[data-testid="filtro-mes"] md-outlined-select');
      return Array.from(select?.querySelectorAll('md-select-option') ?? [])
        .map((o) => o.value)
        .filter((v) => v !== 'todos');
    });
    assert('filtro de mês tem ao menos um mês disponível depois de importar', mesesDisponiveis.length > 0);
    const mesEscolhido = mesesDisponiveis[0];
    await definirValorSelect(page, 'filtro-mes', mesEscolhido);
    await page.waitForFunction(
      (mes) => document.querySelector('[data-testid="filtro-mes"] md-outlined-select')?.value === mes,
      mesEscolhido,
    );

    // --- Recarrega a página de verdade (não um reset de TestBed: um reload real do navegador) ---
    await page.reload();
    await page.waitForSelector('[data-testid="painel-resumo"]');

    const linhasTabelaDepois = page.locator('.painel-tabela tbody tr');
    assert(
      'depois de recarregar, continua com o mesmo número de transações',
      (await linhasTabelaDepois.count()) === totalLinhas,
      `antes=${totalLinhas} depois=${await linhasTabelaDepois.count()}`,
    );

    const categoriaDepoisDoReload = await page.evaluate((sel) => document.querySelector(sel)?.value, seletorCategoria);
    assert(
      'depois de recarregar, a correção manual de categoria continua a mesma',
      categoriaDepoisDoReload === categoriaCorrigida,
      `esperado=${categoriaCorrigida} obtido=${categoriaDepoisDoReload}`,
    );

    const mesDepoisDoReload = await page.evaluate(
      () => document.querySelector('[data-testid="filtro-mes"] md-outlined-select')?.value,
    );
    assert(
      'depois de recarregar, o mês escolhido no filtro continua selecionado',
      mesDepoisDoReload === mesEscolhido,
      `esperado=${mesEscolhido} obtido=${mesDepoisDoReload}`,
    );

    // --- Apaga tudo e confirma ---
    await abrirRecolhido(page, 'painel-backup-dados');
    await page.locator('[data-testid="botao-apagar-tudo"]').click();
    await page.locator('[data-testid="botao-confirmar-apagar-tudo"]').click();
    await page.waitForSelector('[data-testid="estado-vazio"]');
    assert('depois de "Apagar tudo", a tela mostra o estado vazio', await page.locator('[data-testid="estado-vazio"]').isVisible());

    // --- Recarrega de novo: a limpeza também precisa sobreviver ao reload (não é só em memória) ---
    await page.reload();
    await page.waitForSelector('[data-testid="estado-vazio"]');
    assert(
      'depois de recarregar outra vez, continua vazio (o "apagar tudo" realmente limpou o localStorage)',
      await page.locator('[data-testid="estado-vazio"]').isVisible(),
    );
    const mesDepoisDeApagarEReload = await page.evaluate(
      () => document.querySelector('[data-testid="filtro-mes"] md-outlined-select')?.value,
    );
    assert(
      '"Apagar tudo" também limpa o mês do filtro persistido',
      mesDepoisDeApagarEReload === 'todos' || mesDepoisDeApagarEReload == null,
      `obtido=${mesDepoisDeApagarEReload}`,
    );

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
