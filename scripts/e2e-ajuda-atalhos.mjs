// E2E do painel "Como usar" (4 passos) + atalhos de
// teclado. Verifica abertura automática na primeira visita, não-reabertura
// depois de fechado (persistência local), reabertura pelo botão "Ajuda" e
// pelo atalho "?", fechamento por "Esc"/clique fora/botão de fechar, o
// guard que ignora "?" com foco num campo editável, contraste AA,
// ausência de overflow em 360px e que em dispositivo touch (sem teclado
// físico) o painel NÃO abre sozinho (a tabela de atalhos não se aplica).
// Sobe `ng serve` temporariamente e mata o servidor ao final (zero-serving).
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { abrirNavegador } from './navegador.mjs';
import { apareceu, matarServidorProprio, portaCompartilhada, subindoServidorProprio } from './e2e-shared-server.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const outDir = process.env.SCREENSHOTS_OUT_DIR
  ? path.resolve(process.env.SCREENSHOTS_OUT_DIR)
  : path.join(root, 'docs', 'screenshots');
mkdirSync(outDir, { recursive: true });

const port = portaCompartilhada() ?? Number(process.env.E2E_AJUDA_PORT ?? 4325);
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

function parseRgb(corTexto) {
  const m = corTexto.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : [255, 255, 255];
}

function luminanciaRelativa([r, g, b]) {
  const [R, G, B] = [r, g, b].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * R + 0.7152 * G + 0.0722 * B;
}

function razaoContraste(rgbA, rgbB) {
  const la = luminanciaRelativa(rgbA);
  const lb = luminanciaRelativa(rgbB);
  const [claro, escuro] = la > lb ? [la, lb] : [lb, la];
  return (claro + 0.05) / (escuro + 0.05);
}

async function coresEfetivas(page, selector) {
  return page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const estiloTexto = getComputedStyle(el);
    let bgEl = el;
    let fundo = getComputedStyle(bgEl).backgroundColor;
    while ((fundo === 'rgba(0, 0, 0, 0)' || fundo === 'transparent') && bgEl.parentElement) {
      bgEl = bgEl.parentElement;
      fundo = getComputedStyle(bgEl).backgroundColor;
    }
    return { cor: estiloTexto.color, fundo };
  }, selector);
}

async function assertContraste(page, nome, selector, minimo) {
  const cores = await coresEfetivas(page, selector);
  if (!cores) {
    assert(nome, false, `elemento não encontrado: ${selector}`);
    return;
  }
  const razao = razaoContraste(parseRgb(cores.cor), parseRgb(cores.fundo));
  assert(
    nome,
    razao >= minimo,
    `razão=${razao.toFixed(2)}:1 (mínimo ${minimo}:1) cor=${cores.cor} fundo=${cores.fundo}`,
  );
}

async function assertSemOverflow(page, nome) {
  const semOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
  );
  assert(nome, semOverflow);
}

const SELETOR_PAINEL_AJUDA = '[data-testid="painel-ajuda"]';

/** Espera o painel de ajuda chegar no estado esperado (dá tempo pro change detection do Angular rodar
 * depois de um atalho de teclado ou clique), em vez de checar isVisible() no instante seguinte. */
async function esperarPainelAjuda(page, visivel) {
  try {
    await page.waitForSelector(SELETOR_PAINEL_AJUDA, { state: visivel ? 'visible' : 'hidden', timeout: 3000 });
    return true;
  } catch {
    return false;
  }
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
  const browser = await abrirNavegador();
  try {
    const page = await browser.newPage({ locale: 'pt-BR', viewport: { width: 1280, height: 800 } });
    await page.goto(url);

    // --- 1) Primeira visita no computador: abre sozinho ---
    await page.waitForSelector('[data-testid="painel-ajuda"]');
    assert('primeira visita: painel de ajuda abre sozinho', await apareceu(page, '[data-testid="painel-ajuda"]'));
    await page.setViewportSize({ width: 360, height: 760 });

    const textoPainel = await page.locator('[data-testid="painel-ajuda"]').innerText();
    for (const passo of ['1. Importe', '2. Confira', '3. Corrija', '4. Exporte']) {
      assert(`painel de ajuda mostra o passo "${passo}"`, textoPainel.includes(passo));
    }
    const textoAtalhos = await page.locator('[data-testid="tabela-atalhos"]').innerText();
    assert('tabela de atalhos menciona Ctrl + Z (desfazer)', textoAtalhos.includes('Ctrl') && textoAtalhos.includes('Desfazer'));
    assert('tabela de atalhos menciona "?" (abrir/fechar ajuda)', textoAtalhos.toLowerCase().includes('abrir ou fechar'));
    assert('tabela de atalhos menciona Esc (fechar)', textoAtalhos.includes('Esc'));

    await assertContraste(page, 'contraste AA: título do painel de ajuda', '#titulo-ajuda', 4.5);
    await assertContraste(page, 'contraste AA: texto da tabela de atalhos', '.tabela-atalhos td:last-child', 4.5);
    await assertSemOverflow(page, '360px sem overflow horizontal (ajuda aberta)');
    await page.screenshot({ path: path.join(outDir, 'mobile-360-ajuda.png') });

    // --- 2) Clicar fora (no fundo) fecha ---
    // Clica num canto do botão de fundo: o centro do viewport fica coberto
    // pelo painel (que ocupa quase a largura toda em 360px) e intercepta o clique.
    await page.locator('[data-testid="fundo-ajuda"]').click({ position: { x: 5, y: 5 } });
    assert('clicar fora do painel (fundo) fecha a ajuda', await esperarPainelAjuda(page, false));

    // --- 3) Recarregar a página: não reabre sozinho (já foi visto) ---
    await page.reload();
    await delay(300);
    assert(
      'depois de fechada uma vez, recarregar a página não reabre sozinho',
      !(await page.locator(SELETOR_PAINEL_AJUDA).isVisible()),
    );

    // --- 4) Botão "Ajuda" reabre ---
    await page.locator('[data-testid="botao-ajuda"]').click();
    assert('botão "Ajuda" do cabeçalho reabre o painel', await esperarPainelAjuda(page, true));

    // --- 5) Esc fecha ---
    await page.keyboard.press('Escape');
    assert('tecla Esc fecha o painel de ajuda', await esperarPainelAjuda(page, false));

    // --- 6) Atalho "?" abre e fecha (toggle) ---
    await page.keyboard.press('?');
    assert('atalho "?" abre o painel de ajuda', await esperarPainelAjuda(page, true));
    await page.keyboard.press('?');
    assert('atalho "?" com o painel já aberto fecha de novo (toggle)', await esperarPainelAjuda(page, false));

    // --- 7) Botão "Fechar ajuda" dentro do painel ---
    await page.locator('[data-testid="botao-ajuda"]').click();
    await page.waitForSelector('[data-testid="botao-fechar-ajuda"]');
    await page.locator('[data-testid="botao-fechar-ajuda"]').click();
    assert('botão "Fechar ajuda" dentro do painel fecha a ajuda', await esperarPainelAjuda(page, false));

    // --- 8) "?" com foco num campo editável não abre (não interfere na digitação) ---
    await page.locator('[data-testid="input-nova-categoria"]').click();
    await page.keyboard.press('?');
    await delay(300);
    assert(
      'atalho "?" com foco num campo de texto não abre o painel',
      !(await page.locator(SELETOR_PAINEL_AJUDA).isVisible()),
    );

    await page.close();

    // --- 9) Em dispositivo touch (celular de verdade, sem teclado), NÃO abre sozinho ---
    const paginaTouch = await browser.newPage({
      locale: 'pt-BR',
      viewport: { width: 360, height: 760 },
      isMobile: true,
      hasTouch: true,
    });
    await paginaTouch.goto(url);
    await delay(500);
    assert(
      'em dispositivo touch (celular), o painel de ajuda NÃO abre sozinho na primeira visita',
      !(await paginaTouch.locator(SELETOR_PAINEL_AJUDA).isVisible()),
    );
    await paginaTouch.locator('[data-testid="botao-ajuda"]').click();
    assert(
      'em dispositivo touch, o botão "Ajuda" ainda abre o painel manualmente',
      await esperarPainelAjuda(paginaTouch, true),
    );
    await paginaTouch.close();

    for (const [aparelho, opcoes] of [
      ['tablet', { viewport: { width: 1024, height: 768 }, hasTouch: true }],
      ['janela estreita', { viewport: { width: 360, height: 760 } }],
    ]) {
      const pagina = await browser.newPage({ locale: 'pt-BR', ...opcoes });
      await pagina.goto(url);
      await delay(500);
      assert(`${aparelho}: a ajuda não abre sozinha`, !(await pagina.locator(SELETOR_PAINEL_AJUDA).isVisible()));
      await pagina.close();
    }

    console.log('Screenshot do painel de ajuda (360px) salvo em', outDir);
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
