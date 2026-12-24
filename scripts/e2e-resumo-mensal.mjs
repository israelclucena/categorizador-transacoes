// E2E do resumo mensal para impressão: importar CSV ->
// abrir a página de resumo -> emular mídia de impressão -> gerar PDF real
// com page.pdf() -> confere que o PDF tem exatamente 1 página. Sobe
// `ng serve` temporariamente e mata o servidor ao final (zero-serving).
//
// Playwright/Chromium: mesma convenção de scripts/capture-screenshots.mjs --
// NUNCA roda `playwright install` neste projeto; reusa o Chromium já
// instalado no ng-m3 (PW_PLAYWRIGHT/PW_EXECUTABLE) a partir do cache
// compartilhado ~/.cache/ms-playwright.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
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

// Chromium não embute objetos /Type/Page em object streams comprimidos no
// PDF gerado via Page.printToPDF -- confirmado sondando um PDF de 1 página
// e um de 4 páginas antes de escrever este script (regex bate com o
// /Count da raiz /Pages). Dois sinais independentes, exige concordância.
function contarPaginasPdf(buffer) {
  const texto = buffer.toString('latin1');
  const porObjeto = texto.match(/\/Type\s*\/Page\b/g) ?? [];
  const porCount = texto.match(/\/Type\s*\/Pages\b[\s\S]{0,300}?\/Count\s+(\d+)/);
  return { porObjeto: porObjeto.length, porCount: porCount ? Number(porCount[1]) : null };
}

function valorSelect(page, testid) {
  return page.evaluate(
    (t) => document.querySelector(`[data-testid="${t}"] md-outlined-select`)?.value,
    testid,
  );
}

/** Confere, sob mídia de impressão, o que soma (ações da tela) e o que aparece (conteúdo da folha),
 * mais a cor de fundo/texto fixa (clara) mesmo com o tema escuro ativo -- os critérios do card
 * ("sem botões, sem navegação, fundo branco e texto escuro mesmo no tema escuro"), repetido nos 2
 * temas pelo chamador. */
async function checarApareceESome(page, rotuloTema) {
  await page.emulateMedia({ media: 'print' });

  const acoesEscondidas = await page.evaluate(() => {
    const el = document.querySelector('.resumo-impressao-acoes');
    return el ? getComputedStyle(el).display === 'none' : null;
  });
  assert(`[tema ${rotuloTema}] .resumo-impressao-acoes some sob mídia print`, acoesEscondidas === true);

  const botaoVoltarVisivel = await page.locator('[data-testid="botao-voltar-resumo-impressao"]').isVisible();
  assert(`[tema ${rotuloTema}] botão Voltar não aparece impresso`, botaoVoltarVisivel === false);

  const conteudoVisivel = await page.evaluate(() => {
    const ids = ['folha-resumo-total', 'folha-resumo-categorias', 'folha-resumo-barras', 'folha-resumo-maiores-gastos'];
    return ids.every((id) => {
      const el = document.querySelector(`[data-testid="${id}"]`);
      return !!el && getComputedStyle(el).display !== 'none';
    });
  });
  assert(`[tema ${rotuloTema}] total, categorias, barras e maiores gastos aparecem impressos`, conteudoVisivel === true);

  const cores = await page.evaluate(() => {
    const folha = document.querySelector('.folha-resumo');
    const estilo = getComputedStyle(folha);
    return { fundo: estilo.backgroundColor, texto: estilo.color };
  });
  // --md-sys-color-surface/on-surface forçados pro par claro (#ffffff / #18181b) no
  // :host sob @media print, mesmo com .tema-escuro aplicado -- texto escuro sobre
  // fundo branco também no papel/PDF gerado em tema escuro.
  assert(
    `[tema ${rotuloTema}] fundo impresso é claro (#ffffff) mesmo com tema escuro ativo`,
    cores.fundo === 'rgb(255, 255, 255)',
    `fundo=${cores.fundo}`,
  );
  assert(
    `[tema ${rotuloTema}] texto impresso é escuro (#18181b) mesmo com tema escuro ativo`,
    cores.texto === 'rgb(24, 24, 27)',
    `texto=${cores.texto}`,
  );

  await page.emulateMedia({ media: 'screen' });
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
    const page = await browser.newPage({ locale: 'pt-BR', viewport: { width: 1440, height: 900 } });
    // O painel "Como usar" abre sozinho na primeira visita e
    // intercepta os clicks deste fluxo, que não testa onboarding -- marca
    // como já visto antes de navegar, igual um usuário que já passou por ele.
    await page.addInitScript(() => {
      localStorage.setItem('categorizador-transacoes:ajuda-vista', '1');
      window.__printCalls = 0;
      window.print = () => {
        window.__printCalls += 1;
      };
    });
    await page.goto(url);

    await page.setInputFiles('[data-testid="input-csv"]', amostraCsv);
    await page.waitForSelector('[data-testid="painel-conferencia"]');
    await page.click('[data-testid="botao-confirmar-importacao"]');
    await page.waitForSelector('.painel-tabela table');

    assert(
      'botão "Resumo do mês para impressão" aparece depois de importar',
      await page.locator('[data-testid="botao-abrir-resumo-impressao"]').isVisible(),
    );

    await page.click('[data-testid="botao-abrir-resumo-impressao"]');
    await page.waitForSelector('[data-testid="folha-resumo"]');

    assert(
      'a página de resumo esconde a tela principal (painel-resumo não aparece)',
      (await page.locator('[data-testid="painel-resumo"]').count()) === 0,
    );

    const mesSelecionado = await valorSelect(page, 'select-mes-resumo-impressao');
    assert('o mês escolhido no seletor é um dos meses do CSV de exemplo (aaaa-mm)', /^\d{4}-\d{2}$/.test(mesSelecionado ?? ''));

    const totalTexto = await page.locator('[data-testid="folha-resumo-total"] .folha-resumo-total-numero').textContent();
    assert('o total do mês aparece com um número (não vazio)', /\d/.test(totalTexto ?? ''), `texto="${totalTexto}"`);

    const linhasCategoria = await page.locator('[data-testid="folha-resumo-categorias"] tbody tr').count();
    assert('a tabela de categorias do mês tem ao menos 1 linha', linhasCategoria >= 1, `linhas=${linhasCategoria}`);

    // --- Emula mídia de impressão e confere o que aparece/some, no tema claro (padrão) primeiro.
    await checarApareceESome(page, 'claro');

    // --- Troca pro tema escuro (botão só existe na tela principal) e repete a mesma checagem --
    // Nos 2 temas a folha impressa tem que ficar igual (clara) nos dois.
    await page.click('[data-testid="botao-voltar-resumo-impressao"]');
    await page.waitForSelector('[data-testid="painel-resumo"]');
    const temaEscuroClaro = await page.evaluate(() => document.querySelector('app-root')?.classList.contains('tema-escuro'));
    // Tema padrão (sem preferência salva) segue prefers-color-scheme do sistema -- pode já
    // começar escuro dependendo do ambiente. Clica até ficar escuro em vez de assumir a direção.
    if (!temaEscuroClaro) {
      await page.click('[data-testid="botao-tema"]');
      // A classe "tema-escuro" no host só reflete a mudança depois do próximo ciclo de
      // change detection do Angular -- checar logo após o click é uma corrida (achado
      // rodando este e2e: falhava ~metade das vezes sem esperar).
      await page.waitForFunction(() => document.querySelector('app-root')?.classList.contains('tema-escuro'));
    }
    const temaEscuroAtivo = await page.evaluate(() => document.querySelector('app-root')?.classList.contains('tema-escuro'));
    assert('o tema escuro fica ativo (classe "tema-escuro" no host) antes de checar a impressão', temaEscuroAtivo === true);
    await page.click('[data-testid="botao-abrir-resumo-impressao"]');
    await page.waitForSelector('[data-testid="folha-resumo"]');

    await checarApareceESome(page, 'escuro');

    // --- Acessibilidade por teclado: tabula a partir do topo da página até o botão
    // "Imprimir" (sem clicar com o mouse) e ativa via Enter -- window.print (stubado no
    // addInitScript) precisa disparar, confirmando que o botão é alcançável e ativável só
    // pelo teclado.
    await page.evaluate(() => {
      window.__printCalls = 0;
      (document.activeElement)?.blur?.();
    });
    let focoNoImprimir = false;
    for (let tentativa = 0; tentativa < 20 && !focoNoImprimir; tentativa += 1) {
      await page.keyboard.press('Tab');
      focoNoImprimir = await page.evaluate(() => {
        const alvo = document.querySelector('[data-testid="botao-imprimir-resumo"]');
        const ativo = document.activeElement;
        return !!alvo && !!ativo && (alvo === ativo || alvo.contains(ativo) || ativo.getRootNode()?.host === alvo);
      });
    }
    assert('o botão "Imprimir" é alcançável navegando só com Tab', focoNoImprimir);
    await page.keyboard.press('Enter');
    const chamouPrintViaTeclado = await page.evaluate(() => window.__printCalls > 0);
    assert('Enter no botão "Imprimir" focado dispara window.print (ativação só por teclado)', chamouPrintViaTeclado);

    // --- Geração real do PDF (o critério do card: e2e gera PDF por page.pdf() e confere 1 página)
    await page.emulateMedia({ media: 'print' });
    const pdfBuffer = await page.pdf({ format: 'A4' });

    const outDir = path.join(root, 'docs', 'screenshots');
    mkdirSync(outDir, { recursive: true });
    const pdfPath = path.join(outDir, 'resumo-mensal.pdf');
    writeFileSync(pdfPath, pdfBuffer);

    assert('o PDF gerado não está vazio', pdfBuffer.length > 1000, `bytes=${pdfBuffer.length}`);

    const { porObjeto, porCount } = contarPaginasPdf(pdfBuffer);
    assert(
      'o PDF do resumo mensal tem exatamente 1 página (contagem por objeto /Page e por /Count concordam)',
      porObjeto === 1 && porCount === 1,
      `porObjeto=${porObjeto} porCount=${porCount}`,
    );

    // Volta pra mídia "screen": em "print" o CSS esconde .resumo-impressao-acoes
    // (inclusive o botão Voltar), de propósito -- é o que mantém o PDF/papel
    // limpo. Clicar nele só faz sentido na tela normal do navegador.
    await page.emulateMedia({ media: 'screen' });

    // Botão "Voltar" devolve a tela principal (não é um beco sem saída)
    await page.click('[data-testid="botao-voltar-resumo-impressao"]');
    await page.waitForSelector('[data-testid="painel-resumo"]');
    assert('o botão "Voltar" devolve a tela principal', (await page.locator('[data-testid="painel-resumo"]').count()) === 1);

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
