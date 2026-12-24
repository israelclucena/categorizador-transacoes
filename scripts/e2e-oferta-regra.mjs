// E2E só-com-teclado da oferta "Aplicar a todas com <trecho>?" exibida após
// corrigir manualmente a categoria de uma transação: corrigir, conferir que
// a oferta aparece com o trecho e a contagem certos (anunciados no
// aria-live), "Criar regra" (teclado) reclassifica na hora as N transações
// que casam e fica desfazível (Ctrl+Z restaura regra e categorias), e
// "Agora não" fecha o aviso sem insistir de novo na mesma sessão. Confere
// também 360px sem overflow horizontal com a oferta visível. Sobe
// `ng serve` temporariamente e mata o servidor ao final (zero-serving).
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

const port = portaCompartilhada() ?? Number(process.env.E2E_OFERTA_REGRA_PORT ?? 4328);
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

/** Chega a uma linha qualquer da tabela só com teclado: Tab até a linha ativa e setas até ela. */
async function irAteLinha(page, testid) {
  for (let i = 0; i < 150; i++) {
    const naTabela = await page.evaluate(() => document.activeElement?.matches('.tabela-transacoes tbody tr') === true);
    if (naTabela) break;
    await page.keyboard.press('Tab');
  }
  await page.keyboard.press('Home');
  const foco = () => page.evaluate(() => document.activeElement?.getAttribute('data-testid'));
  for (let i = 0; i < 20 && (await foco()) !== testid; i++) {
    await page.keyboard.press('ArrowDown');
  }
  return (await foco()) === testid;
}

const servidor = subindoServidorProprio()
  ? spawn('npx', ['ng', 'serve', '--port', String(port), '--no-live-reload', '--no-hmr'], {
      cwd: root,
      detached: true,
      stdio: 'ignore',
    })
  : null;

// CSV sintético: 3 transações "iFood Pedido <número>" (número de documento
// diferente em cada uma) + 1 que não bate no trecho, pra provar que a
// reclassificação em massa só pega quem casa o trecho.
const CSV_OFERTA = `data,descricao,valor
2026-02-01,iFood Pedido 1111,-20.00
2026-02-02,iFood Pedido 2222,-25.00
2026-02-03,iFood Pedido 3333,-30.00
2026-02-04,Mercado Bom Preco,-50.00`;

async function main() {
  await waitForServer(url);

  const { chromium } = require(playwrightModule);
  const executablePath = resolveChromePath();
  const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage({ locale: 'pt-BR', viewport: { width: 1280, height: 1100 } });
    await page.addInitScript(() => {
      localStorage.setItem('categorizador-transacoes:ajuda-vista', '1');
    });
    await page.goto(url);
    await page.waitForSelector('[data-testid="input-csv"]');

    await page.evaluate((csv) => {
      const blob = new Blob([csv], { type: 'text/csv' });
      const arquivo = new File([blob], 'oferta.csv', { type: 'text/csv' });
      const transferencia = new DataTransfer();
      transferencia.items.add(arquivo);
      const input = document.querySelector('[data-testid="input-csv"]');
      input.files = transferencia.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }, CSV_OFERTA);
    await page.waitForSelector('[data-testid="painel-conferencia"]');
    await page.click('[data-testid="botao-confirmar-importacao"]');
    await page.waitForSelector('.tabela-transacoes');

    const idsLinhas = await page.evaluate(() =>
      Array.from(document.querySelectorAll('.tabela-transacoes tbody tr')).map((tr) =>
        tr.getAttribute('data-testid'),
      ),
    );
    assert('importou as 4 transações sintéticas', idsLinhas.length === 4, `obtido ${idsLinhas.length}`);
    const primeiraLinhaId = idsLinhas[0];

    // --- Corrige a 1a transação ("iFood Pedido 1111") só com teclado: Tab até a
    // linha, Enter abre o seletor, ArrowDown+Enter escolhe uma categoria diferente.
    const chegouNaLinha0 = await tabAte(page, primeiraLinhaId, 150);
    assert('Tab chega na 1a linha da tabela de transações', chegouNaLinha0);
    const categoriaAntes = await page.evaluate(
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
      { testid: primeiraLinhaId, antes: categoriaAntes },
    );
    const categoriaDepois = await page.evaluate(
      (testid) => document.querySelector(`[data-testid="${testid}"] md-outlined-select`)?.value,
      primeiraLinhaId,
    );

    // --- A oferta aparece com o trecho (sem o número "1111") e a contagem certa,
    // e é anunciada na região aria-live já usada pelo aviso da própria correção.
    await page.waitForSelector('[data-testid="oferta-regra"]');
    const textoOferta = await page.locator('[data-testid="oferta-regra-texto"]').innerText();
    assert(
      'oferta mostra o trecho sem o número de documento',
      textoOferta.includes('iFood Pedido') && !textoOferta.includes('1111'),
      `texto="${textoOferta}"`,
    );
    assert('oferta mostra a contagem (2 outras transações casam)', textoOferta.includes('2'), `texto="${textoOferta}"`);
    const textoAnuncioOferta = await page.locator('[data-testid="anuncio-correcao"]').innerText();
    assert(
      'aria-live anuncia a oferta (trecho sugerido)',
      textoAnuncioOferta.includes('iFood Pedido') && textoAnuncioOferta.toLowerCase().includes('corrigida'),
      `texto="${textoAnuncioOferta}"`,
    );

    // --- "Criar regra" só com teclado (Tab até o botão, Enter) reclassifica
    // na hora as outras 2 transações que casam o trecho.
    const chegouNoCriarRegra = await tabAte(page, 'botao-criar-regra-oferta');
    assert('Tab chega no botão "Criar regra" da oferta', chegouNoCriarRegra);
    await page.keyboard.press('Enter');
    await page.waitForSelector('[data-testid="oferta-regra"]', { state: 'detached' });

    const categoriaSegunda = await page.evaluate(
      (testid) => document.querySelector(`[data-testid="${testid}"] md-outlined-select`)?.value,
      idsLinhas[1],
    );
    const categoriaTerceira = await page.evaluate(
      (testid) => document.querySelector(`[data-testid="${testid}"] md-outlined-select`)?.value,
      idsLinhas[2],
    );
    const categoriaQuarta = await page.evaluate(
      (testid) => document.querySelector(`[data-testid="${testid}"] md-outlined-select`)?.value,
      idsLinhas[3],
    );
    assert(
      '"Criar regra" reclassificou a 2a transação ("iFood Pedido 2222")',
      categoriaSegunda === categoriaDepois,
      `obtido="${categoriaSegunda}" esperado="${categoriaDepois}"`,
    );
    assert(
      '"Criar regra" reclassificou a 3a transação ("iFood Pedido 3333")',
      categoriaTerceira === categoriaDepois,
      `obtido="${categoriaTerceira}" esperado="${categoriaDepois}"`,
    );
    assert(
      '"Criar regra" NÃO tocou a 4a transação ("Mercado Bom Preco", não casa o trecho)',
      categoriaQuarta !== categoriaDepois,
      `obtido="${categoriaQuarta}"`,
    );

    const padraoRegra = await page.locator('[data-testid^="regra-padrao-"]').first().inputValue();
    assert(
      'a regra aprendida foi generalizada para o trecho (sem o número de documento)',
      padraoRegra.includes('iFood Pedido') && !padraoRegra.includes('1111'),
      `padrao="${padraoRegra}"`,
    );

    // --- Ctrl+Z desfaz a criação da regra generalizada: regra volta ao padrão
    // exato (com o número) e as 2 transações voltam à categoria de antes.
    await page.keyboard.press('Control+z');
    await page.waitForFunction(
      (args) => document.querySelector(`[data-testid="${args.testid}"] md-outlined-select`)?.value === args.antes,
      { testid: idsLinhas[1], antes: categoriaAntes },
    );
    const categoriaSegundaAposUndo = await page.evaluate(
      (testid) => document.querySelector(`[data-testid="${testid}"] md-outlined-select`)?.value,
      idsLinhas[1],
    );
    assert(
      'Ctrl+Z desfaz a reclassificação em massa (2a transação volta à categoria automática)',
      categoriaSegundaAposUndo === categoriaAntes,
      `obtido="${categoriaSegundaAposUndo}" esperado="${categoriaAntes}"`,
    );
    const padraoRegraAposUndo = await page.locator('[data-testid^="regra-padrao-"]').first().inputValue();
    assert(
      'Ctrl+Z restaura o padrão exato da regra (com o número de documento)',
      padraoRegraAposUndo.includes('1111'),
      `padrao="${padraoRegraAposUndo}"`,
    );
    const textoAnuncioUndo = await page.locator('[data-testid="anuncio-correcao"]').innerText();
    assert('aria-live anuncia o desfazer', textoAnuncioUndo.toLowerCase().includes('desfeito'), `texto="${textoAnuncioUndo}"`);

    // --- "Agora não" fecha a oferta e não insiste de novo nesta sessão para o
    // mesmo trecho. Corrige a 2a transação de novo (ela ainda bate o mesmo
    // trecho, já que o Ctrl+Z acima desfez a reclassificação em massa).
    assert('teclado chega na linha 2', await irAteLinha(page, idsLinhas[1]));
    await page.keyboard.press('Enter');
    await delay(150);
    await page.keyboard.press('ArrowDown');
    await delay(150);
    await page.keyboard.press('Enter');
    await page.waitForSelector('[data-testid="oferta-regra"]');
    await page.click('[data-testid="botao-recusar-regra-oferta"]');
    await page.waitForSelector('[data-testid="oferta-regra"]', { state: 'detached' });

    assert('teclado chega na linha 3', await irAteLinha(page, idsLinhas[2]));
    await page.keyboard.press('Enter');
    await delay(150);
    await page.keyboard.press('ArrowDown');
    await delay(150);
    await page.keyboard.press('Enter');
    await delay(300);
    const ofertaReapareceu = await page.locator('[data-testid="oferta-regra"]').count();
    assert('"Agora não" não insiste de novo nesta sessão para o mesmo trecho', ofertaReapareceu === 0, `count=${ofertaReapareceu}`);

    // --- Mobile 360px: a oferta aparece sem causar overflow horizontal.
    await page.close();
    const pageMobile = await browser.newPage({ locale: 'pt-BR', viewport: { width: 360, height: 760 } });
    await pageMobile.addInitScript(() => {
      localStorage.setItem('categorizador-transacoes:ajuda-vista', '1');
    });
    await pageMobile.goto(url);
    await pageMobile.waitForSelector('[data-testid="input-csv"]');
    await pageMobile.evaluate((csv) => {
      const blob = new Blob([csv], { type: 'text/csv' });
      const arquivo = new File([blob], 'oferta.csv', { type: 'text/csv' });
      const transferencia = new DataTransfer();
      transferencia.items.add(arquivo);
      const input = document.querySelector('[data-testid="input-csv"]');
      input.files = transferencia.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }, CSV_OFERTA);
    await pageMobile.waitForSelector('[data-testid="painel-conferencia"]');
    await pageMobile.click('[data-testid="botao-confirmar-importacao"]');
    await pageMobile.waitForSelector('.tabela-transacoes');
    await pageMobile.evaluate((valor) => {
      const select = document.querySelector('.tabela-transacoes md-outlined-select');
      select.value = valor;
      select.dispatchEvent(new Event('change', { bubbles: true }));
    }, categoriaDepois);
    await pageMobile.waitForSelector('[data-testid="oferta-regra"]');
    await pageMobile.locator('[data-testid="oferta-regra"]').scrollIntoViewIfNeeded();
    const semOverflow360 = await pageMobile.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    );
    assert('360px sem overflow horizontal com a oferta de regra visível', semOverflow360);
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
