// E2E do painel de busca/filtro de transações (app-filtro-transacoes): busca por
// descrição sozinha, filtro por várias categorias (checkboxes) sozinho, os dois
// combinados (união dentro da categoria, interseção com a busca), categoria + faixa
// de valor combinadas, faixa de valor invertida (nada encontrado), o estado vazio, o
// botão "Limpar filtros" voltando ao recorte completo, e a exportação respeitando o
// recorte filtrado (com o aviso de que não é a lista inteira) -- toda interação É por
// teclado (digitação, Tab/Shift+Tab, Espaço para marcar checkbox, Enter em botão),
// sem page.mouse nem .click(). O grupo de categorias (todas as categorias + "Só sem
// categoria") é 1 parada só de Tab -- dentro dele, ArrowDown/ArrowUp movem o foco
// entre as categorias sem precisar de mais Tabs (ver moverNoGrupoCategoria), tabindex
// roving igual ao já usado nas linhas da tabela. Os únicos usos de `locator().focus()` são para
// POSICIONAR o cursor: (a) no campo de busca logo depois de carregar os dados de
// exemplo -- nesse ponto específico o próprio Chromium reatribui o foco de um jeito
// não-determinístico, já que o botão "Carregar dados de exemplo" some do DOM no mesmo
// instante em que a tabela aparece; e (b) de novo no campo de busca logo depois de
// confirmar "Limpar filtros" -- o próprio botão fica desabilitado nesse instante
// (sem filtro ativo) e o navegador tira o foco dele sem destino prévisível (voltar
// pro <body>), então recolocar o cursor na busca evita um Tab-walk de volta ao topo
// inteiro da página. Fora desses dois pontos de partida, toda navegação usa
// Tab/Shift+Tab de verdade, andando até o `data-testid` alvo (sem contar um número
// fixo de Tabs -- robusto a quantos campos o painel de filtros tiver). Sobe `ng serve`
// temporariamente e mata o servidor ao final (zero-serving).
//
// Playwright/Chromium: mesma convenção dos demais scripts/e2e-*.mjs -- NUNCA roda
// `playwright install` neste projeto; reusa o Chromium já instalado no ng-m3
// (PW_PLAYWRIGHT/PW_EXECUTABLE) a partir do cache compartilhado ~/.cache/ms-playwright.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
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

const port = portaCompartilhada() ?? Number(process.env.E2E_FILTRO_BUSCA_PORT ?? 4328);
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

async function contarLinhas(page) {
  return page.evaluate(() => document.querySelectorAll('.tabela-transacoes tbody tr').length);
}

// Pressiona Tab (ou Shift+Tab) repetidamente até o foco chegar no elemento que bate
// com `testid` (ou um descendente/host do shadow DOM) -- robusto a quanto o caminho
// até lá tiver, ao contrário de contar um número fixo de Tabs.
async function tabAte(page, testid, { reverso = false, max = 200 } = {}) {
  for (let i = 0; i < max; i++) {
    const chegou = await page.evaluate(
      (id) => document.activeElement?.closest(`[data-testid="${id}"]`) != null,
      testid,
    );
    if (chegou) return true;
    await page.keyboard.press(reverso ? 'Shift+Tab' : 'Tab');
  }
  return false;
}

async function checkboxMarcado(page, testid) {
  return page.evaluate((id) => document.querySelector(`[data-testid="${id}"] md-checkbox`)?.checked === true, testid);
}

// O grupo de categorias do filtro é 1 parada só de Tab (tabindex roving -- ver
// filtro-transacoes.ts) -- as setas andam ENTRE as categorias sem precisar de Tab. Esta função
// assume o foco já está em algum checkbox do grupo (ver tabAte(page, 'filtro-categorias') logo
// antes) e usa ArrowDown/ArrowUp pra andar até a categoria alvo, calculando a direção e a
// distância a partir da ordem real dos checkboxes no DOM -- não assume uma posição fixa, porque
// qual item está com tabindex="0" muda conforme a última navegação.
async function moverNoGrupoCategoria(page, categoriaAlvo) {
  const testidAlvo = `filtro-categoria-${categoriaAlvo}`;
  const ordem = await page.evaluate(() =>
    Array.from(document.querySelectorAll('[data-testid^="filtro-categoria-"], [data-testid="filtro-sem-categoria"]')).map(
      (el) => el.getAttribute('data-testid'),
    ),
  );
  const indiceAlvo = ordem.indexOf(testidAlvo);
  if (indiceAlvo === -1) throw new Error(`categoria "${categoriaAlvo}" não encontrada no grupo`);
  for (let tentativa = 0; tentativa < ordem.length; tentativa++) {
    const indiceAtual = await page.evaluate(
      (lista) => lista.indexOf(document.activeElement?.closest('[data-testid]')?.getAttribute('data-testid')),
      ordem,
    );
    if (indiceAtual === indiceAlvo) return true;
    await page.keyboard.press(indiceAlvo > indiceAtual ? 'ArrowDown' : 'ArrowUp');
  }
  return false;
}

async function main() {
  await waitForServer(url);

  const { chromium } = require(playwrightModule);
  const executablePath = resolveChromePath();
  const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage({ locale: 'pt-BR', viewport: { width: 1280, height: 900 } });
    await page.goto(url);

    // --- Primeira visita: fecha o painel "Como usar" só com teclado.
    await page.waitForSelector('[data-testid="painel-ajuda"]');
    await page.keyboard.press('Escape');
    await page.waitForSelector('[data-testid="painel-ajuda"]', { state: 'detached' });

    // --- Carrega os dados de exemplo só com teclado: Tab até o botão + Enter.
    const chegouNoExemplo = await tabAte(page, 'botao-carregar-exemplo', { max: 20 });
    assert('navegação por Tab (sem mouse) chega no botão "Carregar dados de exemplo"', chegouNoExemplo);
    await page.keyboard.press('Enter');
    await page.waitForSelector('.tabela-transacoes');
    const totalLinhas = await contarLinhas(page);
    assert('tabela carregou com as 15 linhas de exemplo', totalLinhas === 15, `obtido ${totalLinhas}`);

    // --- Entra no campo de busca (único .focus() do script -- ver comentário no topo).
    await page.locator('[data-testid="filtro-busca"]').focus();
    const focoNaBusca = await page.evaluate(
      () => document.activeElement?.getAttribute('data-testid') === 'filtro-busca',
    );
    assert('campo de busca está focado (ponto de partida da navegação por teclado no painel de filtros)', focoNaBusca);

    // ================= 1. Busca sozinha (por teclado) =================
    await page.keyboard.type('uber');
    await page.waitForFunction(() => document.querySelectorAll('.tabela-transacoes tbody tr').length === 1);
    const linhasBusca = await page.evaluate(() =>
      Array.from(document.querySelectorAll('.tabela-transacoes tbody tr')).map((tr) => tr.textContent ?? ''),
    );
    assert(
      'busca por "uber" (digitada por teclado) filtra para 1 linha contendo "Uber"',
      linhasBusca.length === 1 && linhasBusca[0].toLowerCase().includes('uber'),
      JSON.stringify(linhasBusca),
    );
    const resumoBusca = await page.locator('[data-testid="filtros-resumo"]').innerText();
    assert('região aria-live anuncia "1 transação" após a busca', resumoBusca.includes('1 transação'), resumoBusca);

    // ================= 2. Tab (sem mouse) até o GRUPO de categoria, setas até "Transporte" =================
    // O grupo inteiro (todas as categorias + "Só sem categoria") é 1 parada só de Tab -- dentro
    // dele, ArrowDown/ArrowUp movem o foco sem precisar de mais Tabs.
    // Os filtros de categoria e valor ficam recolhidos: abre pelo teclado, uma vez.
    const chegouNoMaisFiltros = await tabAte(page, 'mais-filtros');
    assert('Tab (sem mouse) a partir da busca chega em "Filtrar por categoria e valor"', chegouNoMaisFiltros);
    await page.keyboard.press('Enter');
    const chegouNoGrupo = await tabAte(page, 'filtro-categorias');
    assert('Tab (sem mouse) a partir da busca chega no grupo de categorias (1 parada só)', chegouNoGrupo);
    const chegouNaCategoria = await moverNoGrupoCategoria(page, 'Transporte');
    assert('Setas (sem Tab) dentro do grupo chegam na categoria "Transporte"', chegouNaCategoria);
    await page.keyboard.press('Space');
    await delay(100);
    const transporteMarcada = await checkboxMarcado(page, 'filtro-categoria-Transporte');
    assert('Espaço (teclado) marca a checkbox "Transporte"', transporteMarcada);

    // ================= 3. Busca + categoria combinados (interseção, não união) =================
    const contagemCombinada = await contarLinhas(page);
    assert(
      'busca "uber" + categoria "Transporte" combinados ainda mostram só 1 linha (a mesma da busca sozinha)',
      contagemCombinada === 1,
      `obtido ${contagemCombinada}`,
    );

    // Limpa só a busca (Shift+Tab de volta pro campo + apagar) para medir "só
    // categoria" e provar que o resultado do passo 3 era de fato um E lógico.
    const voltouNaBusca = await tabAte(page, 'filtro-busca', { reverso: true });
    assert('Shift+Tab (sem mouse) volta da checkbox de categoria para o campo de busca', voltouNaBusca);
    await page.keyboard.press('Control+a');
    await page.keyboard.press('Backspace');
    await page.waitForFunction(() => document.querySelector('[data-testid="filtro-busca"]')?.value === '');
    // Transporte sozinho (CSV de exemplo): Uber Trip Centro, Posto Combustivel Ipiranga e 99App
    // Corrida Noturna -- 3 linhas, mais que a interseção com "uber" do passo 3 (1 linha).
    await page.waitForFunction(() => document.querySelectorAll('.tabela-transacoes tbody tr').length === 3);
    const contagemSoCategoria = await contarLinhas(page);
    assert(
      'só categoria "Transporte" (busca limpa por teclado) mostra 3 linhas — mais que a interseção do passo 3',
      contagemSoCategoria === 3 && contagemSoCategoria > contagemCombinada,
      `obtido ${contagemSoCategoria}`,
    );

    // ================= 4. "Limpar filtros" (Tab + Enter, sem mouse) =================
    const chegouNoLimpar1 = await tabAte(page, 'botao-limpar-filtros');
    assert('Tab (sem mouse) chega no botão "Limpar filtros" com a categoria "Transporte" ativa', chegouNoLimpar1);
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.querySelectorAll('.tabela-transacoes tbody tr').length === 15);
    const transporteDesmarcadaDepoisDeLimpar = await checkboxMarcado(page, 'filtro-categoria-Transporte');
    assert('Enter em "Limpar filtros" (teclado) desmarca a checkbox "Transporte"', transporteDesmarcadaDepoisDeLimpar === false);

    // Recoloca o cursor na busca -- o botão "Limpar filtros" ficou desabilitado no
    // instante do clique e o foco voltou pro <body> (ver comentário no topo).
    await page.locator('[data-testid="filtro-busca"]').focus();

    // ================= 5. Várias categorias (união) + faixa de valor combinadas =================
    const chegouNoGrupo2 = await tabAte(page, 'filtro-categorias');
    assert('Tab (sem mouse) chega de novo no grupo de categorias', chegouNoGrupo2);
    const chegouAlimentacao = await moverNoGrupoCategoria(page, 'Alimentação');
    assert('Setas (sem Tab) dentro do grupo chegam na categoria "Alimentação"', chegouAlimentacao);
    await page.keyboard.press('Space');
    const chegouSaude = await moverNoGrupoCategoria(page, 'Saúde');
    assert('Setas (sem Tab) dentro do grupo chegam na categoria "Saúde"', chegouSaude);
    await page.keyboard.press('Space');
    await delay(100);
    // União Alimentação+Saúde no CSV de exemplo: Mercado Bom Preco, iFood Pedido 4521,
    // Restaurante Sabor Caseiro, Supermercado Dia a Dia (Alimentação) + Farmacia Saude
    // Total (Saúde) -- 5 linhas.
    await page.waitForFunction(() => document.querySelectorAll('.tabela-transacoes tbody tr').length === 5);
    assert('categorias "Alimentação" + "Saúde" marcadas mostram a união das duas (5 linhas)', (await contarLinhas(page)) === 5);

    const chegouValorMin = await tabAte(page, 'filtro-valor-min');
    assert('Tab (sem mouse) chega no campo de valor mínimo', chegouValorMin);
    await page.keyboard.type('-100');
    const chegouValorMax = await tabAte(page, 'filtro-valor-max');
    assert('Tab (sem mouse) chega no campo de valor máximo', chegouValorMax);
    await page.keyboard.type('-20');
    // Faixa [-100,-20] sobre a união de 5 linhas: só iFood (-37.90), Restaurante
    // (-68.00) e Farmacia (-28.75) sobram -- Mercado (-152.30) e Supermercado
    // (-210.15) ficam fora por abaixo do mínimo.
    await page.waitForFunction(() => document.querySelectorAll('.tabela-transacoes tbody tr').length === 3);
    assert(
      'categoria (união) + faixa de valor combinadas (E lógico) estreitam de 5 para 3 linhas',
      (await contarLinhas(page)) === 3,
    );

    // ================= 6. Faixa de valor invertida (mínimo > máximo): nada encontrado =================
    const voltouNoValorMin = await tabAte(page, 'filtro-valor-min', { reverso: true });
    assert('Shift+Tab (sem mouse) volta ao campo de valor mínimo', voltouNoValorMin);
    await page.keyboard.press('Control+a');
    await page.keyboard.type('100');
    await page.waitForSelector('[data-testid="estado-vazio-filtro"]');
    const textoVazio = await page.locator('[data-testid="estado-vazio-filtro"]').innerText();
    assert(
      'faixa de valor invertida (mínimo 100 > máximo -20) mostra o estado vazio dedicado',
      textoVazio.toLowerCase().includes('nenhuma transação'),
      textoVazio,
    );
    const resumoVazio = await page.locator('[data-testid="filtros-resumo"]').innerText();
    assert('região aria-live anuncia "0 transações" no estado vazio', resumoVazio.includes('0 transações'), resumoVazio);

    // ================= 7. "Limpar filtros" de novo volta para as 15 transações =================
    const chegouNoLimpar2 = await tabAte(page, 'botao-limpar-filtros');
    assert('Tab (sem mouse) chega de novo no botão "Limpar filtros"', chegouNoLimpar2);
    const habilitadoAntes = await page.evaluate(
      () => document.querySelector('[data-testid="botao-limpar-filtros"] md-text-button')?.disabled === false,
    );
    assert('botão "Limpar filtros" está habilitado com filtros ativos', habilitadoAntes);
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.querySelectorAll('.tabela-transacoes tbody tr').length === 15);
    const habilitadoDepois = await page.evaluate(
      () => document.querySelector('[data-testid="botao-limpar-filtros"] md-text-button')?.disabled === true,
    );
    assert('botão "Limpar filtros" volta a ficar desabilitado sem filtro ativo', habilitadoDepois);

    // Recoloca o cursor na busca (mesmo motivo do passo 4 -- botão desabilitado no clique).
    await page.locator('[data-testid="filtro-busca"]').focus();

    // ================= 8. Exportar respeita o recorte filtrado (com aviso) =================
    await page.keyboard.type('uber');
    await page.waitForFunction(() => document.querySelectorAll('.tabela-transacoes tbody tr').length === 1);

    const avisoVisivel = await page.locator('[data-testid="aviso-exportacao-filtrada"]').isVisible();
    assert('aviso visível de que a exportação é só do recorte filtrado aparece com filtro ativo', avisoVisivel);

    const chegouNoExportar = await tabAte(page, 'botao-exportar-csv');
    assert('Tab (sem mouse) chega no botão "Exportar CSV" com a busca ativa', chegouNoExportar);
    const [download] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Enter')]);
    const caminhoBaixado = await download.path();
    assert('Enter no botão "Exportar CSV" focado (teclado) dispara o download', !!caminhoBaixado);
    const csvBaixado = readFileSync(caminhoBaixado, 'utf8').replace(/^﻿/, '');
    const linhasCsvBaixado = csvBaixado.trim().split(/\r?\n/);
    assert(
      'CSV exportado com busca ativa só traz a transação filtrada, não as 15 importadas',
      linhasCsvBaixado.length === 2 && linhasCsvBaixado[1].includes('Uber Trip Centro'),
      `linhas=${JSON.stringify(linhasCsvBaixado)}`,
    );
    // O anúncio entra na tela no ciclo seguinte ao download; espera por ele antes de conferir o texto.
    await page
      .waitForFunction(() => /Exportando/.test(document.querySelector('[data-testid="anuncio-correcao"]')?.textContent ?? ''), null, {
        timeout: 5000,
      })
      .catch(() => {});
    const anuncioExportacao = await page.locator('[data-testid="anuncio-correcao"]').innerText();
    assert(
      'o anúncio de leitor de tela avisa que a exportação foi só do recorte filtrado (1 de 15)',
      anuncioExportacao.includes('1') && anuncioExportacao.includes('15') && anuncioExportacao.toLowerCase().includes('filtrado'),
      anuncioExportacao,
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
