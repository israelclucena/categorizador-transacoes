// Gera 4 capturas numeradas do
// fluxo completo (importar -> categorizar -> corrigir -> exportar) e
// junta num GIF curto com ffmpeg, pra README.md/README.en.md. Também gera
// uma 5ª captura (resumo mensal pra impressão, mesmo estado corrigido) que
// NÃO entra no GIF (ficaria longo demais) mas alimenta a sequência rápida
// de 3 quadros (importar/corrigir/resumo) do topo do README. Mesma
// convenção de zero-serving e reuso do Playwright do ng-m3 de
// capture-screenshots.mjs -- ver ali o porquê de nunca instalar
// Playwright/Chromium neste projeto.
import { createRequire } from 'node:module';
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, readdirSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolvePlaywrightModule } from './ng-m3-root.mjs';

const require = createRequire(import.meta.url);
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
// SCREENSHOTS_IDIOMA=en faz o mesmo fluxo com a tela em inglês (ver capture-screenshots-en.mjs).
const emIngles = process.env.SCREENSHOTS_IDIOMA === 'en';
const locale = emIngles ? 'en-US' : 'pt-BR';
const outDir = process.env.SCREENSHOTS_OUT_DIR
  ? path.resolve(process.env.SCREENSHOTS_OUT_DIR)
  : path.join(root, 'docs', 'screenshots', ...(emIngles ? ['en'] : []));
mkdirSync(outDir, { recursive: true });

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

function resolveFfmpegPath() {
  return process.env.FFMPEG_PATH || 'ffmpeg';
}

// Porta própria (diferente de capture-screenshots.mjs) pra poder rodar os
// dois scripts em sequência sem esperar a porta liberar.
const port = 4323;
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

const servidor = spawn(
  'npx',
  ['ng', 'serve', '--port', String(port), '--no-live-reload', '--no-hmr'],
  { cwd: root, detached: true, stdio: 'ignore' },
);

// locator.scrollIntoViewIfNeeded() só rola o mínimo necessário -- quando
// a seção é mais alta que o viewport, isso pode alinhar o elemento pelo
// fim em vez do topo. Força o alinhamento pelo topo pra sempre mostrar o
// cabeçalho da tabela no quadro.
async function rolarAteOTopo(pagina, selector) {
  await pagina.evaluate((sel) => {
    document.querySelector(sel)?.scrollIntoView({ block: 'start', behavior: 'instant' });
  }, selector);
}

async function corrigirPrimeiraCategoria(pagina, categoria) {
  await pagina.waitForSelector('.painel-tabela md-outlined-select');
  await pagina.evaluate((valor) => {
    const select = document.querySelector('.painel-tabela md-outlined-select');
    select.value = valor;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  }, categoria);
}

const FRAMES = [
  { arquivo: 'fluxo-completo-1-importar.png' },
  { arquivo: 'fluxo-completo-2-categorizar.png' },
  { arquivo: 'fluxo-completo-3-corrigir.png' },
  { arquivo: 'fluxo-completo-4-exportar.png' },
];

// Fora do GIF (ver comentário do topo do arquivo).
const FRAME_RESUMO = 'fluxo-completo-5-resumo.png';

async function main() {
  await waitForServer(url);

  const { chromium } = require(playwrightModule);
  const executablePath = resolveChromePath();
  const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });
  try {
    const amostraCsv = path.join(root, 'public', process.env.SCREENSHOTS_IDIOMA === 'en' ? 'sample-data.csv' : 'dados-exemplo.csv');

    // Um único viewport pro fluxo inteiro -- quadros do mesmo tamanho
    // simplificam o GIF final (sem precisar reescalar entre quadros).
    const pagina = await browser.newPage({ locale, viewport: { width: 1280, height: 800 } });
    // Data fixa no mês do CSV de exemplo: o orçamento é do mês atual, e o print não muda com o dia.
    await pagina.clock.setFixedTime(new Date('2026-01-28T12:00:00'));
    await pagina.addInitScript(() => {
      localStorage.setItem('categorizador-transacoes:ajuda-vista', '1');
    });
    await pagina.goto(url);

    // 1. Importar: CSV escolhido, painel de conferência de colunas aberto
    // (ainda não confirmado).
    await pagina.setInputFiles('[data-testid="input-csv"]', amostraCsv);
    await pagina.waitForSelector('[data-testid="painel-conferencia"]');
    await pagina.screenshot({ path: path.join(outDir, FRAMES[0].arquivo) });

    // 2. Categorizar: após confirmar, tabela com categoria sugerida
    // automaticamente por palavra-chave em cada transação. A tabela fica
    // abaixo da dobra (resumo + gráfico vêm antes) -- rola até ela antes
    // do quadro, senão a captura mostra só o resumo.
    await pagina.click('[data-testid="botao-confirmar-importacao"]');
    await pagina.waitForSelector('.painel-tabela table');
    // O <md-outlined-select> (Material Web) já tem `.value` certo
    // (categoria sugerida) assim que a tabela aparece, mas a caixa
    // visível só pinta o texto da opção selecionada depois de abrir/
    // fechar UM select -- sem esse toque, a captura sai com todas as
    // caixas em branco mesmo já categorizadas por baixo. Abre e fecha a
    // primeira (Esc, sem mudar nada) só pra disparar esse render inicial
    // do grupo inteiro de selects da tabela, e tira o foco por JS (sem
    // clicar em outro lugar da tela, que reabre um resquício do popup).
    const primeiroSelect = pagina.locator('.painel-tabela md-outlined-select').first();
    await primeiroSelect.click();
    await pagina.keyboard.press('Escape');
    await pagina.waitForFunction(() => {
      const sel = document.querySelector('.painel-tabela md-outlined-select');
      return Boolean(sel?.value) && (sel.shadowRoot?.textContent ?? '').includes(sel.displayText);
    });
    // Espera a animação de fechamento do menu (~padrão MD3) terminar de
    // verdade antes do quadro -- sem isso sobra um resquício do popup
    // visível mesmo com o atributo "open" já removido.
    await pagina.waitForTimeout(400);
    await pagina.locator('h1').click();
    await rolarAteOTopo(pagina, '.painel-tabela');
    await pagina.screenshot({ path: path.join(outDir, FRAMES[1].arquivo) });

    // 3. Corrigir: troca manual da categoria da primeira transação, selo
    // "corrigida" visível.
    await corrigirPrimeiraCategoria(pagina, 'Lazer');
    await pagina.waitForSelector('.selo-corrigida');
    await rolarAteOTopo(pagina, '.painel-tabela');
    await pagina.screenshot({ path: path.join(outDir, FRAMES[2].arquivo) });

    // 4. Exportar: clique no botão de exportar CSV (dispara o download do
    // extrato categorizado -- nada muda na tela, então o quadro confirma
    // o botão em foco/pressionado no mesmo estado corrigido).
    const botaoExportar = pagina.locator('[data-testid="botao-exportar-csv"]');
    await botaoExportar.scrollIntoViewIfNeeded();
    await botaoExportar.focus();
    const [download] = await Promise.all([
      pagina.waitForEvent('download'),
      botaoExportar.click(),
    ]);
    await download.path();
    await pagina.screenshot({ path: path.join(outDir, FRAMES[3].arquivo) });

    // 5. Resumo: abre a folha de resumo mensal pra impressão (mesmo estado
    // corrigido) -- não entra no GIF, só na sequência rápida do README.
    await pagina.click('[data-testid="botao-abrir-resumo-impressao"]');
    await pagina.waitForSelector('[data-testid="folha-resumo"]');
    await rolarAteOTopo(pagina, '[data-testid="folha-resumo"]');
    await pagina.screenshot({ path: path.join(outDir, FRAME_RESUMO) });

    await pagina.close();

    console.log('Capturas do fluxo completo salvas em', outDir);
  } finally {
    await browser.close();
  }

  const gifPath = path.join(outDir, 'fluxo-completo.gif');
  // ffmpeg não aceita glob nativo no -i; monta a lista explícita na ordem
  // certa via um arquivo de concat em vez de um padrão %d-*.png.
  const listaFrames = FRAMES.map((f) => path.join(outDir, f.arquivo));
  const concatFile = path.join(outDir, '.fluxo-completo-concat.txt');
  const { writeFileSync, unlinkSync } = await import('node:fs');
  const duracaoPorQuadroSeg = 1.4;
  const conteudoConcat = listaFrames
    .map((f) => `file '${f}'\nduration ${duracaoPorQuadroSeg}`)
    .join('\n')
    .concat(`\nfile '${listaFrames[listaFrames.length - 1]}'\n`);
  writeFileSync(concatFile, conteudoConcat);

  const ffmpeg = resolveFfmpegPath();
  const resultado = spawnSync(
    ffmpeg,
    [
      '-y',
      '-f', 'concat',
      '-safe', '0',
      '-i', concatFile,
      '-vf', 'scale=960:-1:flags=lanczos',
      '-loop', '0',
      gifPath,
    ],
    { stdio: 'inherit' },
  );
  unlinkSync(concatFile);
  if (resultado.status !== 0) {
    throw new Error(
      `ffmpeg falhou ao montar ${gifPath} (status ${resultado.status}) -- ` +
        'defina FFMPEG_PATH se o binário não estiver em PATH como "ffmpeg".',
    );
  }
  console.log('GIF do fluxo completo salvo em', gifPath);
}

try {
  await main();
} finally {
  if (servidor.pid) {
    try {
      process.kill(-servidor.pid, 'SIGKILL');
    } catch {
      servidor.kill('SIGKILL');
    }
  }
  // Rede de segurança: garante zero-serving mesmo se o grupo de processos
  // do ng serve escapar (esbuild/vite podem destacar-se do pgid do npx).
  spawn('bash', ['-c', `fuser -k ${port}/tcp 2>/dev/null || true`], { stdio: 'ignore' });
}
