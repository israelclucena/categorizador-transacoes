// E2E: importar 2 formatos de extrato DIFERENTES num Chromium real -- prova que a
// detecção automática de colunas funciona de ponta a ponta pela UI, não só
// no CsvParserService isolado. Usa fixtures sintéticas de fixtures/extratos/
// (nenhum dado real). Mesma convenção de zero-serving/Chromium compartilhado
// das demais suites e2e deste projeto (ver e2e-fluxo-completo.mjs).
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
const fixturesDir = path.join(root, 'fixtures', 'extratos');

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

const port = portaCompartilhada() ?? Number(process.env.E2E_PORT ?? 4323);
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

async function abrirPaginaLimpa(browser) {
  const page = await browser.newPage({ locale: 'pt-BR', viewport: { width: 1280, height: 800 } });
  // Mesmo truque de e2e-fluxo-completo.mjs: evita a sobreposição do painel
  // "Como usar" (1a visita) interceptar os cliques deste fluxo.
  await page.addInitScript(() => {
    localStorage.setItem('categorizador-transacoes:ajuda-vista', '1');
  });
  await page.goto(url);
  return page;
}

async function main() {
  await waitForServer(url);

  const { chromium } = require(playwrightModule);
  const executablePath = resolveChromePath();
  const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });
  try {
    // --- Formato 1: colunas débito/crédito separadas, separador vírgula (debito-credito-separados.csv)
    const pagina1 = await abrirPaginaLimpa(browser);
    const fixtureDebitoCredito = path.join(fixturesDir, 'debito-credito-separados.csv');

    await pagina1.setInputFiles('[data-testid="input-csv"]', fixtureDebitoCredito);
    await pagina1.waitForSelector('[data-testid="painel-conferencia"]');

    const camposMapeadosDebitoCredito = await pagina1
      .locator('[data-testid="tabela-mapeamento-colunas"] tbody tr')
      .allInnerTexts();
    assert(
      'formato débito/crédito: tela de conferência mapeia as 4 colunas (data, descrição, débito, crédito)',
      camposMapeadosDebitoCredito.length === 4,
      `obtido ${camposMapeadosDebitoCredito.length}: ${JSON.stringify(camposMapeadosDebitoCredito)}`,
    );
    assert(
      'formato débito/crédito: mapeamento reconhece a coluna "Débito"',
      camposMapeadosDebitoCredito.some((linha) => linha.includes('Débito')),
    );
    assert(
      'formato débito/crédito: mapeamento reconhece a coluna "Crédito"',
      camposMapeadosDebitoCredito.some((linha) => linha.includes('Crédito')),
    );

    await pagina1.click('[data-testid="botao-confirmar-importacao"]');
    await pagina1.waitForSelector('.painel-tabela table');
    const linhasTabela1 = pagina1.locator('.painel-tabela tbody tr');
    assert(
      'formato débito/crédito: importa as 2 transações do CSV (débito vira negativo, crédito vira positivo)',
      (await linhasTabela1.count()) === 2,
      `obtido ${await linhasTabela1.count()}`,
    );
    const textoTabela1 = await pagina1.locator('.painel-tabela').innerText();
    assert(
      'formato débito/crédito: descrições das 2 linhas aparecem na tabela importada',
      textoTabela1.includes('Aluguel Exemplo') && textoTabela1.includes('Salario Exemplo'),
      textoTabela1,
    );
    await pagina1.close();

    // --- Formato 2: separador ; com data/descrição/valor (separador-ponto-e-virgula.csv)
    const pagina2 = await abrirPaginaLimpa(browser);
    const fixtureSeparadorPontoVirgula = path.join(fixturesDir, 'separador-ponto-e-virgula.csv');

    await pagina2.setInputFiles('[data-testid="input-csv"]', fixtureSeparadorPontoVirgula);
    await pagina2.waitForSelector('[data-testid="painel-conferencia"]');

    const camposMapeadosPontoVirgula = await pagina2
      .locator('[data-testid="tabela-mapeamento-colunas"] tbody tr')
      .allInnerTexts();
    assert(
      'formato separador ;: tela de conferência mapeia as 3 colunas (data, descrição, valor)',
      camposMapeadosPontoVirgula.length === 3,
      `obtido ${camposMapeadosPontoVirgula.length}: ${JSON.stringify(camposMapeadosPontoVirgula)}`,
    );

    await pagina2.click('[data-testid="botao-confirmar-importacao"]');
    await pagina2.waitForSelector('.painel-tabela table');
    const linhasTabela2 = pagina2.locator('.painel-tabela tbody tr');
    assert(
      'formato separador ;: importa as 2 transações do CSV',
      (await linhasTabela2.count()) === 2,
      `obtido ${await linhasTabela2.count()}`,
    );
    const textoTabela2 = await pagina2.locator('.painel-tabela').innerText();
    assert(
      'formato separador ;: descrições das 2 linhas aparecem na tabela importada',
      textoTabela2.includes('Mercado Exemplo') && textoTabela2.includes('Pagamento Recebido'),
      textoTabela2,
    );
    await pagina2.close();

    // --- Arquivo ilegível: mensagem de erro clara, sem montar prévia nem importar nada
    const pagina3 = await abrirPaginaLimpa(browser);
    const fixtureIlegivel = path.join(fixturesDir, 'ilegivel.csv');

    await pagina3.setInputFiles('[data-testid="input-csv"]', fixtureIlegivel);
    const mensagemErro = await pagina3.locator('.mensagem-erro').innerText();
    assert(
      'arquivo ilegível: mensagem de erro cita a(s) coluna(s) que faltaram (data/descrição/valor)',
      mensagemErro.includes('data') && mensagemErro.includes('descrição') && mensagemErro.includes('valor'),
      mensagemErro,
    );
    assert(
      'arquivo ilegível: painel de conferência não aparece',
      (await pagina3.locator('[data-testid="painel-conferencia"]').count()) === 0,
    );
    await pagina3.close();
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
