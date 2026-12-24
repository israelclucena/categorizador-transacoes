// E2E só-com-teclado do painel "Seus dados" (app-backup-dados): baixar uma cópia completa (
// transações, regras, categorias, metas e preferências) num .json, restaurar essa MESMA cópia num
// perfil novo (contexto de navegador isolado = "outro aparelho", storage próprio), reimportar sem
// duplicar nada ("juntar") e recusar arquivo de versão futura ou JSON quebrado sem mudar nada. Sobe
// `ng serve` temporariamente e mata o servidor ao final (zero-serving).
//
// Playwright/Chromium: mesma convenção dos demais scripts/e2e-*.mjs -- NUNCA roda
// `playwright install` neste projeto; reusa o Chromium já instalado no ng-m3
// (PW_PLAYWRIGHT/PW_EXECUTABLE) a partir do cache compartilhado ~/.cache/ms-playwright.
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

const port = portaCompartilhada() ?? Number(process.env.E2E_BACKUP_DADOS_PORT ?? 4332);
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

async function fecharAjudaECarregarExemplo(page) {
  await page.waitForSelector('[data-testid="painel-ajuda"]');
  await page.keyboard.press('Escape');
  await page.waitForSelector('[data-testid="painel-ajuda"]', { state: 'detached' });
  const chegou = await tabAte(page, 'botao-carregar-exemplo');
  await page.keyboard.press('Enter');
  await page.waitForSelector('.tabela-transacoes');
  return chegou;
}

function contarLinhas(page) {
  return page.locator('.tabela-transacoes tbody tr').count();
}

const dirFixtures = mkdtempSync(path.join(tmpdir(), 'e2e-backup-dados-'));
const arquivoJsonQuebrado = path.join(dirFixtures, 'backup-quebrado.json');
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
    // ====================== PERFIL 1: baixar a cópia ======================
    const perfil1 = await browser.newContext({ locale: 'pt-BR', viewport: { width: 1280, height: 1100 }, acceptDownloads: true });
    const page1 = await perfil1.newPage();
    await page1.goto(url);

    const chegouNoExemplo = await fecharAjudaECarregarExemplo(page1);
    assert('Tab (sem mouse) chega no botão "Carregar dados de exemplo"', chegouNoExemplo);
    const totalOriginal = await contarLinhas(page1);
    assert('dados de exemplo carregados têm pelo menos 1 transação', totalOriginal > 0, String(totalOriginal));

    assert('painel "Seus dados" está na tela', await page1.locator('[data-testid="painel-backup-dados"]').count() === 1);

    // Com transações na tela, o painel começa recolhido: abre pelo teclado, no próprio título.
    const chegouNoTitulo = await tabAte(page1, 'painel-backup-dados');
    assert('Tab (sem mouse) chega no título de "Seus dados"', chegouNoTitulo);
    await page1.keyboard.press('Enter');
    const chegouNoBaixar = await tabAte(page1, 'botao-backup-baixar');
    assert('Tab chega no botão "Baixar cópia"', chegouNoBaixar);
    const [download] = await Promise.all([page1.waitForEvent('download'), page1.keyboard.press('Enter')]);
    const caminhoBaixado = await download.path();
    assert('Enter no botão focado (sem clique de mouse) dispara o download do .json', !!caminhoBaixado);

    // Copia pro diretório de fixtures próprio: o arquivo de download do Playwright vive num
    // diretório de artefatos ligado ao contexto do navegador e some quando `perfil1.close()`
    // roda logo abaixo -- precisamos do arquivo sobrevivendo pra reimportar no perfil 2.
    const conteudoBaixadoTexto = readFileSync(caminhoBaixado, 'utf8');
    const caminhoBackup = path.join(dirFixtures, 'backup-baixado.json');
    writeFileSync(caminhoBackup, conteudoBaixadoTexto);
    const backup = JSON.parse(conteudoBaixadoTexto);
    assert('arquivo baixado grava a versão do formato', backup.versao === 1, JSON.stringify(backup.versao));
    assert(
      'arquivo baixado tem todas as transações da tela (ida e volta idêntica)',
      backup.transacoes.length === totalOriginal,
      `arquivo=${backup.transacoes.length} tela=${totalOriginal}`,
    );
    assert('arquivo baixado tem os 5 campos do backup completo', ['transacoes', 'regras', 'categorias', 'metas', 'preferencias'].every((campo) => campo in backup));
    assert(
      'arquivo baixado grava as preferências (mês do filtro + tema)',
      typeof backup.preferencias?.filtroMes === 'string' && (backup.preferencias?.tema === 'claro' || backup.preferencias?.tema === 'escuro'),
      JSON.stringify(backup.preferencias),
    );

    // Arquivo de versão futura, derivado do real baixado (mesmo formato, só a versão muda).
    const arquivoVersaoFutura = path.join(dirFixtures, 'backup-versao-futura.json');
    writeFileSync(arquivoVersaoFutura, JSON.stringify({ ...backup, versao: 999 }));

    await page1.close();
    await perfil1.close();

    // ====================== PERFIL 2 (outro aparelho): restaurar a cópia ======================
    const perfil2 = await browser.newContext({ locale: 'pt-BR', viewport: { width: 1280, height: 1100 }, acceptDownloads: true });
    const page2 = await perfil2.newPage();
    await page2.goto(url);
    await page2.waitForSelector('[data-testid="painel-ajuda"]');
    await page2.keyboard.press('Escape');
    await page2.waitForSelector('[data-testid="painel-ajuda"]', { state: 'detached' });

    assert('perfil novo começa sem transações (storage isolado = outro aparelho)', (await contarLinhas(page2)) === 0);

    await page2.setInputFiles('[data-testid="input-backup-restaurar"]', caminhoBackup);
    await page2.waitForSelector('[data-testid="painel-backup-previa"]');
    const textoPreviaRestaurar = await page2.locator('[data-testid="painel-backup-previa"]').innerText();
    assert(
      'prévia anuncia quantas transações vão entrar',
      textoPreviaRestaurar.includes(`${totalOriginal} transaç`),
      textoPreviaRestaurar,
    );
    assert(
      'restaurar NÃO muda nada antes da confirmação',
      (await contarLinhas(page2)) === 0,
    );

    // Quem escolhe o arquivo fica com o foco no próprio campo; `setInputFiles` não faz isso.
    await page2.locator('[data-testid=\"input-backup-restaurar\"]').focus();
    const chegouConfirmar1 = await tabAte(page2, 'botao-backup-confirmar', 20);
    assert('Tab chega no botão "Confirmar restauração"', chegouConfirmar1);
    await page2.keyboard.press('Enter');
    await page2.waitForFunction((n) => document.querySelectorAll('.tabela-transacoes tbody tr').length === n, totalOriginal);
    assert(
      'restaurar num aparelho novo reproduz o mesmo número de transações do backup (baixar em um perfil, restaurar em outro)',
      (await contarLinhas(page2)) === totalOriginal,
    );

    // ====================== CASO "JUNTAR SEM DUPLICAR": reimporta o MESMO arquivo ======================
    await page2.setInputFiles('[data-testid="input-backup-restaurar"]', caminhoBackup);
    await page2.waitForSelector('[data-testid="painel-backup-previa"]');
    const modoJuntarJaMarcado = await page2.locator('[data-testid="backup-modo-juntar"]').isChecked();
    assert('modo "juntar" é a escolha padrão da prévia', modoJuntarJaMarcado);
    const textoPreviaJuntar = await page2.locator('[data-testid="painel-backup-previa"]').innerText();
    assert(
      'prévia do modo "juntar" anuncia 0 transações novas (tudo já existe)',
      textoPreviaJuntar.includes(`0 transaç`),
      textoPreviaJuntar,
    );
    // Quem escolhe o arquivo fica com o foco no próprio campo; `setInputFiles` não faz isso.
    await page2.locator('[data-testid=\"input-backup-restaurar\"]').focus();
    const chegouConfirmar2 = await tabAte(page2, 'botao-backup-confirmar', 20);
    assert('Tab chega de novo no botão "Confirmar restauração"', chegouConfirmar2);
    await page2.keyboard.press('Enter');
    await delay(200);
    assert(
      'juntar com o mesmo arquivo não duplica nenhuma transação',
      (await contarLinhas(page2)) === totalOriginal,
    );

    // ====================== CASO "VERSÃO FUTURA" (recusado) ======================
    await page2.setInputFiles('[data-testid="input-backup-restaurar"]', arquivoVersaoFutura);
    await page2.waitForSelector('[data-testid="backup-erro"]');
    const erroVersao = await page2.locator('[data-testid="backup-erro"]').innerText();
    assert('versão futura mostra mensagem de erro clara', erroVersao.toLowerCase().includes('versão mais nova'), erroVersao);
    assert('versão futura NÃO abre a prévia de confirmação', (await page2.locator('[data-testid="painel-backup-previa"]').count()) === 0);
    assert('versão futura NÃO muda as transações atuais', (await contarLinhas(page2)) === totalOriginal);

    // ====================== CASO "JSON QUEBRADO" (recusado) ======================
    await page2.setInputFiles('[data-testid="input-backup-restaurar"]', arquivoJsonQuebrado);
    await page2.waitForFunction(
      () => (document.querySelector('[data-testid="backup-erro"]')?.textContent ?? '').toLowerCase().includes('json'),
    );
    const erroJson = await page2.locator('[data-testid="backup-erro"]').innerText();
    assert('JSON quebrado mostra mensagem de erro clara', erroJson.toLowerCase().includes('json'), erroJson);
    assert('JSON quebrado NÃO abre a prévia de confirmação', (await page2.locator('[data-testid="painel-backup-previa"]').count()) === 0);
    assert('JSON quebrado NÃO muda as transações atuais', (await contarLinhas(page2)) === totalOriginal);

    await page2.close();
    await perfil2.close();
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
