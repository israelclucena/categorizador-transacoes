// E2E da meta mensal por categoria (painel "Resumo por categoria"): definir
// uma meta só com teclado, conferir que a barra de progresso e o estado
// (texto + ícone, não só a cor) aparecem, trocar de mês e recarregar a
// página confirmando que a meta persiste no navegador. Confere também que
// 360px continua sem overflow com a seção de metas visível. Sobe `ng serve`
// temporariamente e mata o servidor ao final (zero-serving).
//
// Playwright/Chromium: mesma convenção dos demais scripts/e2e-*.mjs --
// NUNCA roda `playwright install` neste projeto; reusa o Chromium já
// instalado no ng-m3 (PW_PLAYWRIGHT/PW_EXECUTABLE) a partir do cache
// compartilhado ~/.cache/ms-playwright.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { mkdirSync, readdirSync } from 'node:fs';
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

const port = portaCompartilhada() ?? Number(process.env.E2E_META_CATEGORIA_PORT ?? 4331);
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

// Pressiona Tab repetidamente até o foco chegar no elemento que bate com `testid` (ou um descendente).
async function tabAte(page, testid, max = 200) {
  for (let i = 0; i < max; i++) {
    const chegou = await page.evaluate(
      (id) => document.activeElement?.closest(`[data-testid="${id}"]`) != null,
      testid,
    );
    if (chegou) return true;
    await page.keyboard.press('Tab');
  }
  return false;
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
    await page.waitForSelector('[data-testid="metas-categoria"]');

    // --- Estado inicial: Transporte sem meta.
    const estadoInicial = (await page.locator('[data-testid="meta-estado-Transporte"]').textContent()) ?? '';
    assert('categoria sem meta mostra "Sem meta definida"', estadoInicial.includes('Sem meta definida'), estadoInicial);
    assert(
      'sem meta, não há barra de progresso pra essa categoria',
      (await page.locator('[data-testid="meta-linha-Transporte"] .meta-trilha').count()) === 0,
    );

    // --- Definir a meta só com teclado (Tab até o campo, digitar, Tab pra confirmar via blur).
    const chegouNoInput = await tabAte(page, 'meta-input-Transporte');
    assert('Tab (sem mouse) chega no campo de meta de Transporte', chegouNoInput);
    await page.keyboard.type('10'); // Transporte = -18.40 no CSV de exemplo -> 184% da meta, "acima"
    await page.keyboard.press('Tab');
    await page.waitForSelector('[data-testid="meta-linha-Transporte"] .meta-trilha');

    const estadoAcima = page.locator('[data-testid="meta-estado-Transporte"]');
    assert('estado "acima" aparece com a classe correspondente', (await estadoAcima.getAttribute('class'))?.includes('acima') ?? false);
    const textoAcima = (await estadoAcima.textContent()) ?? '';
    assert('estado "acima" tem texto (não só cor)', textoAcima.includes('Acima da meta'), textoAcima);
    assert(
      'estado "acima" tem um ícone visível (não só a cor)',
      ((await page.locator('[data-testid="meta-estado-Transporte"] .meta-icone').textContent()) ?? '').trim().length > 0,
    );
    const altBarra = (await page.locator('[data-testid="meta-linha-Transporte"] .meta-trilha').getAttribute('aria-label')) ?? '';
    assert('a barra de progresso tem role="img" com texto alternativo', altBarra.includes('Transporte'), altBarra);

    // --- Reduzir a meta pra deixar "dentro" (dados-exemplo.csv tem 3 transações de Transporte,
    // total -130.90 -- meta de 200 dá 65.45%, abaixo do limiar de 80%).
    await page.fill('[data-testid="meta-input-Transporte"]', '200');
    await page.locator('[data-testid="meta-input-Transporte"]').dispatchEvent('change');
    await page.waitForFunction(
      () => document.querySelector('[data-testid="meta-estado-Transporte"]')?.classList.contains('dentro'),
    );
    assert('reduzir a meta recalcula o estado pra "dentro"', true);

    // --- Trocar de mês: CSV sintético com 2 meses, cada um com categorias diferentes.
    const csvDoisMeses = `data,descricao,valor
2026-01-05,Uber Trip Centro,-50.00
2026-01-10,Pagamento Folha Salario,4500.00
2026-02-03,Mercado Bom Preco,-200.00
2026-02-07,Pagamento Folha Salario,3000.00`;
    const csvDoisMesesPath = path.join(os.tmpdir(), `categorizador-e2e-meta-dois-meses-${process.pid}.csv`);
    (await import('node:fs')).writeFileSync(csvDoisMesesPath, csvDoisMeses, 'utf-8');

    const pageMeses = await browser.newPage({ locale: 'pt-BR', viewport: { width: 1440, height: 900 } });
    await pageMeses.addInitScript(() => {
      localStorage.setItem('categorizador-transacoes:ajuda-vista', '1');
    });
    await pageMeses.goto(url);
    await pageMeses.setInputFiles('[data-testid="input-csv"]', csvDoisMesesPath);
    await pageMeses.waitForSelector('[data-testid="painel-conferencia"]');
    await pageMeses.click('[data-testid="botao-confirmar-importacao"]');
    await pageMeses.waitForSelector('[data-testid="metas-categoria"]');

    await definirValorSelect(pageMeses, 'filtro-mes', '2026-01');
    await pageMeses.waitForSelector('[data-testid="meta-input-Transporte"]');
    await pageMeses.fill('[data-testid="meta-input-Transporte"]', '100');
    await pageMeses.locator('[data-testid="meta-input-Transporte"]').dispatchEvent('change');
    await pageMeses.waitForFunction(
      () => document.querySelector('[data-testid="meta-estado-Transporte"]')?.textContent?.includes('(50%)'),
    );
    const estadoJaneiro = (await pageMeses.locator('[data-testid="meta-estado-Transporte"]').textContent()) ?? '';
    assert('mês 2026-01: gasto de 50.00 contra meta de 100 dá 50% ("dentro")', estadoJaneiro.includes('(50%)'), estadoJaneiro);

    // A meta fala do mês inteiro: buscar outra coisa muda a tabela e o resumo, não a meta.
    await pageMeses.fill('[data-testid="filtro-busca"]', 'mercado');
    await pageMeses.waitForFunction(
      () => document.querySelector('[data-testid="barra-resumo-mes-categoria-Transporte"]') == null,
    );
    const estadoComBusca = (await pageMeses.locator('[data-testid="meta-estado-Transporte"]').textContent()) ?? '';
    assert('buscar "mercado" tira Transporte do resumo e não muda a meta dela', estadoComBusca === estadoJaneiro, estadoComBusca);
    await pageMeses.fill('[data-testid="filtro-busca"]', '');

    await definirValorSelect(pageMeses, 'filtro-mes', '2026-02');
    await pageMeses.waitForFunction(
      () => document.querySelector('[data-testid="meta-linha-Transporte"]') == null,
    );
    assert(
      'ao trocar pro mês 2026-02 (sem Transporte), a meta de Transporte some da lista',
      (await pageMeses.locator('[data-testid="meta-linha-Transporte"]').count()) === 0,
    );
    // A meta continua guardada (por categoria, não por mês) -- volta a aparecer ao retornar pro mês de janeiro.
    await definirValorSelect(pageMeses, 'filtro-mes', '2026-01');
    await pageMeses.waitForSelector('[data-testid="meta-linha-Transporte"] .meta-trilha');
    assert(
      'voltando pro mês 2026-01, a meta de Transporte (guardada por categoria) reaparece',
      (await pageMeses.locator('[data-testid="meta-input-Transporte"]').inputValue()) === '100,00',
    );

    await pageMeses.close();

    // --- Recarregar a página: a meta definida continua lá (persistência local).
    await page.reload();
    await page.waitForSelector('[data-testid="metas-categoria"]');
    await page.waitForFunction(
      () => document.querySelector('[data-testid="meta-input-Transporte"]')?.value === '200,00',
    );
    assert(
      'recarregar a página mantém a meta definida (persistência local)',
      (await page.locator('[data-testid="meta-input-Transporte"]').inputValue()) === '200,00',
    );
    assert(
      'o estado "dentro" também sobrevive ao reload',
      ((await page.locator('[data-testid="meta-estado-Transporte"]').getAttribute('class')) ?? '').includes('dentro'),
    );

    // --- Apagar o valor do campo remove a meta (volta a "sem meta").
    await page.fill('[data-testid="meta-input-Transporte"]', '');
    await page.locator('[data-testid="meta-input-Transporte"]').dispatchEvent('change');
    await page.waitForFunction(
      () => (document.querySelector('[data-testid="meta-estado-Transporte"]')?.textContent ?? '').includes('Sem meta'),
    );
    assert('apagar o campo de meta remove a meta (volta a "Sem meta definida")', true);

    await page.close();

    // --- Mobile 360px: seção de metas por categoria legível, sem overflow horizontal.
    const pageMobile = await browser.newPage({ locale: 'pt-BR', viewport: { width: 360, height: 760 } });
    await pageMobile.addInitScript(() => {
      localStorage.setItem('categorizador-transacoes:ajuda-vista', '1');
    });
    await pageMobile.goto(url);
    await pageMobile.setInputFiles('[data-testid="input-csv"]', amostraCsv);
    await pageMobile.waitForSelector('[data-testid="painel-conferencia"]');
    await pageMobile.click('[data-testid="botao-confirmar-importacao"]');
    await pageMobile.waitForSelector('[data-testid="metas-categoria"]');
    await pageMobile.fill('[data-testid="meta-input-Transporte"]', '10');
    await pageMobile.locator('[data-testid="meta-input-Transporte"]').dispatchEvent('change');
    await pageMobile.waitForSelector('[data-testid="meta-linha-Transporte"] .meta-trilha');

    const semOverflow360 = await pageMobile.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    );
    assert('360px sem overflow horizontal com a seção de metas por categoria visível', semOverflow360);
    assert(
      'em 360px a seção de metas por categoria continua visível (não cortada)',
      await pageMobile.locator('[data-testid="metas-categoria"]').isVisible(),
    );

    const outDir = process.env.SCREENSHOTS_OUT_DIR
      ? path.resolve(process.env.SCREENSHOTS_OUT_DIR)
      : path.join(root, 'docs', 'screenshots');
    mkdirSync(outDir, { recursive: true });
    await pageMobile.locator('[data-testid="metas-categoria"]').scrollIntoViewIfNeeded();
    await pageMobile.screenshot({ path: path.join(outDir, 'mobile-360-metas-categoria.png') });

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
