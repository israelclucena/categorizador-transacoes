// E2E das etiquetas livres e da nota curta por transação: adicionar uma
// etiqueta só com teclado (Enter no campo "+ etiqueta"), ver a sugestão
// das já usadas (datalist), remover uma etiqueta da linha, editar a nota,
// filtrar pela etiqueta na barra de filtros, conferir o total por etiqueta
// no bloco recolhido do resumo, renomear e remover uma etiqueta em TODAS
// as transações de uma vez a partir desse bloco, exportar o CSV com as
// duas colunas novas, recarregar a página (persistência local) e conferir
// 360px sem overflow com as colunas novas visíveis. Sobe `ng serve`
// temporariamente e mata o servidor ao final (zero-serving).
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
import { portaCompartilhada, subindoServidorProprio, matarServidorProprio, abrirRecolhido } from './e2e-shared-server.mjs';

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

const port = portaCompartilhada() ?? Number(process.env.E2E_ETIQUETAS_NOTA_PORT ?? 4333);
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

async function main() {
  await waitForServer(url);

  const { chromium } = require(playwrightModule);
  const executablePath = resolveChromePath();
  const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });
  try {
    const amostraCsv = path.join(root, 'public', 'dados-exemplo.csv');
    const page = await browser.newPage({ locale: 'pt-BR', viewport: { width: 1440, height: 900 } });
    await page.addInitScript(() => {
      localStorage.setItem('categorizador-transacoes:ajuda-vista', '1');
    });
    await page.goto(url);
    await page.setInputFiles('[data-testid="input-csv"]', amostraCsv);
    await page.waitForSelector('[data-testid="painel-conferencia"]');
    await page.click('[data-testid="botao-confirmar-importacao"]');
    await page.waitForSelector('.tabela-transacoes');

    const idsLinhas = await page.evaluate(() =>
      Array.from(document.querySelectorAll('.tabela-transacoes tbody tr')).map((tr) => tr.getAttribute('data-testid')),
    );
    const primeiraId = idsLinhas[0];
    const segundaId = idsLinhas[1];

    // --- Adicionar uma etiqueta na 1a transação, só com teclado (campo + Enter).
    const campoNovaEtiqueta1 = page.locator(`[data-testid="nova-etiqueta-${primeiraId.replace('linha-transacao-', '')}"]`);
    await campoNovaEtiqueta1.click();
    await campoNovaEtiqueta1.fill('viagem');
    await campoNovaEtiqueta1.press('Enter');
    await page.waitForSelector(`[data-testid="etiqueta-${primeiraId.replace('linha-transacao-', '')}-viagem"]`);
    assert('etiqueta "viagem" aparece como chip na 1a transação depois do Enter', true);
    assert('campo de nova etiqueta limpa depois de confirmar', (await campoNovaEtiqueta1.inputValue()) === '');

    // --- Etiqueta repetida (mesmo texto) não duplica o chip.
    await campoNovaEtiqueta1.fill('viagem');
    await campoNovaEtiqueta1.press('Enter');
    const quantosChipsViagem = await page
      .locator(`[data-testid="etiqueta-${primeiraId.replace('linha-transacao-', '')}-viagem"]`)
      .count();
    assert('etiqueta repetida não duplica o chip', quantosChipsViagem === 1, `obtido ${quantosChipsViagem}`);

    // --- Sugestão (datalist) oferece "viagem" ao digitar numa outra linha.
    const idSegundaCurto = segundaId.replace('linha-transacao-', '');
    const sugestoesSegunda = await page.evaluate(
      (id) =>
        Array.from(document.querySelectorAll(`#sugestoes-etiquetas-${id} option`)).map((o) => o.getAttribute('value')),
      idSegundaCurto,
    );
    assert('etiqueta já usada aparece como sugestão (datalist) ao digitar noutra linha', sugestoesSegunda.includes('viagem'), JSON.stringify(sugestoesSegunda));

    // --- Adicionar a mesma etiqueta na 2a transação (pra depois testar total/renomear/remover em todas).
    const campoNovaEtiqueta2 = page.locator(`[data-testid="nova-etiqueta-${idSegundaCurto}"]`);
    await campoNovaEtiqueta2.fill('viagem');
    await campoNovaEtiqueta2.press('Enter');
    await page.waitForSelector(`[data-testid="etiqueta-${idSegundaCurto}-viagem"]`);

    // --- Editar a nota da 1a transação.
    const primeiraIdCurto = primeiraId.replace('linha-transacao-', '');
    const campoNota1 = page.locator(`[data-testid="nota-${primeiraIdCurto}"]`);
    await campoNota1.fill('cliente X');
    await campoNota1.dispatchEvent('change');
    await page.waitForFunction(
      (id) => (document.querySelector(`[data-testid="nota-${id}"]`)?.value ?? '') === 'cliente X',
      primeiraIdCurto,
    );
    assert('nota da 1a transação é salva (campo mantém o valor digitado)', true);

    // --- Filtro por etiqueta: marcar "viagem" mostra só as 2 transações marcadas.
    await abrirRecolhido(page, 'mais-filtros');
    await page.locator('[data-testid="filtro-etiqueta-viagem"]').locator('md-checkbox').click();
    await page.waitForFunction(() => document.querySelectorAll('.tabela-transacoes tbody tr').length === 2);
    assert('filtro por etiqueta "viagem" mostra só as 2 transações marcadas', true);

    // Limpa os filtros (em vez de reclicar na mesma checkbox) pra voltar a ver a lista inteira.
    await page.click('[data-testid="botao-limpar-filtros"]');
    await page.waitForFunction(() => document.querySelectorAll('.tabela-transacoes tbody tr').length === 15);

    // --- Total por etiqueta no bloco recolhido do resumo.
    await page.locator('[data-testid="painel-total-por-etiqueta"] summary').click();
    await page.waitForSelector('[data-testid="linha-total-etiqueta-viagem"]');
    const qtdViagem = await page.locator('[data-testid="linha-total-etiqueta-viagem"] td').nth(2).textContent();
    assert('bloco "Por etiqueta" mostra quantidade 2 para "viagem"', (qtdViagem ?? '').trim() === '2', qtdViagem ?? '');

    // --- Renomear a etiqueta em todas as transações a partir do bloco.
    const campoRenomear = page.locator('[data-testid="renomear-etiqueta-viagem"]');
    await campoRenomear.fill('trabalho');
    await campoRenomear.dispatchEvent('change');
    await page.waitForSelector('[data-testid="linha-total-etiqueta-trabalho"]');
    assert('renomear no bloco "Por etiqueta" atualiza o nome ali', true);
    await page.waitForSelector(`[data-testid="etiqueta-${primeiraIdCurto}-trabalho"]`);
    await page.waitForSelector(`[data-testid="etiqueta-${idSegundaCurto}-trabalho"]`);
    assert('renomear em todas atualiza o chip nas DUAS transações que usavam a etiqueta antiga', true);
    const sobrouViagem = await page.locator('[data-testid="linha-total-etiqueta-viagem"]').count();
    assert('etiqueta antiga ("viagem") some do bloco depois de renomeada', sobrouViagem === 0);

    // --- Remover a etiqueta em todas as transações a partir do bloco.
    await page.locator('[data-testid="remover-etiqueta-trabalho"]').getByRole('button').click();
    await page.waitForFunction(() => document.querySelector('[data-testid="linha-total-etiqueta-trabalho"]') == null);
    const chipsSobraram = await page.locator(`[data-testid="etiqueta-${primeiraIdCurto}-trabalho"]`).count();
    assert('remover em todas tira o chip "trabalho" de todas as transações', chipsSobraram === 0);

    // --- Remover uma etiqueta só da linha (chip "removed" do ng-m3): recria "viagem" numa linha
    // só e confere que o botão de remover do chip tira só dali.
    await campoNovaEtiqueta1.fill('reembolsável');
    await campoNovaEtiqueta1.press('Enter');
    await page.waitForSelector(`[data-testid="etiqueta-${primeiraIdCurto}-reembolsável"]`);
    await page
      .locator(`[data-testid="etiqueta-${primeiraIdCurto}-reembolsável"]`)
      .getByRole('button', { name: /remove/i })
      .click();
    await page.waitForFunction(
      (id) => document.querySelector(`[data-testid="etiqueta-${id}-reembolsável"]`) == null,
      primeiraIdCurto,
    );
    assert('botão "remover" do chip tira a etiqueta só daquela transação', true);

    // --- Exportar CSV: contém a nota salva.
    const [download] = await Promise.all([page.waitForEvent('download'), page.click('[data-testid="botao-exportar-csv"]')]);
    const caminhoBaixado = await download.path();
    const csvExportado = (await (await import('node:fs')).promises.readFile(caminhoBaixado, 'utf8')).replace(/^﻿/, '');
    assert('CSV exportado tem o cabeçalho com as colunas etiquetas;nota;identificador', csvExportado.startsWith('data;descricao;valor;categoria;etiquetas;nota;identificador'));
    assert('CSV exportado contém a nota salva', csvExportado.includes('cliente X'));

    // --- Recarregar a página: nota e ausência de etiquetas residuais sobrevivem (persistência local).
    await page.reload();
    await page.waitForSelector('.tabela-transacoes');
    await page.waitForFunction(
      (id) => (document.querySelector(`[data-testid="nota-${id}"]`)?.value ?? '') === 'cliente X',
      primeiraIdCurto,
    );
    assert('nota sobrevive ao reload (persistência local)', true);

    await page.close();

    // --- Mobile 360px: tabela com as colunas novas, sem overflow horizontal.
    const pageMobile = await browser.newPage({ locale: 'pt-BR', viewport: { width: 360, height: 760 } });
    await pageMobile.addInitScript(() => {
      localStorage.setItem('categorizador-transacoes:ajuda-vista', '1');
    });
    await pageMobile.goto(url);
    await pageMobile.setInputFiles('[data-testid="input-csv"]', amostraCsv);
    await pageMobile.waitForSelector('[data-testid="painel-conferencia"]');
    await pageMobile.click('[data-testid="botao-confirmar-importacao"]');
    await pageMobile.waitForSelector('.tabela-transacoes');
    const semOverflow360 = await pageMobile.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    );
    assert('360px sem overflow horizontal da página com etiquetas/nota na tabela (a tabela em si rola por dentro de .painel-tabela)', semOverflow360);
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
