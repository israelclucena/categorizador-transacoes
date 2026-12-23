// E2E do atalho de revisão só-com-teclado na tabela de transações: carrega
// os dados de exemplo inteiramente por teclado, confirma que o foco vai
// pro link "Pular para as transações" assim que a tabela aparece (sem
// passar por categorias/regras -- bug real medido em 48 Tabs), que ativar o link (Enter)
// foca direto a 1a linha, que recarregando a página (dados persistidos) a
// navegação por Tab a partir do topo chega na 1a linha num teto baixo de
// Tabs, que as setas (↑/↓) movem o foco entre as linhas (sem Tab), que
// Enter na linha focada abre o seletor de categoria daquela linha, que a
// correção feita assim funciona (chip "editada" + aria-live + regra
// aprendida), que o foco nunca cai no <body>, e que Ctrl+Z desfaz a
// correção com uma linha/select focado. Também confere que a ajuda "Como
// usar" lista os dois atalhos novos. Sobe `ng serve` temporariamente e
// mata o servidor ao final (zero-serving).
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

const port = portaCompartilhada() ?? Number(process.env.E2E_NAVEGACAO_LINHAS_PORT ?? 4326);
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
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    await page.goto(url);

    // --- Primeira visita: fecha o painel "Como usar" só com teclado.
    await page.waitForSelector('[data-testid="painel-ajuda"]');
    await page.keyboard.press('Escape');
    await page.waitForSelector('[data-testid="painel-ajuda"]', { state: 'detached' });

    // --- Carrega os dados de exemplo só com teclado: Tab até o botão + Enter
    // (nenhum page.mouse / .click()). O foco parte do botão "Ajuda", que
    // recebe o foco de volta ao fechar a ajuda.
    let chegouNoExemplo = false;
    for (let i = 0; i < 20 && !chegouNoExemplo; i++) {
      await page.keyboard.press('Tab');
      chegouNoExemplo = await page.evaluate(
        () => document.activeElement?.closest('[data-testid="botao-carregar-exemplo"]') != null,
      );
    }
    assert('navegação por Tab (sem mouse) chega no botão "Carregar dados de exemplo"', chegouNoExemplo);
    await page.keyboard.press('Enter');
    await page.waitForSelector('.tabela-transacoes');

    const idsLinhas = await page.evaluate(() =>
      Array.from(document.querySelectorAll('.tabela-transacoes tbody tr')).map((tr) =>
        tr.getAttribute('data-testid'),
      ),
    );
    assert('tabela carregou com as 15 linhas de exemplo', idsLinhas.length === 15, `obtido ${idsLinhas.length}`);

    // --- Correção do bug real (medido 23/12, card): carregar a 1a transação da sessão destruía
    // o botão focado e o navegador perdia o rasto de onde continuar o Tab -- a navegação seguinte
    // pulava pro painel de categorias e só voltava pro topo da página depois de passar por TODAS
    // as categorias e regras (48 Tabs reais até a 1a linha). A correção move o foco
    // explicitamente pro link "Pular para as transações" assim que a tabela aparece pela 1a vez
    // -- confere aqui que o foco não se perdeu (não caiu no body nem pulou pra categorias).
    const focoLogoAposCarregar = await page.evaluate(() => document.activeElement?.getAttribute('data-testid'));
    assert(
      'logo depois de carregar os dados de exemplo, o foco vai pro link "Pular para as transações" (sem passar por categorias/regras)',
      focoLogoAposCarregar === 'link-pular-tabela',
      `obtido ${focoLogoAposCarregar}`,
    );

    // --- Ativar o link (Enter) leva direto pra 1a linha -- zero Tabs extras, só a ativação do
    // link: a meta de "no máximo 2 paradas com o link de pular" (Tab até o link, que já está
    // focado aqui, + Enter) fica provada por este par de asserts.
    await page.keyboard.press('Enter');
    const chegouViaLink = await page.evaluate(
      (testid) => document.activeElement?.getAttribute('data-testid') === testid,
      idsLinhas[0],
    );
    assert('Enter no link "Pular para as transações" foca direto a 1a linha da tabela (0 Tabs extras)', chegouViaLink);

    // --- Sem usar o link (ex.: usuário que não sabia que ele existia): recarrega a página (dados
    // persistidos no navegador) e tabula a partir do topo até a 1a linha. Mede o caminho inteiro,
    // incluindo o próprio link como a 1a parada (ele some de vista de novo ao perder o foco, mas
    // continua sendo a 1a parada tabbable da página). O grupo de categorias do filtro virou 1
    // parada só (antes eram N+1, uma por checkbox) -- medido ~18 Tabs reais nesta página com os
    // dados de exemplo, bem abaixo do teto de 40 definido como limite (e muito abaixo dos 48 de antes).
    await page.reload();
    await page.waitForSelector('.tabela-transacoes');
    let chegouNaLinha0 = false;
    let tabsSemLink = 0;
    for (let i = 0; i < 40 && !chegouNaLinha0; i++) {
      await page.keyboard.press('Tab');
      tabsSemLink++;
      chegouNaLinha0 = await page.evaluate(
        (testid) => document.activeElement?.getAttribute('data-testid') === testid,
        idsLinhas[0],
      );
    }
    assert(
      'navegação por Tab a partir do topo (recarregada, dados persistidos) chega na 1a linha em até 40 Tabs',
      chegouNaLinha0,
      `tabs usados: ${tabsSemLink}`,
    );
    console.log(`  (info) Tabs reais do topo até a 1a linha, sem usar o link: ${tabsSemLink}`);

    // --- Seta para baixo move o foco pra 2a e 3a linha, sem precisar de Tab.
    await page.keyboard.press('ArrowDown');
    const focoApos1Down = await page.evaluate(() => document.activeElement?.getAttribute('data-testid'));
    assert(
      '↓ move o foco da 1a pra 2a linha (sem Tab)',
      focoApos1Down === idsLinhas[1],
      `obtido ${focoApos1Down}, esperado ${idsLinhas[1]}`,
    );

    await page.keyboard.press('ArrowDown');
    const focoApos2Down = await page.evaluate(() => document.activeElement?.getAttribute('data-testid'));
    assert(
      '↓ de novo move o foco da 2a pra 3a linha',
      focoApos2Down === idsLinhas[2],
      `obtido ${focoApos2Down}, esperado ${idsLinhas[2]}`,
    );

    // --- Seta para cima volta pra 2a linha.
    await page.keyboard.press('ArrowUp');
    const focoAposUp = await page.evaluate(() => document.activeElement?.getAttribute('data-testid'));
    assert(
      '↑ move o foco de volta da 3a pra 2a linha',
      focoAposUp === idsLinhas[1],
      `obtido ${focoAposUp}, esperado ${idsLinhas[1]}`,
    );

    // --- Tabindex roving: só a linha focada tem tabindex="0"; nenhuma outra linha é tabbable.
    const tabindexes = await page.evaluate(() =>
      Array.from(document.querySelectorAll('.tabela-transacoes tbody tr')).map((tr) => tr.getAttribute('tabindex')),
    );
    assert(
      'tabindex roving: só a linha focada (2a) tem tabindex="0"',
      tabindexes[0] === '-1' && tabindexes[1] === '0' && tabindexes.slice(2).every((t) => t === '-1'),
      JSON.stringify(tabindexes),
    );

    // --- ↑ na 1a linha (sem vizinha acima) não quebra nem perde o foco: navega
    // até lá e confere que ↑ é um no-op seguro.
    await page.keyboard.press('ArrowUp'); // volta pra 1a
    await page.keyboard.press('ArrowUp'); // não há linha acima da 1a: no-op
    const focoAposUpNoLimite = await page.evaluate(() => document.activeElement?.getAttribute('data-testid'));
    assert(
      '↑ na 1a linha não move o foco (no-op seguro) e não o perde',
      focoAposUpNoLimite === idsLinhas[0],
      `obtido ${focoAposUpNoLimite}`,
    );

    // --- Enter na linha focada abre o seletor de categoria DAQUELA linha.
    const categoriaAntes = await page.evaluate(
      (testid) => document.querySelector(`[data-testid="${testid}"] md-outlined-select`)?.value,
      idsLinhas[0],
    );
    await page.keyboard.press('Enter');
    await delay(150);
    const abriu = await page.evaluate(
      // `open` é @state() do md-outlined-select (@material/web) -- propriedade JS interna, não
      // reflete como atributo HTML (não há `aria-expanded` no host), então lê-se via propriedade.
      (testid) => document.querySelector(`[data-testid="${testid}"] md-outlined-select`)?.open === true,
      idsLinhas[0],
    );
    assert('Enter na linha focada abre o seletor de categoria daquela linha', abriu);

    // --- Troca a categoria só com teclado (ArrowDown move o item realçado, Enter confirma)
    // e confere que a correção feita por este caminho funciona de ponta a ponta.
    await delay(150);
    await page.keyboard.press('ArrowDown');
    await delay(150);
    await page.keyboard.press('Enter');
    await page.waitForFunction(
      (args) =>
        document.querySelector(`[data-testid="${args.testid}"] md-outlined-select`)?.value !== args.antes,
      { testid: idsLinhas[0], antes: categoriaAntes },
    );
    const categoriaDepois = await page.evaluate(
      (testid) => document.querySelector(`[data-testid="${testid}"] md-outlined-select`)?.value,
      idsLinhas[0],
    );
    assert(
      'categoria da linha mudou depois do fluxo seta+Enter+seta+Enter',
      categoriaDepois !== categoriaAntes,
      `antes="${categoriaAntes}" depois="${categoriaDepois}"`,
    );

    const linha0El = await page.evaluate((testid) => !!document.querySelector(`[data-testid="${testid}"] .selo-corrigida`), idsLinhas[0]);
    assert('chip "editada" aparece na linha corrigida pelo fluxo de teclado', linha0El);

    const textoAnuncio = await page.locator('[data-testid="anuncio-correcao"]').innerText();
    assert('aria-live anuncia a correção feita pelo fluxo de teclado', textoAnuncio.toLowerCase().includes('corrigida'), `texto="${textoAnuncio}"`);

    // --- Foco nunca se perde: depois de confirmar a troca, o foco continua
    // em algo da página (não caiu no <body>).
    const focoNoBody = await page.evaluate(() => document.activeElement === document.body);
    assert('depois de trocar a categoria, o foco não caiu no <body> (não se perdeu)', !focoNoBody);

    // --- Ctrl+Z desfaz a correção mesmo com o foco dentro do select da linha (não só com um botão
    // focado) -- o handler de navegação por linha não bloqueia a propagação do evento global de undo.
    // `md-outlined-select` dispara `change` 2x no browser real pra uma única escolha (bug da lib,
    // não reproduz em jsdom); corrigirCategoria() (app.ts) ignora a 2a chamada quando ela não muda
    // nada (categoria e corrigida já aplicadas pela 1a), então empilha só UMA correção e 1 Ctrl+Z
    // já basta -- sem retry.
    await page.keyboard.press('Control+z');
    await delay(300);
    const categoriaAposUndo = await page.evaluate(
      (testid) => document.querySelector(`[data-testid="${testid}"] md-outlined-select`)?.value,
      idsLinhas[0],
    );
    assert(
      'Ctrl+Z desfaz a correção feita pelo fluxo de teclado (com o select da linha focado)',
      categoriaAposUndo === categoriaAntes,
      `obtido ${categoriaAposUndo}, esperado ${categoriaAntes}`,
    );
    const textoAnuncioUndo = await page.locator('[data-testid="anuncio-correcao"]').innerText();
    assert('aria-live anuncia o desfazer', textoAnuncioUndo.toLowerCase().includes('desfeito'), `texto="${textoAnuncioUndo}"`);

    const focoNoBodyAposUndo = await page.evaluate(() => document.activeElement === document.body);
    assert('depois do Ctrl+Z, o foco também não caiu no <body>', !focoNoBodyAposUndo);

    // --- Ajuda "Como usar" lista os dois atalhos novos (setas + Enter).
    await page.keyboard.press('?');
    await page.waitForSelector('[data-testid="painel-ajuda"]');
    const textoAtalhos = await page.locator('[data-testid="tabela-atalhos"]').innerText();
    assert(
      'tabela de atalhos menciona as setas para mover entre linhas',
      textoAtalhos.toLowerCase().includes('mover o foco entre as linhas'),
      textoAtalhos,
    );
    assert(
      'tabela de atalhos menciona Enter para abrir a troca de categoria',
      textoAtalhos.includes('Enter') && textoAtalhos.toLowerCase().includes('trocar a categoria'),
      textoAtalhos,
    );
    await page.keyboard.press('Escape');
    await page.waitForSelector('[data-testid="painel-ajuda"]', { state: 'detached' });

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
