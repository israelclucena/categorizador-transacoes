// E2E só-com-teclado de "Salvar regras" / "Carregar regras" (painel "Regras
// aprendidas"): baixar as regras aprendidas como `.json`, recarregar esse
// mesmo arquivo (ida e volta idêntica), recusar arquivo com versão de
// formato desconhecida e JSON quebrado (sem mudar nada), e desfazer um
// carregamento confirmado com Ctrl+Z. Sobe `ng serve` temporariamente e mata
// o servidor ao final (zero-serving).
//
// Playwright/Chromium: mesma convenção dos demais scripts/e2e-*.mjs --
// NUNCA roda `playwright install` neste projeto; reusa o Chromium já
// instalado no ng-m3 (PW_PLAYWRIGHT/PW_EXECUTABLE) a partir do cache
// compartilhado ~/.cache/ms-playwright.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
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

const port = portaCompartilhada() ?? Number(process.env.E2E_REGRAS_ARQUIVO_PORT ?? 4329);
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

// Diretório isolado só para os arquivos sintéticos de regras usados neste e2e
// (nenhum dado real, nenhum dado baixado da internet).
const dirFixtures = mkdtempSync(path.join(tmpdir(), 'e2e-regras-arquivo-'));
const arquivoRegrasValidas = path.join(dirFixtures, 'regras-validas.json');
const arquivoVersaoDesconhecida = path.join(dirFixtures, 'regras-versao-desconhecida.json');
const arquivoJsonQuebrado = path.join(dirFixtures, 'regras-quebradas.json');

const REGRAS_CARREGAR = [
  { id: 'sintetica-1', padrao: 'Farmacia Sintetica', categoria: 'Saúde' },
  { id: 'sintetica-2', padrao: 'Mercado Sintetico', categoria: 'Alimentação' },
];

writeFileSync(arquivoRegrasValidas, JSON.stringify({ versao: 1, regras: REGRAS_CARREGAR }, null, 2));
writeFileSync(arquivoVersaoDesconhecida, JSON.stringify({ versao: 999, regras: REGRAS_CARREGAR }, null, 2));
writeFileSync(arquivoJsonQuebrado, '{ isso não é json válido');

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
    const page = await browser.newPage({ locale: 'pt-BR', viewport: { width: 1280, height: 1100 }, acceptDownloads: true });
    await page.goto(url);

    // --- Fecha o painel "Como usar" só com teclado e carrega os dados de exemplo.
    await page.waitForSelector('[data-testid="painel-ajuda"]');
    await page.keyboard.press('Escape');
    await page.waitForSelector('[data-testid="painel-ajuda"]', { state: 'detached' });

    const chegouNoExemplo = await tabAte(page, 'botao-carregar-exemplo');
    assert('Tab (sem mouse) chega no botão "Carregar dados de exemplo"', chegouNoExemplo);
    await page.keyboard.press('Enter');
    await page.waitForSelector('.tabela-transacoes');

    // --- Cria uma regra corrigindo a categoria da 1a transação, só com teclado.
    const primeiraLinhaId = await page.evaluate(
      () => document.querySelector('.tabela-transacoes tbody tr')?.getAttribute('data-testid'),
    );
    const chegouNaLinha0 = await tabAte(page, primeiraLinhaId);
    assert('Tab chega na 1a linha da tabela de transações', chegouNaLinha0);
    await page.keyboard.press('Enter');
    await delay(150);
    await page.keyboard.press('ArrowDown');
    await delay(150);
    await page.keyboard.press('Enter');
    await page.waitForSelector('[data-testid="painel-regras"] tbody tr');
    assert('corrigir a categoria da 1a transação cria a regra aprendida', await page.locator('[data-testid="painel-regras"] tbody tr').count() === 1);

    // ====================== CASO 1: SALVAR (teclado, sem mouse) ======================
    const chegouNoSalvar = await tabAte(page, 'botao-salvar-regras');
    assert('Tab chega no botão "Salvar regras"', chegouNoSalvar);
    const [download] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Enter')]);
    const caminhoBaixado = await download.path();
    assert('Enter no botão focado (sem clique de mouse) dispara o download do .json', !!caminhoBaixado);

    const conteudoBaixado = JSON.parse(readFileSync(caminhoBaixado, 'utf8'));
    assert('arquivo baixado grava a versão do formato', conteudoBaixado.versao === 2, JSON.stringify(conteudoBaixado));
    assert(
      'arquivo baixado tem a regra aprendida na tela (ida e volta idêntica)',
      conteudoBaixado.regras.length === 1 && conteudoBaixado.regras[0].padrao === 'Uber Trip Centro',
      JSON.stringify(conteudoBaixado.regras),
    );

    // Reimporta o PRÓPRIO arquivo baixado: substituir as regras atuais pelo
    // que acabou de sair delas tem que resultar no mesmo estado (ida e volta).
    await page.setInputFiles('[data-testid="input-carregar-regras"]', caminhoBaixado);
    await page.waitForSelector('[data-testid="painel-confirmar-carregar-regras"]');
    const textoPreviaIdaEVolta = await page.locator('[data-testid="painel-confirmar-carregar-regras"]').innerText();
    assert('prévia do carregamento mostra quantas regras vão entrar', textoPreviaIdaEVolta.includes('1 regra'), textoPreviaIdaEVolta);
    const chegouConfirmarIdaEVolta = await tabAte(page, 'botao-confirmar-carregar-regras', 10);
    assert('Tab chega no botão "Confirmar carregamento"', chegouConfirmarIdaEVolta);
    await page.keyboard.press('Enter');
    await delay(100);
    const padraoAposIdaEVolta = await page.locator('[data-testid^="regra-padrao-"]').first().inputValue();
    assert(
      'recarregar o próprio arquivo baixado reproduz a mesma regra (ida e volta idêntica)',
      padraoAposIdaEVolta === 'Uber Trip Centro',
      padraoAposIdaEVolta,
    );

    // ====================== CASO 2: CARREGAR (substitui, com confirmação) ======================
    const regrasAntesDeCarregar = await page.locator('[data-testid="painel-regras"] tbody tr').count();
    await page.setInputFiles('[data-testid="input-carregar-regras"]', arquivoRegrasValidas);
    await page.waitForSelector('[data-testid="painel-confirmar-carregar-regras"]');
    const textoPrevia = await page.locator('[data-testid="painel-confirmar-carregar-regras"]').innerText();
    assert('prévia do carregamento anuncia 2 regras do arquivo', textoPrevia.includes('2 regra'), textoPrevia);
    assert(
      'prévia do carregamento anuncia quantas regras atuais serão substituídas',
      textoPrevia.includes(`${regrasAntesDeCarregar} regra`),
      textoPrevia,
    );
    assert(
      'carregar um arquivo válido NÃO substitui antes da confirmação',
      await page.locator('[data-testid="painel-regras"] tbody tr').count() === regrasAntesDeCarregar,
    );

    const chegouConfirmar = await tabAte(page, 'botao-confirmar-carregar-regras', 10);
    assert('Tab chega no botão "Confirmar carregamento"', chegouConfirmar);
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.querySelectorAll('[data-testid="painel-regras"] tbody tr').length === 2);
    const padroesCarregados = await page.locator('[data-testid^="regra-padrao-"]').evaluateAll((els) => els.map((el) => el.value));
    assert(
      'confirmar o carregamento substitui as regras pelas do arquivo',
      padroesCarregados.includes('Farmacia Sintetica') && padroesCarregados.includes('Mercado Sintetico'),
      JSON.stringify(padroesCarregados),
    );
    const anuncioCarregar = await page.locator('[data-testid="anuncio-correcao"]').innerText();
    assert('aria-live anuncia quantas regras foram carregadas', anuncioCarregar.includes('2') && anuncioCarregar.toLowerCase().includes('carregada'), anuncioCarregar);

    // ====================== CASO 3: DESFAZER o carregamento ======================
    await page.keyboard.press('Control+z');
    await page.waitForFunction(() => document.querySelectorAll('[data-testid="painel-regras"] tbody tr').length === 1);
    const padraoAposDesfazer = await page.locator('[data-testid^="regra-padrao-"]').first().inputValue();
    assert(
      'Ctrl+Z desfaz o carregamento e restaura a regra anterior',
      padraoAposDesfazer === 'Uber Trip Centro',
      padraoAposDesfazer,
    );

    // ====================== CASO 4: ARQUIVO COM VERSÃO DESCONHECIDA (recusado) ======================
    await page.setInputFiles('[data-testid="input-carregar-regras"]', arquivoVersaoDesconhecida);
    await page.waitForSelector('[data-testid="erro-regras"]');
    const erroVersao = await page.locator('[data-testid="erro-regras"]').innerText();
    assert('versão de formato desconhecida mostra mensagem de erro clara', erroVersao.toLowerCase().includes('vers'), erroVersao);
    assert(
      'versão desconhecida NÃO abre a prévia de confirmação',
      await page.locator('[data-testid="painel-confirmar-carregar-regras"]').count() === 0,
    );
    assert(
      'versão desconhecida NÃO muda as regras atuais',
      await page.locator('[data-testid="painel-regras"] tbody tr').count() === 1,
    );

    // ====================== CASO 5: JSON QUEBRADO (recusado) ======================
    await page.setInputFiles('[data-testid="input-carregar-regras"]', arquivoJsonQuebrado);
    await page.waitForFunction(
      () => (document.querySelector('[data-testid="erro-regras"]')?.textContent ?? '').toLowerCase().includes('json'),
    );
    const erroJson = await page.locator('[data-testid="erro-regras"]').innerText();
    assert('JSON quebrado mostra mensagem de erro clara', erroJson.toLowerCase().includes('json'), erroJson);
    assert(
      'JSON quebrado NÃO abre a prévia de confirmação',
      await page.locator('[data-testid="painel-confirmar-carregar-regras"]').count() === 0,
    );
    assert(
      'JSON quebrado NÃO muda as regras atuais',
      await page.locator('[data-testid="painel-regras"] tbody tr').count() === 1,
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
