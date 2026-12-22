// E2E do painel de busca/filtro de transações: busca por descrição
// sozinha, filtro de categoria sozinho, os dois combinados (interseção,
// não união), o estado vazio quando nada bate, e o botão "Limpar filtros"
// voltando ao recorte completo -- toda interação É por teclado (digitação,
// seleção por ArrowDown+Enter no md-outlined-select, Tab entre os campos e
// Enter no botão), sem page.mouse nem .click(). O único uso de
// `locator().focus()` é para POSICIONAR o cursor no campo de busca depois
// de carregar os dados de exemplo -- nesse ponto específico o próprio
// Chromium reatribui o foco de um jeito não-determinístico (o botão
// "Carregar dados de exemplo" some do DOM no mesmo instante em que a
// tabela aparece), então um Tab-walk contado a partir dali é frágil; a
// partir desse ponto de partida, toda navegação entre os campos do painel
// de filtros usa Tab/Shift+Tab de verdade. Sobe `ng serve` temporariamente
// e mata o servidor ao final (zero-serving).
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
    // (nenhum page.mouse / .click()).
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
    const totalLinhas = await contarLinhas(page);
    assert('tabela carregou com as 15 linhas de exemplo', totalLinhas === 15, `obtido ${totalLinhas}`);

    // --- Entra no campo de busca. O botão que recebeu o Enter acima sai do DOM no
    // mesmo instante (a tela de importação vira o dashboard completo), e a
    // reatribuição de foco do Chromium nesse instante específico não é
    // determinística o bastante para contar Tabs a partir daí -- por isso o
    // ÚNICO uso de .focus() do script é aqui, como ponto de partida; toda
    // navegação ENTRE os campos do painel de filtros, a partir deste ponto,
    // usa Tab/Shift+Tab de verdade (ver blocos abaixo).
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

    // ================= 2. Tab (sem mouse) do campo de busca até o filtro de categoria =================
    await page.keyboard.press('Tab');
    const chegouNaCategoria = await page.evaluate(
      () => document.activeElement?.closest('[data-testid="filtro-categoria"]') != null,
    );
    assert('Tab (sem mouse) move do campo de busca para o select de filtro por categoria', chegouNaCategoria);

    // Abre o select com Enter, desce 2 opções com ArrowDown ("Todas as categorias"
    // realçada -> "Alimentação" -> "Transporte", ordem fixa de CATEGORIAS) e confirma
    // com Enter -- escolha deliberada: "uber" cai em Transporte (ver
    // categorizer.service.ts), então este filtro é o que permite testar interseção
    // de verdade no passo 3.
    await page.keyboard.press('Enter');
    await delay(150);
    await page.keyboard.press('ArrowDown');
    await delay(100);
    await page.keyboard.press('ArrowDown');
    await delay(100);
    await page.keyboard.press('Enter');
    await delay(200);
    const categoriaEscolhida = await page.evaluate(
      () => document.querySelector('[data-testid="filtro-categoria"] md-outlined-select')?.value,
    );
    assert('filtro de categoria (ArrowDown+Enter por teclado) selecionou "Transporte"', categoriaEscolhida === 'Transporte', `obtido "${categoriaEscolhida}"`);

    // ================= 3. Busca + categoria combinados (interseção, não união) =================
    const contagemCombinada = await contarLinhas(page);
    assert(
      'busca "uber" + categoria "Transporte" combinados ainda mostram só 1 linha (a mesma da busca sozinha)',
      contagemCombinada === 1,
      `obtido ${contagemCombinada}`,
    );

    // Limpa só a busca (foco volta pro campo com Shift+Tab, real, sem reflow de
    // botões no meio do caminho) para medir "só categoria" e provar que o
    // filtro de categoria sozinho é mais amplo que a interseção -- ou seja,
    // que o resultado do passo 3 era de fato um E lógico, não um OU.
    await page.keyboard.press('Shift+Tab');
    const voltouNaBusca = await page.evaluate(
      () => document.activeElement?.getAttribute('data-testid') === 'filtro-busca',
    );
    assert('Shift+Tab (sem mouse) volta do filtro de categoria para o campo de busca', voltouNaBusca);
    await delay(150);
    await page.keyboard.press('Control+a');
    await page.keyboard.press('Backspace');
    await page.waitForFunction(() => document.querySelector('[data-testid="filtro-busca"]')?.value === '');
    // Transporte sozinho (CSV de exemplo): Uber Trip Centro, Posto Combustivel Ipiranga e 99App
    // Corrida Noturna (todas batem em alguma palavra-chave de categorizer.service.ts) -- 3 linhas,
    // mais que a interseção com "uber" do passo 3 (1 linha).
    await page.waitForFunction(() => document.querySelectorAll('.tabela-transacoes tbody tr').length === 3);
    const contagemSoCategoria = await contarLinhas(page);
    assert(
      'só categoria "Transporte" (busca limpa por teclado) mostra 3 linhas — mais que a interseção do passo 3',
      contagemSoCategoria === 3 && contagemSoCategoria > contagemCombinada,
      `obtido ${contagemSoCategoria}`,
    );

    // ================= 4. Estado vazio =================
    await page.keyboard.type('zzz-inexistente-zzz');
    await page.waitForSelector('[data-testid="estado-vazio-filtro"]');
    const textoVazio = await page.locator('[data-testid="estado-vazio-filtro"]').innerText();
    assert(
      'busca sem correspondência (com categoria ainda ativa) mostra o estado vazio dedicado',
      textoVazio.toLowerCase().includes('nenhuma transação'),
      textoVazio,
    );
    const semTabela = await page.evaluate(() => document.querySelector('.tabela-transacoes') === null);
    assert('estado vazio não renderiza a tabela de transações', semTabela);
    const resumoVazio = await page.locator('[data-testid="filtros-resumo"]').innerText();
    assert('região aria-live anuncia "0 transação" no estado vazio', resumoVazio.includes('0 transação'), resumoVazio);

    // ================= 5. Botão "Limpar filtros" (Tab + Enter, sem mouse) =================
    // Do campo de busca (ainda focado) até "Limpar filtros": busca -> categoria -> mês -> limpar.
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    const chegouNoLimpar = await page.evaluate(
      () => document.activeElement?.closest('[data-testid="botao-limpar-filtros"]') != null,
    );
    assert('3 Tabs (sem mouse) a partir da busca chegam no botão "Limpar filtros"', chegouNoLimpar);
    const habilitadoAntes = await page.evaluate(
      () => document.querySelector('[data-testid="botao-limpar-filtros"] md-text-button')?.disabled === false,
    );
    assert('botão "Limpar filtros" está habilitado com busca e categoria ativos', habilitadoAntes);

    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.querySelectorAll('.tabela-transacoes tbody tr').length === 15);
    const buscaLimpa = await page.evaluate(() => document.querySelector('[data-testid="filtro-busca"]')?.value ?? '');
    assert('Enter no botão "Limpar filtros" (teclado) zera a busca', buscaLimpa === '', `valor="${buscaLimpa}"`);
    const categoriaLimpa = await page.evaluate(
      () => document.querySelector('[data-testid="filtro-categoria"] md-outlined-select')?.value,
    );
    assert('Enter no botão "Limpar filtros" (teclado) zera o filtro de categoria', categoriaLimpa === 'todas', `valor="${categoriaLimpa}"`);
    const totalFinal = await contarLinhas(page);
    assert('depois de limpar os filtros, as 15 transações voltam a aparecer', totalFinal === 15, `obtido ${totalFinal}`);
    const habilitadoDepois = await page.evaluate(
      () => document.querySelector('[data-testid="botao-limpar-filtros"] md-text-button')?.disabled === true,
    );
    assert('botão "Limpar filtros" volta a ficar desabilitado sem filtro ativo', habilitadoDepois);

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
