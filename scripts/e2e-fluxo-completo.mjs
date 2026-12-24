// E2E do fluxo completo: importar CSV -> categorizar
// automaticamente -> corrigir categoria manualmente -> exportar CSV
// categorizado. Sobe `ng serve` temporariamente, roda o fluxo real num
// Chromium real e mata o servidor ao final (zero-serving).
//
// Playwright/Chromium: mesma convenção de scripts/capture-screenshots.mjs --
// NUNCA roda `playwright install` neste projeto; reusa o Chromium já
// instalado no ng-m3 (PW_PLAYWRIGHT/PW_EXECUTABLE) a partir do cache
// compartilhado ~/.cache/ms-playwright.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolvePlaywrightModule } from './ng-m3-root.mjs';
import { portaCompartilhada, subindoServidorProprio, matarServidorProprio, lerReais } from './e2e-shared-server.mjs';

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

const port = portaCompartilhada() ?? Number(process.env.E2E_PORT ?? 4322);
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

function parseRgb(corTexto) {
  const m = corTexto.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : [255, 255, 255];
}

function luminanciaRelativa([r, g, b]) {
  const [R, G, B] = [r, g, b].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * R + 0.7152 * G + 0.0722 * B;
}

function razaoContraste(rgbA, rgbB) {
  const la = luminanciaRelativa(rgbA);
  const lb = luminanciaRelativa(rgbB);
  const [claro, escuro] = la > lb ? [la, lb] : [lb, la];
  return (claro + 0.05) / (escuro + 0.05);
}

// iu-select não é um <select> nativo; Playwright selectOption()/inputValue()
// não servem — o valor real vive no <md-outlined-select> (@material/web,
// vendorizado) projetado dentro, igual ao padrão já usado em
// capture-screenshots.mjs e e2e-acessibilidade-teclado.mjs.
async function valorSelect(page, testid) {
  return page.evaluate(
    (t) => document.querySelector(`[data-testid="${t}"] md-outlined-select`)?.value,
    testid,
  );
}

async function definirValorSelect(page, testid, valor) {
  await page.evaluate(
    ({ t, v }) => {
      const select = document.querySelector(`[data-testid="${t}"] md-outlined-select`);
      select.value = v;
      select.dispatchEvent(new Event('change', { bubbles: true }));
    },
    { t: testid, v: valor },
  );
}

// Clique de mouse REAL (coordenadas via page.mouse.click, não dispatchEvent progra-
// mático) -- é essa via que reproduz o bug achado em 15/12: o `md-outlined-select`
// (@material/web) dispara `change` 2x no navegador real pra uma única escolha
// (locator.click() não serve aqui: a opção abre num popover/top-layer sem
// `offsetParent`, então a checagem de actionability do Playwright trava em timeout
// mesmo com o elemento visível e clicável por um usuário real).
async function escolherCategoriaComMouse(page, testid, valorAlvo) {
  await page.locator(`[data-testid="${testid}"] md-outlined-select`).scrollIntoViewIfNeeded();
  const centroSelect = await page.evaluate((t) => {
    const r = document.querySelector(`[data-testid="${t}"] md-outlined-select`).getBoundingClientRect();
    return [r.x + r.width / 2, r.y + r.height / 2];
  }, testid);
  await page.mouse.click(...centroSelect);
  await page.waitForFunction(
    (t) => document.querySelector(`[data-testid="${t}"] md-outlined-select`)?.open === true,
    testid,
  );
  // O menu anima a entrada (@material/web); ler a posição da opção antes de
  // acomodar faz o clique cair fora do alvo depois que a animação termina.
  await delay(300);
  const centroOpcao = await page.evaluate(
    ({ t, v }) => {
      const sel = document.querySelector(`[data-testid="${t}"] md-outlined-select`);
      const opcao = Array.from(sel.querySelectorAll('md-select-option')).find((o) => o.value === v);
      const r = opcao.getBoundingClientRect();
      return [r.x + r.width / 2, r.y + r.height / 2];
    },
    { t: testid, v: valorAlvo },
  );
  await page.mouse.click(...centroOpcao);
}

async function coresEfetivas(page, selector) {
  return page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const estiloTexto = getComputedStyle(el);
    let bgEl = el;
    let fundo = getComputedStyle(bgEl).backgroundColor;
    while ((fundo === 'rgba(0, 0, 0, 0)' || fundo === 'transparent') && bgEl.parentElement) {
      bgEl = bgEl.parentElement;
      fundo = getComputedStyle(bgEl).backgroundColor;
    }
    return { cor: estiloTexto.color, fundo };
  }, selector);
}

async function assertContraste(page, nome, selector, minimo) {
  const cores = await coresEfetivas(page, selector);
  if (!cores) {
    assert(nome, false, `elemento não encontrado: ${selector}`);
    return;
  }
  const razao = razaoContraste(parseRgb(cores.cor), parseRgb(cores.fundo));
  assert(
    nome,
    razao >= minimo,
    `razão=${razao.toFixed(2)}:1 (mínimo ${minimo}:1) cor=${cores.cor} fundo=${cores.fundo}`,
  );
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
    const linhasAmostra = readFileSync(amostraCsv, 'utf8')
      .trim()
      .split(/\r?\n/)
      .slice(1); // sem cabeçalho

    // --- Desktop: fluxo completo importar -> categorizar -> corrigir -> exportar
    const page = await browser.newPage({ locale: 'pt-BR', viewport: { width: 1440, height: 900 }, acceptDownloads: true });
    // O painel "Como usar" abre sozinho na primeira visita e a
    // sobreposição dele intercepta os cliques deste fluxo -- marca como já
    // visto antes de navegar, igual a um usuário que já passou por ele. A
    // primeira visita em si é coberta por scripts/e2e-ajuda-atalhos.mjs.
    await page.addInitScript(() => {
      localStorage.setItem('categorizador-transacoes:ajuda-vista', '1');
    });
    await page.goto(url);

    assert('estado inicial mostra mensagem de "nenhuma transação"', await page.locator('.estado-vazio').isVisible());

    await page.setInputFiles('[data-testid="input-csv"]', amostraCsv);

    await page.waitForSelector('[data-testid="painel-conferencia"]');
    assert(
      'tela de conferência mostra o mapeamento das 3 colunas do CSV de exemplo',
      (await page.locator('[data-testid="tabela-mapeamento-colunas"] tbody tr').count()) === 3,
    );
    await page.click('[data-testid="botao-confirmar-importacao"]');
    // `table`/`tbody tr` sozinhos não servem mais: a 1a tabela do DOM agora é
    // a alternativa textual do gráfico (recolhida) e há também
    // as tabelas de categorias/regras -- o alvo é a tabela de transações.
    await page.waitForSelector('.painel-tabela table');

    const linhasTabela = page.locator('.painel-tabela tbody tr');
    assert(
      'tabela mostra uma linha por transação do CSV importado',
      (await linhasTabela.count()) === linhasAmostra.length,
      `esperado ${linhasAmostra.length}, obtido ${await linhasTabela.count()}`,
    );

    await page.waitForSelector('.painel-tabela [data-testid^="categoria-"] md-outlined-select');
    const primeiroTestid = await page.evaluate(
      () => document.querySelector('.painel-tabela [data-testid^="categoria-"]')?.getAttribute('data-testid'),
    );
    const categoriaInicial = await valorSelect(page, primeiroTestid);
    assert(
      'primeira transação recebe categoria automática correta (Uber -> Transporte)',
      categoriaInicial === 'Transporte',
      `obtido ${categoriaInicial}`,
    );

    await definirValorSelect(page, primeiroTestid, 'Lazer');
    await page.waitForFunction(
      (t) => document.querySelector(`[data-testid="${t}"] md-outlined-select`)?.value === 'Lazer',
      primeiroTestid,
    );
    await page.waitForSelector('.selo-corrigida');
    assert('selo "editada" aparece após corrigir a categoria', await page.locator('.selo-corrigida').first().isVisible());

    const linhasRegras = page.locator('[data-testid="painel-regras"] tbody tr');
    assert(
      'painel de regras aprende 1 regra após a correção',
      (await linhasRegras.count()) === 1,
      `obtido ${await linhasRegras.count()}`,
    );

    // --- Bug real achado em 15/12: escolher categoria com CLIQUE DE MOUSE real
    // disparava `change` 2x e empilhava a correção 2x no UndoService, fazendo
    // 1 Ctrl+Z desfazer um no-op invisível antes do 2o desfazer de verdade.
    // Prova na 2a transação (ainda não tocada pelo bloco acima): 1 troca de
    // mouse + 1 Ctrl+Z (só um) tem que voltar à categoria original.
    const segundoTestid = await page.evaluate(
      () => Array.from(document.querySelectorAll('.painel-tabela [data-testid^="categoria-"]'))[1]?.getAttribute('data-testid'),
    );
    const categoriaAntesMouse = await valorSelect(page, segundoTestid);
    await escolherCategoriaComMouse(page, segundoTestid, 'Lazer');
    await page.waitForFunction(
      (t) => document.querySelector(`[data-testid="${t}"] md-outlined-select`)?.value === 'Lazer',
      segundoTestid,
    );
    assert(
      'clique de mouse real troca a categoria da 2a transação',
      (await valorSelect(page, segundoTestid)) === 'Lazer',
    );
    await page.keyboard.press('Control+z');
    await page.waitForFunction(
      (args) => document.querySelector(`[data-testid="${args.t}"] md-outlined-select`)?.value === args.v,
      { t: segundoTestid, v: categoriaAntesMouse },
    );
    assert(
      '1 único Ctrl+Z desfaz a troca de categoria feita com mouse (sem duplicar no UndoService)',
      (await valorSelect(page, segundoTestid)) === categoriaAntesMouse,
      `esperado ${categoriaAntesMouse}, obtido ${await valorSelect(page, segundoTestid)}`,
    );

    const botaoExportar = page.locator('[data-testid="botao-exportar-csv"]');
    assert('botão de exportar aparece após importar', await botaoExportar.isVisible());
    const rotuloBotaoExportar = await botaoExportar.innerText();
    assert(
      'botão de exportar tem rótulo visível "Exportar CSV"',
      rotuloBotaoExportar.trim() === 'Exportar CSV',
      `rótulo="${rotuloBotaoExportar}"`,
    );

    const dataHoje = new Date();
    const nomeEsperado = `transacoes-categorizadas-${dataHoje.getFullYear()}-${String(dataHoje.getMonth() + 1).padStart(2, '0')}-${String(dataHoje.getDate()).padStart(2, '0')}.csv`;

    const [download] = await Promise.all([page.waitForEvent('download'), botaoExportar.click()]);
    const caminhoBaixado = await download.path();
    assert('clicar em exportar dispara um download real', !!caminhoBaixado);
    assert(
      'nome do arquivo exportado leva a data de hoje',
      download.suggestedFilename() === nomeEsperado,
      `esperado "${nomeEsperado}", obtido "${download.suggestedFilename()}"`,
    );

    const bufferBaixado = readFileSync(caminhoBaixado);
    assert(
      'CSV exportado começa com o BOM UTF-8 (Excel em pt-BR reconhece acentuação sem assistente)',
      bufferBaixado[0] === 0xef && bufferBaixado[1] === 0xbb && bufferBaixado[2] === 0xbf,
    );
    const csvExportado = bufferBaixado.toString('utf8').replace(/^﻿/, '');
    const linhasCsv = csvExportado.trim().split(/\r?\n/);
    assert(
      'CSV exportado começa com o cabeçalho correto (separador ;)',
      linhasCsv[0] === 'data;descricao;valor;categoria;etiquetas;nota;identificador',
    );
    assert(
      'CSV exportado tem cabeçalho + uma linha por transação',
      linhasCsv.length === linhasAmostra.length + 1,
      `esperado ${linhasAmostra.length + 1}, obtido ${linhasCsv.length}`,
    );

    const linhaUber = linhasCsv.find((l) => l.includes('Uber Trip Centro'));
    assert(
      'linha exportada da transação corrigida termina com a categoria corrigida (Lazer), etiquetas/nota em branco e o identificador',
      !!linhaUber && /;Lazer;;;id:[^;]+$/.test(linhaUber),
      `linha="${linhaUber}"`,
    );

    // --- Exportar respeita o recorte da busca/filtro, não a lista inteira.
    await page.locator('[data-testid="filtro-busca"]').fill('uber');
    await page.waitForFunction(() => document.querySelectorAll('.painel-tabela tbody tr').length === 1);
    const [downloadFiltrado] = await Promise.all([page.waitForEvent('download'), botaoExportar.click()]);
    const caminhoFiltrado = await downloadFiltrado.path();
    const csvFiltrado = readFileSync(caminhoFiltrado, 'utf8').replace(/^﻿/, '');
    const linhasCsvFiltrado = csvFiltrado.trim().split(/\r?\n/);
    assert(
      'CSV exportado com busca ativa só traz a transação visível (respeita o filtro, não a lista inteira)',
      linhasCsvFiltrado.length === 2 && linhasCsvFiltrado[1].includes('Uber Trip Centro'),
      `linhas=${JSON.stringify(linhasCsvFiltrado)}`,
    );
    await page.locator('[data-testid="filtro-busca"]').fill('');
    await page.waitForFunction(
      (esperado) => document.querySelectorAll('.painel-tabela tbody tr').length === esperado,
      linhasAmostra.length,
    );

    // --- Botão de exportar é acessível por teclado: focado, Enter dispara o download (sem clique de mouse).
    await page.locator('[data-testid="botao-exportar-csv"] md-outlined-button').focus();
    const exportarFocado = await page.evaluate(
      () => document.activeElement?.closest('[data-testid="botao-exportar-csv"]') != null,
    );
    assert('botão "Exportar CSV" recebe foco de teclado', exportarFocado);
    const [downloadTeclado] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Enter')]);
    assert('Enter no botão focado (teclado, sem clique de mouse) dispara o download do CSV', !!(await downloadTeclado.path()));

    // --- "Baixar resumo" (mês + categoria): baixa de verdade e confere contra a tela.
    const botaoResumoMensal = page.locator('[data-testid="botao-baixar-resumo-mensal"]');
    assert('botão "Baixar resumo" aparece após importar', await botaoResumoMensal.isVisible());

    const totalTelaTexto = await page.locator('[data-testid="resumo-numero-total"]').textContent();
    const totalTela = lerReais(totalTelaTexto ?? '');

    const [downloadResumo] = await Promise.all([page.waitForEvent('download'), botaoResumoMensal.click()]);
    const caminhoResumo = await downloadResumo.path();
    assert('clicar em "Baixar resumo" dispara um download real', !!caminhoResumo);

    const bufferResumo = readFileSync(caminhoResumo);
    assert(
      'resumo baixado começa com o BOM UTF-8',
      bufferResumo[0] === 0xef && bufferResumo[1] === 0xbb && bufferResumo[2] === 0xbf,
    );
    const csvResumo = bufferResumo.toString('utf8').replace(/^﻿/, '');
    const linhasResumo = csvResumo.trim().split(/\r?\n/);
    assert(
      'resumo baixado começa com o cabeçalho correto (mes;categoria;total;quantidade)',
      linhasResumo[0] === 'mes;categoria;total;quantidade',
    );

    const linhasDadosResumo = linhasResumo.slice(1).map((l) => l.split(';'));
    assert(
      'todas as linhas do resumo são do único mês do CSV de exemplo (2026-01)',
      linhasDadosResumo.length > 0 && linhasDadosResumo.every((l) => l[0] === '2026-01'),
      `linhas=${JSON.stringify(linhasDadosResumo)}`,
    );

    const somaResumo = linhasDadosResumo.reduce((soma, l) => soma + Number(l[2].replace(',', '.')), 0);
    assert(
      'a soma dos totais do resumo baixado confere com o número mostrado na tela',
      Math.abs(somaResumo - totalTela) < 0.01,
      `somaResumo=${somaResumo} totalTela=${totalTela}`,
    );

    const quantidadeTotalResumo = linhasDadosResumo.reduce((soma, l) => soma + Number(l[3]), 0);
    assert(
      'a soma das quantidades do resumo confere com o total de transações importadas',
      quantidadeTotalResumo === linhasAmostra.length,
      `quantidadeTotalResumo=${quantidadeTotalResumo} esperado=${linhasAmostra.length}`,
    );

    assert(
      'existe ao menos uma linha com valor negativo (gasto) no resumo',
      linhasDadosResumo.some((l) => Number(l[2].replace(',', '.')) < 0),
      `linhas=${JSON.stringify(linhasDadosResumo)}`,
    );

    // --- Botão "Baixar resumo" é acessível por teclado: focado, Enter dispara o download.
    await page.locator('[data-testid="botao-baixar-resumo-mensal"] md-outlined-button').focus();
    const resumoMensalFocado = await page.evaluate(
      () => document.activeElement?.closest('[data-testid="botao-baixar-resumo-mensal"]') != null,
    );
    assert('botão "Baixar resumo" recebe foco de teclado', resumoMensalFocado);
    const [downloadResumoTeclado] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Enter')]);
    assert(
      'Enter no botão focado (teclado, sem clique de mouse) dispara o download do resumo',
      !!(await downloadResumoTeclado.path()),
    );

    // --- Contraste AA nos textos principais (fundo real da tela, não hardcoded)
    await assertContraste(page, 'contraste AA: título principal (h1)', 'h1', 4.5);
    await assertContraste(page, 'contraste AA: aviso sob o título', '.aviso-privacidade', 4.5);
    await assertContraste(page, 'contraste AA: célula de dados da tabela', '.painel-tabela tbody td', 4.5);
    await assertContraste(page, 'contraste AA: botão "Importar CSV" (texto sobre cor primária)', '.botao-arquivo', 4.5);
    await assertContraste(
      page,
      'contraste AA: botão "Exportar CSV categorizado"',
      '[data-testid="botao-exportar-csv"] md-outlined-button',
      4.5,
    );

    await page.close();

    // --- Mobile 360px: sem overflow horizontal, antes e depois de importar
    const pageMobile = await browser.newPage({ locale: 'pt-BR', viewport: { width: 360, height: 760 } });
    await pageMobile.addInitScript(() => {
      localStorage.setItem('categorizador-transacoes:ajuda-vista', '1');
    });
    await pageMobile.goto(url);

    const semOverflowVazio = await pageMobile.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    );
    assert('360px sem overflow horizontal (estado vazio)', semOverflowVazio);

    await pageMobile.setInputFiles('[data-testid="input-csv"]', amostraCsv);
    await pageMobile.waitForSelector('[data-testid="painel-conferencia"]');

    const semOverflowConferencia = await pageMobile.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    );
    assert('360px sem overflow horizontal (tela de conferência de colunas)', semOverflowConferencia);

    await pageMobile.click('[data-testid="botao-confirmar-importacao"]');
    await pageMobile.waitForSelector('.painel-tabela table');

    const semOverflowCarregado = await pageMobile.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    );
    assert('360px sem overflow horizontal (com tabela de transações carregada)', semOverflowCarregado);

    await pageMobile.close();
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
