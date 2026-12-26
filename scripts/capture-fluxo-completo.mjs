// Gera 4 capturas numeradas do
// fluxo completo (importar -> categorizar -> corrigir -> exportar) e
// junta num GIF curto com ffmpeg, pra README.md/README.en.md. Também gera
// uma 5ª captura (resumo mensal pra impressão, mesmo estado corrigido) que
// NÃO entra no GIF (ficaria longo demais) mas alimenta a sequência rápida
// de 3 quadros (importar/corrigir/resumo) do topo do README.
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { matarServidorProprio, portaCompartilhada, subindoServidorProprio, trocarCategoria } from './e2e-shared-server.mjs';
import { abrirNavegador } from './navegador.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
// SCREENSHOTS_IDIOMA=en faz o mesmo fluxo com a tela em inglês (ver capture-screenshots-en.mjs).
const emIngles = process.env.SCREENSHOTS_IDIOMA === 'en';
const locale = emIngles ? 'en-US' : 'pt-BR';
const outDir = process.env.SCREENSHOTS_OUT_DIR
  ? path.resolve(process.env.SCREENSHOTS_OUT_DIR)
  : path.join(root, 'docs', 'screenshots', ...(emIngles ? ['en'] : []));
mkdirSync(outDir, { recursive: true });

function resolveFfmpegPath() {
  return process.env.FFMPEG_PATH || 'ffmpeg';
}

// Porta própria (diferente de capture-screenshots.mjs) pra poder rodar os
// dois scripts em sequência sem esperar a porta liberar.
const port = portaCompartilhada() ?? 4323;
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
  await trocarCategoria(pagina, pagina.locator('.tabela-transacoes tbody tr').first(), categoria);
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
  const browser = await abrirNavegador();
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

  // Cada quadro entra inteiro (diff_mode=none e sem -offsetting/-transdiff) e com uma paleta tirada das próprias
  // telas, sem pontilhado: aproveitar pedaços do quadro anterior com a paleta genérica deixava manchas amarelas e
  // letras apagadas. scripts/eval_readme_fluxo_sequencia.py compara cada quadro do GIF com a captura dele.
  const gifPath = path.join(outDir, 'fluxo-completo.gif');
  const segundosPorQuadro = 1.4;
  const entradas = FRAMES.flatMap(({ arquivo }) => ['-framerate', String(1 / segundosPorQuadro), '-i', path.join(outDir, arquivo)]);
  const juntos = `${FRAMES.map((_, indice) => `[${indice}:v]`).join('')}concat=n=${FRAMES.length}:v=1,settb=1/100,setpts=N*${segundosPorQuadro * 100}`;
  const resultado = spawnSync(
    resolveFfmpegPath(),
    [
      '-y', '-loglevel', 'error', ...entradas,
      '-filter_complex',
      `${juntos},split[a][b];[a]palettegen=max_colors=255:stats_mode=full:reserve_transparent=0[p];[b][p]paletteuse=dither=none:diff_mode=none`,
      '-fps_mode', 'passthrough', '-gifflags', '-offsetting-transdiff', '-final_delay', String(segundosPorQuadro * 100),
      '-loop', '0',
      gifPath,
    ],
    { stdio: 'inherit' },
  );
  if (resultado.status !== 0) {
    throw new Error(`ffmpeg falhou ao montar ${gifPath} (status ${resultado.status}). Defina FFMPEG_PATH se ele não estiver no PATH.`);
  }
  console.log('GIF do fluxo completo salvo em', gifPath);
}

try {
  await main();
} finally {
  matarServidorProprio(servidor, port, spawn);
}
