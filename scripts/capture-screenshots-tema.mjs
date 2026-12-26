// Screenshots 360px do tema claro e escuro, com dados importados
// pra mostrar os componentes ng-m3 aninhados (botões/tabela/select) reagindo
// ao tema. Mesmo padrão de reuso de Chromium/zero-serving do
// capture-screenshots.mjs — ver aviso detalhado ali sobre NUNCA rodar
// `playwright install` neste cache compartilhado.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { mkdirSync, readdirSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { matarServidorProprio, portaCompartilhada, subindoServidorProprio } from './e2e-shared-server.mjs';
import { resolvePlaywrightModule } from './ng-m3-root.mjs';

const require = createRequire(import.meta.url);
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const outDir = process.env.SCREENSHOTS_OUT_DIR
      ? path.resolve(process.env.SCREENSHOTS_OUT_DIR)
      : path.join(root, 'docs', 'screenshots');
mkdirSync(outDir, { recursive: true });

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

const port = portaCompartilhada() ?? 4322;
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

// Dentro da bateria de evals o servidor é o compartilhado; sozinho, este script sobe e derruba o próprio.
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

    // Tema claro (sistema prefere claro) — importa dados pra mostrar a
    // tabela, os botões e o painel de regras já estilizados pelos tokens.
    const paginaClara = await browser.newPage({
      locale: 'pt-BR',
      viewport: { width: 360, height: 760 },
      colorScheme: 'light',
    });
    // O painel "Como usar" abre sozinho na primeira visita e a
    // sobreposição dele intercepta os cliques deste fluxo -- marca como já
    // visto antes de navegar, igual a um usuário que já passou por ele. A
    // primeira visita em si é coberta por scripts/e2e-ajuda-atalhos.mjs.
    // Data fixa no mês do CSV de exemplo: o orçamento é do mês atual, e o print não muda com o dia.
    await paginaClara.clock.setFixedTime(new Date('2026-01-28T12:00:00'));
    await paginaClara.addInitScript(() => {
      localStorage.setItem('categorizador-transacoes:ajuda-vista', '1');
    });
    await paginaClara.goto(url);
    await paginaClara.setInputFiles('[data-testid="input-csv"]', amostraCsv);
    await paginaClara.waitForSelector('[data-testid="painel-conferencia"]');
    await paginaClara.click('[data-testid="botao-confirmar-importacao"]');
    await paginaClara.waitForSelector('.painel-tabela table');
    // O link de pular para a tabela aparece com transição quando recebe foco; tira o foco e espera
    // a transição acabar para o print sair igual em toda captura.
    await paginaClara.evaluate(() => document.activeElement?.blur?.());
    await paginaClara.waitForTimeout(300);
    await paginaClara.screenshot({ path: path.join(outDir, 'mobile-360-tema-claro.png') });
    await paginaClara.close();

    // Tema escuro: clica no botão de alternância (sem preferência salva
    // ainda, o sistema prefere claro acima; aqui o usuário troca na mão).
    const paginaEscura = await browser.newPage({
      locale: 'pt-BR',
      viewport: { width: 360, height: 760 },
      colorScheme: 'light',
    });
    // Data fixa no mês do CSV de exemplo: o orçamento é do mês atual, e o print não muda com o dia.
    await paginaEscura.clock.setFixedTime(new Date('2026-01-28T12:00:00'));
    await paginaEscura.addInitScript(() => {
      localStorage.setItem('categorizador-transacoes:ajuda-vista', '1');
    });
    await paginaEscura.goto(url);
    await paginaEscura.click('[data-testid="botao-tema"]');
    await paginaEscura.setInputFiles('[data-testid="input-csv"]', amostraCsv);
    await paginaEscura.waitForSelector('[data-testid="painel-conferencia"]');
    await paginaEscura.click('[data-testid="botao-confirmar-importacao"]');
    await paginaEscura.waitForSelector('.painel-tabela table');
    // O link de pular para a tabela aparece com transição quando recebe foco; tira o foco e espera
    // a transição acabar para o print sair igual em toda captura.
    await paginaEscura.evaluate(() => document.activeElement?.blur?.());
    await paginaEscura.waitForTimeout(300);
    await paginaEscura.screenshot({ path: path.join(outDir, 'mobile-360-tema-escuro.png') });
    await paginaEscura.close();

    console.log('Screenshots de tema salvos em', outDir);
  } finally {
    await browser.close();
  }
}

try {
  await main();
} finally {
  matarServidorProprio(servidor, port, spawn);
}
