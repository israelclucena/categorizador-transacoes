// E2E de "dividir uma transação em 2 a 5 categorias" (card: compra de
// mercado com comida e farmácia na mesma nota). Abre o painel só com
// teclado, confere que o resto é calculado, confirma, checa que o resumo
// por categoria passa a contar cada parte separadamente, desfaz pelo botão
// dedicado da linha, confirma de novo e confere que sobrevive a um reload
// (persistência local). Também checa 360px sem overflow com o painel
// aberto e que o painel usa role="group" + aria-label (leitor de tela).
// Sobe `ng serve` temporariamente e mata o servidor ao final (zero-serving).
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
import { portaCompartilhada, subindoServidorProprio, matarServidorProprio, lerReais, abrirRecolhido } from './e2e-shared-server.mjs';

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

const port = portaCompartilhada() ?? Number(process.env.E2E_DIVIDIR_TRANSACAO_PORT ?? 4333);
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

/** Lê o "Total" (number pt-BR, separador decimal vírgula ou ponto) da linha de uma categoria no
 * resumo abaixo da tabela -- 0 quando a categoria ainda não tem linha (sem transação no recorte). */
async function lerTotalResumo(page, categoria) {
  const texto = await page
    .locator(`[data-testid="resumo-mes-categoria-linha-${categoria}"] td[data-label="Total"]`)
    .textContent()
    .catch(() => null);
  if (!texto) return 0;
  return lerReais(texto);
}

/** Chega ao botão "Dividir" só com teclado: Tab até a tabela, setas até a célula dele e Enter. */
async function irAteDividir(page, id) {
  const focoNaTabela = () => page.evaluate(() => document.activeElement?.matches('.tabela-transacoes tbody tr') === true);
  for (let i = 0; i < 60 && !(await focoNaTabela()); i++) {
    await page.keyboard.press('Tab');
  }
  await page.keyboard.press('Home');
  const naLinha = () => page.evaluate((testid) => document.activeElement?.getAttribute('data-testid') === testid, `linha-transacao-${id}`);
  for (let i = 0; i < 20 && !(await naLinha()); i++) {
    await page.keyboard.press('ArrowDown');
  }
  for (let i = 0; i < 5; i++) {
    await page.keyboard.press('ArrowRight');
  }
  await page.keyboard.press('Enter');
  return page.evaluate((testid) => document.activeElement?.closest(`[data-testid="${testid}"]`) != null, `dividir-${id}`);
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

/** Id da linha de "Mercado Bom Preco" na tabela -- gerado em runtime (Date.now()+random), então
 * não dá pra prever; lê do DOM pelo texto da descrição. */
async function idDaTransacaoMercado(page) {
  return page.evaluate(() => {
    const linha = [...document.querySelectorAll('[data-testid^="linha-transacao-"]')].find((tr) =>
      tr.textContent?.includes('Mercado Bom Preco'),
    );
    return linha?.getAttribute('data-testid')?.replace('linha-transacao-', '') ?? null;
  });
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
    const page = await browser.newPage({ locale: 'pt-BR', viewport: { width: 1440, height: 900 } });
    await page.addInitScript(() => {
      localStorage.setItem('categorizador-transacoes:ajuda-vista', '1');
    });
    await page.goto(url);
    await page.setInputFiles('[data-testid="input-csv"]', amostraCsv);
    await page.waitForSelector('[data-testid="painel-conferencia"]');
    await page.click('[data-testid="botao-confirmar-importacao"]');
    await page.waitForSelector('[data-testid="painel-tabela"]');

    const idMercado = await idDaTransacaoMercado(page);
    assert('acha a linha de "Mercado Bom Preco" (-152.30) na tabela', !!idMercado, String(idMercado));

    const alimentacaoAntes = await lerTotalResumo(page, 'Alimentação');
    const saudeAntes = await lerTotalResumo(page, 'Saúde');

    // --- Abre o painel só com teclado (Tab até a tabela, setas até a célula "Ações" da linha, Enter).
    const chegouNoDividir = await irAteDividir(page, idMercado);
    assert('teclado (sem mouse) chega no botão "Dividir" da linha', chegouNoDividir);
    await page.keyboard.press('Enter');
    await page.waitForSelector('[data-testid="painel-dividir-transacao"]');
    assert('Enter no botão "Dividir" abre o painel', true);

    // --- Leitor de tela: o painel tem role="group" + aria-label citando a descrição.
    const painel = page.locator('[data-testid="painel-dividir-transacao"]');
    assert('painel tem role="group"', (await painel.getAttribute('role')) === 'group');
    const ariaLabelPainel = (await painel.getAttribute('aria-label')) ?? '';
    assert('aria-label do painel cita a descrição da transação', ariaLabelPainel.includes('Mercado Bom Preco'), ariaLabelPainel);

    // --- Confirma sem preencher nada: erro (categoria vazia) aparece, soma não fecha ainda.
    await page.click('[data-testid="dividir-transacao-confirmar"]');
    const erroVisivel = await page.locator('[data-testid="dividir-transacao-erro"]').isVisible();
    assert('confirmar sem escolher categoria mostra erro (role="alert")', erroVisivel);
    assert(
      'o erro tem role="alert"',
      (await page.locator('[data-testid="dividir-transacao-erro"]').getAttribute('role')) === 'alert',
    );

    // --- Preenche a 1ª parte (100.00, Alimentação) só com teclado.
    await page.fill('[data-testid="dividir-transacao-valor-0"]', '-100');
    await definirValorSelect(page, 'dividir-transacao-categoria-0', 'Alimentação');
    await definirValorSelect(page, 'dividir-transacao-categoria-resto', 'Saúde');

    // --- O resto é calculado automaticamente: -152.30 - (-100) = -52.30.
    const restoTexto = (await page.locator('[data-testid="dividir-transacao-valor-resto"]').textContent()) ?? '';
    assert('o resto é calculado automaticamente (-R$ 52,30)', /-R\$\s52,30/.test(restoTexto), restoTexto);

    await page.click('[data-testid="dividir-transacao-confirmar"]');
    await page.waitForSelector(`[data-testid="selo-dividida-${idMercado}"]`);
    assert('depois de confirmar, a linha original mostra o selo "dividida"', true);
    assert(
      'depois de dividida, o botão "Dividir" vira "Desfazer divisão" na linha',
      (await page.locator(`[data-testid="dividir-${idMercado}"]`).count()) === 0,
    );

    // --- Resumo por categoria (abaixo da tabela) conta cada parte separado: Alimentação perde os
    // -152.30 inteiros e ganha de volta só a parte de -100 (sobe 52.30); Saúde ganha a parte de
    // -52.30 (desce 52.30). Compara contra o total ANTES de dividir -- dados-exemplo.csv já tem
    // outras transações nessas categorias, então o valor absoluto da linha não prova nada sozinho.
    await abrirRecolhido(page, 'tabela-recorte');
    await page.waitForSelector('[data-testid="resumo-mes-categoria-linha-Saúde"]');
    const alimentacaoDepois = await lerTotalResumo(page, 'Alimentação');
    const saudeDepois = await lerTotalResumo(page, 'Saúde');
    assert(
      'a parte de Alimentação (-100) substitui os -152.30 inteiros no resumo (total sobe 52.30)',
      Math.abs(alimentacaoDepois - (alimentacaoAntes + 52.3)) < 0.01,
      `antes=${alimentacaoAntes} depois=${alimentacaoDepois}`,
    );
    assert(
      'a parte de Saúde (-52.30) entra no resumo (total desce 52.30)',
      Math.abs(saudeDepois - (saudeAntes - 52.3)) < 0.01,
      `antes=${saudeAntes} depois=${saudeDepois}`,
    );

    // --- Desfazer pelo botão dedicado da linha.
    await page.click(`[data-testid="desfazer-divisao-${idMercado}"]`);
    await page.waitForSelector(`[data-testid="categoria-${idMercado}"]`);
    assert('"Desfazer divisão" volta a linha a uma única categoria (select reaparece)', true);
    assert('o selo "dividida" some depois de desfazer', (await page.locator(`[data-testid="selo-dividida-${idMercado}"]`).count()) === 0);

    // --- Divide de novo e recarrega a página: a divisão sobrevive (persistência local).
    await irAteDividir(page, idMercado);
    await page.keyboard.press('Enter');
    await page.waitForSelector('[data-testid="painel-dividir-transacao"]');
    await page.fill('[data-testid="dividir-transacao-valor-0"]', '-100');
    await definirValorSelect(page, 'dividir-transacao-categoria-0', 'Alimentação');
    await definirValorSelect(page, 'dividir-transacao-categoria-resto', 'Saúde');
    await page.click('[data-testid="dividir-transacao-confirmar"]');
    await page.waitForSelector(`[data-testid="selo-dividida-${idMercado}"]`);

    await page.reload();
    await page.waitForSelector('[data-testid="painel-tabela"]');
    await page.waitForSelector(`[data-testid="selo-dividida-${idMercado}"]`);
    assert('recarregar a página mantém a divisão (persistência local)', true);

    await page.close();

    // --- Mobile 360px: painel de divisão aberto, sem overflow horizontal.
    const pageMobile = await browser.newPage({ locale: 'pt-BR', viewport: { width: 360, height: 760 } });
    await pageMobile.addInitScript(() => {
      localStorage.setItem('categorizador-transacoes:ajuda-vista', '1');
    });
    await pageMobile.goto(url);
    await pageMobile.setInputFiles('[data-testid="input-csv"]', amostraCsv);
    await pageMobile.waitForSelector('[data-testid="painel-conferencia"]');
    await pageMobile.click('[data-testid="botao-confirmar-importacao"]');
    await pageMobile.waitForSelector('[data-testid="painel-tabela"]');

    const idMercadoMobile = await idDaTransacaoMercado(pageMobile);
    await pageMobile.click(`[data-testid="dividir-${idMercadoMobile}"]`);
    await pageMobile.waitForSelector('[data-testid="painel-dividir-transacao"]');
    await pageMobile.locator('[data-testid="painel-dividir-transacao"]').scrollIntoViewIfNeeded();

    const semOverflow360 = await pageMobile.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    );
    assert('360px sem overflow horizontal com o painel de divisão aberto', semOverflow360);
    assert('em 360px o painel de divisão continua visível (não cortado)', await pageMobile.locator('[data-testid="painel-dividir-transacao"]').isVisible());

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
