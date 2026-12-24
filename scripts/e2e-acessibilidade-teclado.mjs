// E2E de acessibilidade: roda axe-core nas 2 telas do
// categorizador (estado vazio/importação e estado carregado com tabela +
// regras) e refaz o fluxo importar -> corrigir categoria usando SOMENTE
// teclado (Tab/Enter/ArrowDown — nenhum page.mouse/.click() depois do
// upload). Sobe `ng serve` temporariamente e mata o servidor ao final
// (zero-serving).
//
// Playwright/Chromium: mesma convenção de scripts/capture-screenshots.mjs e
// scripts/e2e-fluxo-completo.mjs -- NUNCA roda `playwright install` neste
// projeto; reusa o Chromium já instalado no ng-m3 (PW_PLAYWRIGHT/
// PW_EXECUTABLE) a partir do cache compartilhado ~/.cache/ms-playwright.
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

const AXE_PATH = require.resolve('axe-core');

const port = portaCompartilhada() ?? Number(process.env.E2E_A11Y_PORT ?? 4324);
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

async function rodarAxe(page, nomeDaTela) {
  await page.addScriptTag({ path: AXE_PATH });
  const resultado = await page.evaluate(async () => {
    // @ts-ignore -- axe injetado via addScriptTag
    return await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa'] } });
  });
  const serias = resultado.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  const detalhe = serias
    .map((v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)
    .join(' | ');
  assert(`axe sem violações sérias/críticas — ${nomeDaTela}`, serias.length === 0, detalhe);
  if (resultado.violations.length > serias.length) {
    console.log(
      `  (info, não bloqueia) outras violações não-sérias em ${nomeDaTela}: ` +
        resultado.violations
          .filter((v) => v.impact !== 'serious' && v.impact !== 'critical')
          .map((v) => `${v.id}(${v.impact})`)
          .join(', '),
    );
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

  const { chromium } = require(playwrightModule);
  const executablePath = resolveChromePath();
  const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });
  try {
    const amostraCsv = path.join(root, 'public', 'dados-exemplo.csv');

    const page = await browser.newPage({ locale: 'pt-BR', viewport: { width: 1280, height: 900 } });
    await page.goto(url);

    // --- Primeira visita: o painel "Como usar" abre sozinho.
    // Usuário de teclado fecha com Esc (sem mouse) antes de seguir o fluxo.
    await page.waitForSelector('[data-testid="painel-ajuda"]');
    await page.keyboard.press('Escape');
    await page.waitForSelector('[data-testid="painel-ajuda"]', { state: 'detached' });
    assert(
      'primeira visita: Esc fecha o painel "Como usar" só com teclado',
      (await page.locator('[data-testid="sobreposicao-ajuda"]').count()) === 0,
    );

    // --- Tela 1: estado vazio / importação
    await rodarAxe(page, 'tela 1 (estado vazio / importação)');

    // Foco visível: Tab até um controle nativo nosso (sem estilo M3 embutido)
    // e confere que o halo de foco da CSS (app.css) está realmente aplicado.
    // botao-desfazer começa desabilitado (sem ação pra desfazer ainda) e não
    // entra no tab order; botao-tema está sempre habilitado e é o
    // 1º parada real.
    // Desde o focus trap do painel de ajuda, o Esc acima devolve o foco ao
    // botao-ajuda; a navegação por Tab parte dele (não mais do topo da página).
    // link-exemplo é um <a> nativo (não um componente M3) -- alvo estável
    // pra esta checagem mesmo depois de "Apagar tudo" ter saído do tab
    // order no estado vazio (UX-CATEG-4: oculto enquanto não há
    // transação/regra pra apagar).
    await page.keyboard.press('Tab'); // input-csv
    await page.keyboard.press('Tab'); // botao-carregar-exemplo
    await page.keyboard.press('Tab'); // link-exemplo
    const estiloFoco = await page.evaluate(() => {
      const el = document.activeElement;
      return { className: el?.className, boxShadow: getComputedStyle(el).boxShadow };
    });
    assert(
      'foco visível: .link-exemplo ganha halo de foco (box-shadow) ao navegar por Tab',
      estiloFoco.className === 'link-exemplo' && estiloFoco.boxShadow !== 'none',
      JSON.stringify(estiloFoco),
    );

    // --- Importar (setInputFiles é a única via headless de upload; não há
    // clique de mouse real envolvido, é a API padrão de automação de input
    // de arquivo, inclusive em testes 100% de teclado). A seleção do
    // arquivo abre a tela de conferência de colunas antes de importar --
    // confirma ali
    // primeiro, só com teclado (Tab até o botão + Enter), pra só então
    // chegar na tabela.
    await page.setInputFiles('[data-testid="input-csv"]', amostraCsv);

    // --- Tela de conferência de colunas: o upload não importa
    // mais direto, primeiro mostra o formato detectado e espera confirmação.
    await page.waitForSelector('[data-testid="painel-conferencia"]');
    await rodarAxe(page, 'tela de conferência de colunas (antes de confirmar)');

    // Confirma a importação SÓ com teclado: Tab até o foco entrar no botão
    // "Confirmar importação" e Enter (nenhum page.mouse / .click()).
    let chegouNoConfirmar = false;
    for (let i = 0; i < 200 && !chegouNoConfirmar; i++) {
      await page.keyboard.press('Tab');
      chegouNoConfirmar = await page.evaluate(
        () => document.activeElement?.closest('[data-testid="botao-confirmar-importacao"]') != null,
      );
    }
    assert('navegação por Tab (sem mouse) chega no botão "Confirmar importação"', chegouNoConfirmar);
    await page.keyboard.press('Enter');
    // `table` sozinho não serve: a 1a tabela do DOM agora é a alternativa
    // textual do gráfico, não a de transações.
    await page.waitForSelector('.painel-tabela table');

    // --- Tela 2: tabela de transações + painel de regras carregados
    await rodarAxe(page, 'tela 2 (tabela + regras carregadas)');

    assert('anúncio de correção começa vazio antes de qualquer correção', (await page.locator('[data-testid="anuncio-correcao"]').innerText()) === '');

    const primeiroTestid = await page.evaluate(
      // escopo na tabela de transações: o painel de categorias
      // também usa testids "categoria-*" (categoria-nome-*, categoria-status-*).
      () => document.querySelector('.painel-tabela [data-testid^="categoria-"]')?.getAttribute('data-testid'),
    );
    assert('existe select de categoria com data-testid na 1a transação', !!primeiroTestid, String(primeiroTestid));

    const categoriaAntes = await page.evaluate(
      (testid) => document.querySelector(`[data-testid="${testid}"] md-outlined-select`)?.value,
    primeiroTestid);
    assert('categoria inicial da 1a transação (Uber) é Transporte', categoriaAntes === 'Transporte', `obtido ${categoriaAntes}`);

    // --- Corrigir a categoria da 1a transação SOMENTE com teclado (nenhum
    // page.mouse / .click() a partir daqui). Navega por Tab, em vez de
    // contar um número fixo de pressões, até o foco entrar na linha da
    // 1a transação -- contar Tabs é frágil (depende de onde o foco estava
    // antes), o alvo real é esse elemento específico. Dali, Enter abre a
    // edição da linha já na lista de categorias.
    const linhaTestid = primeiroTestid.replace('categoria-', 'linha-transacao-');
    let chegou = false;
    for (let i = 0; i < 200 && !chegou; i++) {
      await page.keyboard.press('Tab');
      chegou = await page.evaluate(
        (testid) => document.activeElement?.getAttribute('data-testid') === testid,
        linhaTestid,
      );
    }
    assert('navegação por Tab (sem mouse) chega na linha da 1a transação', chegou);

    await page.keyboard.press('Enter'); // abre o menu do select no item atualmente selecionado
    await delay(200);
    assert(
      'Enter na linha põe o foco no select de categoria da 1a transação',
      await page.evaluate(
        (testid) => document.activeElement?.closest(`[data-testid="${testid}"]`) != null,
        primeiroTestid,
      ),
    );
    await page.keyboard.press('ArrowDown'); // Transporte -> Moradia
    await delay(150);
    await page.keyboard.press('ArrowDown'); // Moradia -> Lazer
    await delay(150);
    await page.keyboard.press('Enter'); // confirma Lazer
    await page.waitForFunction(
      (testid) => document.querySelector(`[data-testid="${testid}"] md-outlined-select`)?.value === 'Lazer',
      primeiroTestid,
    );

    const categoriaDepois = await page.evaluate(
      (testid) => document.querySelector(`[data-testid="${testid}"] md-outlined-select`)?.value,
    primeiroTestid);
    assert('teclado-only: categoria da 1a transação muda para Lazer', categoriaDepois === 'Lazer', `obtido ${categoriaDepois}`);

    await page.waitForSelector('.selo-corrigida');
    assert('selo "editada" aparece após corrigir a categoria só com teclado', await page.locator('.selo-corrigida').first().isVisible());

    const textoAnuncio = await page.locator('[data-testid="anuncio-correcao"]').innerText();
    assert(
      'região aria-live anuncia a correção (nome da categoria nova)',
      textoAnuncio.includes('Lazer') && textoAnuncio.toLowerCase().includes('corrigida'),
      `texto="${textoAnuncio}"`,
    );

    const linhasRegras = page.locator('[data-testid="painel-regras"] tbody tr');
    assert('correção via teclado também cria a regra aprendida', (await linhasRegras.count()) === 1, `obtido ${await linhasRegras.count()}`);

    // --- Tela 2 de novo, agora com a correção aplicada (chip "editada" + aria-live preenchido).
    // O md-outlined-select (@material/web, vendorizado) deixa um estado transitório de
    // aria-hidden-focus no listbox por ~100-200ms durante a animação de fechar o menu
    // (confirmado isolando: some sozinho, sem nenhuma mudança de DOM nossa). Espera a
    // animação assentar antes de rodar o axe, pra não medir um frame de transição.
    await delay(300);
    await rodarAxe(page, 'tela 2 depois da correção (chip + aria-live preenchidos)');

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
