// E2E do resumo por categoria abaixo da tabela de transações: importar o CSV de exemplo ->
// conferir total/quantidade/percentual por categoria na tabela de resumo ->
// corrigir a categoria de 1 transação -> conferir que o resumo atualizou
// (quantidade e total migraram de categoria) -> desfazer -> conferir que o
// resumo voltou ao estado original. Também confere as barras horizontais
// (valor + % do recorte, role="img" com texto alternativo), a troca de mês
// e 360px sem overflow com as barras visíveis. Sobe `ng serve`
// temporariamente e mata o servidor ao final (zero-serving).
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
import { portaCompartilhada, subindoServidorProprio, matarServidorProprio, abrirRecolhido } from './e2e-shared-server.mjs';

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

const port = portaCompartilhada() ?? Number(process.env.E2E_RESUMO_CATEGORIA_PORT ?? 4327);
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

// iu-select não é um <select> nativo -- o valor real vive no
// <md-outlined-select> (@material/web) projetado dentro, mesmo padrão já
// usado em e2e-fluxo-completo.mjs.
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

async function linhaResumo(page, categoria) {
  const linha = page.locator(`[data-testid="resumo-mes-categoria-linha-${categoria}"]`);
  if ((await linha.count()) === 0) {
    return null;
  }
  const quantidadeTexto = await linha.locator('[data-label="Quantidade"]').textContent();
  const totalTexto = await linha.locator('[data-label="Total"]').textContent();
  return { quantidade: Number((quantidadeTexto ?? '').trim()), total: (totalTexto ?? '').trim() };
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
    // O painel "Como usar" abre sozinho na primeira visita e intercepta
    // cliques deste fluxo, que não testa onboarding -- marca como já visto
    // antes de navegar, igual a um usuário que já passou por ele.
    await page.addInitScript(() => {
      localStorage.setItem('categorizador-transacoes:ajuda-vista', '1');
    });
    await page.goto(url);

    await page.setInputFiles('[data-testid="input-csv"]', amostraCsv);
    await page.waitForSelector('[data-testid="painel-conferencia"]');
    await page.click('[data-testid="botao-confirmar-importacao"]');
    await page.waitForSelector('.painel-tabela table');

    await abrirRecolhido(page, 'tabela-recorte');
    await page.waitForSelector('[data-testid="tabela-resumo-mes-categoria"]');
    assert(
      'o resumo por categoria aparece abaixo da tabela de transações, depois de importar',
      await page.locator('[data-testid="tabela-resumo-mes-categoria"]').isVisible(),
    );

    const tabela = page.locator('[data-testid="tabela-resumo-mes-categoria"]');
    assert(
      'a tabela de resumo tem caption acessível (não vazia)',
      ((await tabela.locator('caption').textContent()) ?? '').trim().length > 0,
    );
    const cabecalhos = await tabela.locator('thead th').allTextContents();
    assert(
      'a tabela de resumo tem cabeçalhos Categoria/Total/Quantidade/% do recorte',
      cabecalhos.map((c) => c.trim()).join('|') === 'Categoria|Total|Quantidade|% do recorte',
      `cabecalhos=${JSON.stringify(cabecalhos)}`,
    );

    // --- Barras horizontais por categoria do recorte (valor + % do total),
    // com texto alternativo pra leitor de tela e tabela equivalente (a
    // própria tabela acima, sempre presente junto das barras).
    const barras = page.locator('[data-testid="barras-resumo-mes-categoria"]');
    assert('as barras do resumo por categoria aparecem junto com a tabela', await barras.isVisible());
    assert('o container das barras tem role="img"', (await barras.getAttribute('role')) === 'img');
    const altTextoInicial = (await barras.getAttribute('aria-label')) ?? '';
    assert(
      'o texto alternativo das barras cita a categoria e o valor com sinal (não depende só da cor)',
      /Transporte: -R\$\s\d/.test(altTextoInicial),
      `aria-label="${altTextoInicial}"`,
    );
    const primeiraBarraFill = page.locator('[data-testid^="barra-resumo-mes-categoria-"] .barra-fill').first();
    assert('ao menos uma barra tem largura > 0%', parseFloat((await primeiraBarraFill.evaluate((el) => el.style.width)) || '0') > 0);

    // --- Estado ANTES da correção: dados-exemplo.csv tem 3 transações de
    // Transporte (Uber, Posto, 99App) e 3 de Lazer (Netflix, Cinema, Spotify).
    const transporteAntes = await linhaResumo(page, 'Transporte');
    const lazerAntes = await linhaResumo(page, 'Lazer');
    assert('Transporte tem 3 transações antes da correção', transporteAntes?.quantidade === 3, JSON.stringify(transporteAntes));
    assert('Lazer tem 3 transações antes da correção', lazerAntes?.quantidade === 3, JSON.stringify(lazerAntes));

    // --- Corrige 1 transação: "Uber Trip Centro" (Transporte) -> Lazer
    await page.waitForSelector('.painel-tabela [data-testid^="categoria-"] md-outlined-select');
    const linhaUber = page.locator('.tabela-transacoes tbody tr', { hasText: 'Uber Trip Centro' });
    const testidUber = await linhaUber.locator('[data-testid^="categoria-"]').getAttribute('data-testid');
    await definirValorSelect(page, testidUber, 'Lazer');
    await page.waitForFunction(
      (t) => document.querySelector(`[data-testid="${t}"] md-outlined-select`)?.value === 'Lazer',
      testidUber,
    );

    // --- Confere que o RESUMO (não só a linha da transação) atualizou: a
    // quantidade e o total migraram de Transporte pra Lazer.
    await page.waitForFunction(
      () => document.querySelector('[data-testid="resumo-mes-categoria-linha-Transporte"]')
        ?.querySelector('[data-label="Quantidade"]')?.textContent?.trim() === '2',
    );
    const transporteDepois = await linhaResumo(page, 'Transporte');
    const lazerDepois = await linhaResumo(page, 'Lazer');
    assert(
      'após corrigir, Transporte cai para 2 transações no resumo',
      transporteDepois?.quantidade === 2,
      JSON.stringify(transporteDepois),
    );
    assert(
      'após corrigir, Lazer sobe para 4 transações no resumo',
      lazerDepois?.quantidade === 4,
      JSON.stringify(lazerDepois),
    );
    assert(
      'o total de Transporte no resumo muda (não fica igual ao de antes)',
      transporteDepois?.total !== transporteAntes?.total,
      `antes=${transporteAntes?.total} depois=${transporteDepois?.total}`,
    );
    assert(
      'o total de Lazer no resumo muda (não fica igual ao de antes)',
      lazerDepois?.total !== lazerAntes?.total,
      `antes=${lazerAntes?.total} depois=${lazerDepois?.total}`,
    );

    // --- Desfaz (Ctrl+Z): resumo tem que voltar exatamente ao estado original
    await page.keyboard.press('Control+z');
    await page.waitForFunction(
      () => document.querySelector('[data-testid="resumo-mes-categoria-linha-Transporte"]')
        ?.querySelector('[data-label="Quantidade"]')?.textContent?.trim() === '3',
    );
    const transporteDesfeito = await linhaResumo(page, 'Transporte');
    const lazerDesfeito = await linhaResumo(page, 'Lazer');
    assert(
      'desfazer (Ctrl+Z) devolve Transporte a 3 transações e ao total original no resumo',
      transporteDesfeito?.quantidade === 3 && transporteDesfeito?.total === transporteAntes?.total,
      JSON.stringify({ transporteDesfeito, transporteAntes }),
    );
    assert(
      'desfazer (Ctrl+Z) devolve Lazer a 3 transações e ao total original no resumo',
      lazerDesfeito?.quantidade === 3 && lazerDesfeito?.total === lazerAntes?.total,
      JSON.stringify({ lazerDesfeito, lazerAntes }),
    );

    await page.close();

    // --- Trocar de mês atualiza as barras: CSV sintético com 2 meses,
    // cada um com categorias diferentes.
    const csvDoisMeses = `data,descricao,valor
2026-01-05,Uber Trip Centro,-18.40
2026-01-10,Pagamento Folha Salario,4500.00
2026-02-03,Mercado Bom Preco,-200.00
2026-02-07,Pagamento Folha Salario,3000.00`;
    const csvDoisMesesPath = path.join(os.tmpdir(), `categorizador-e2e-dois-meses-${process.pid}.csv`);
    writeFileSync(csvDoisMesesPath, csvDoisMeses, 'utf-8');

    const pageMeses = await browser.newPage({ locale: 'pt-BR', viewport: { width: 1440, height: 900 } });
    await pageMeses.addInitScript(() => {
      localStorage.setItem('categorizador-transacoes:ajuda-vista', '1');
    });
    await pageMeses.goto(url);
    await pageMeses.setInputFiles('[data-testid="input-csv"]', csvDoisMesesPath);
    await pageMeses.waitForSelector('[data-testid="painel-conferencia"]');
    await pageMeses.click('[data-testid="botao-confirmar-importacao"]');
    await pageMeses.waitForSelector('[data-testid="barras-resumo-mes-categoria"]');

    await definirValorSelect(pageMeses, 'filtro-mes', '2026-01');
    await pageMeses.waitForFunction(
      () => document.querySelector('[data-testid="barra-resumo-mes-categoria-Transporte"]') != null,
    );
    assert(
      'mês 2026-01: a barra de Transporte aparece',
      (await pageMeses.locator('[data-testid="barra-resumo-mes-categoria-Transporte"]').count()) === 1,
    );
    assert(
      'mês 2026-01: a barra de Alimentação não aparece (recorte do outro mês)',
      (await pageMeses.locator('[data-testid="barra-resumo-mes-categoria-Alimentação"]').count()) === 0,
    );
    const altTextoJaneiro = (await pageMeses.locator('[data-testid="barras-resumo-mes-categoria"]').getAttribute('aria-label')) ?? '';
    assert('o texto alternativo das barras cita o mês 01/2026 selecionado', altTextoJaneiro.includes('01/2026'), `aria-label="${altTextoJaneiro}"`);

    await definirValorSelect(pageMeses, 'filtro-mes', '2026-02');
    await pageMeses.waitForFunction(
      () => document.querySelector('[data-testid="barra-resumo-mes-categoria-Alimentação"]') != null,
    );
    assert(
      'ao trocar pro mês 2026-02, a barra de Alimentação aparece',
      (await pageMeses.locator('[data-testid="barra-resumo-mes-categoria-Alimentação"]').count()) === 1,
    );
    assert(
      'ao trocar pro mês 2026-02, a barra de Transporte (do mês anterior) some',
      (await pageMeses.locator('[data-testid="barra-resumo-mes-categoria-Transporte"]').count()) === 0,
    );
    const altTextoFevereiro = (await pageMeses.locator('[data-testid="barras-resumo-mes-categoria"]').getAttribute('aria-label')) ?? '';
    assert(
      'o texto alternativo das barras muda para o mês 02/2026 depois de trocar o filtro',
      altTextoFevereiro.includes('02/2026') && altTextoFevereiro !== altTextoJaneiro,
      `aria-label="${altTextoFevereiro}"`,
    );

    await pageMeses.close();

    // --- Mobile 360px: resumo por categoria (tabela + barras) legível, sem overflow horizontal
    const pageMobile = await browser.newPage({ locale: 'pt-BR', viewport: { width: 360, height: 760 } });
    await pageMobile.addInitScript(() => {
      localStorage.setItem('categorizador-transacoes:ajuda-vista', '1');
    });
    await pageMobile.goto(url);
    await pageMobile.setInputFiles('[data-testid="input-csv"]', amostraCsv);
    await pageMobile.waitForSelector('[data-testid="painel-conferencia"]');
    await pageMobile.click('[data-testid="botao-confirmar-importacao"]');
    await abrirRecolhido(pageMobile, 'tabela-recorte');
    await pageMobile.waitForSelector('[data-testid="tabela-resumo-mes-categoria"]');

    const semOverflow360 = await pageMobile.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    );
    assert('360px sem overflow horizontal com o resumo por categoria (barras + tabela) visível', semOverflow360);

    assert(
      'em 360px o resumo por categoria continua visível (não cortado)',
      await pageMobile.locator('[data-testid="tabela-resumo-mes-categoria"]').isVisible(),
    );
    assert(
      'em 360px as barras do resumo por categoria continuam visíveis (não cortadas)',
      await pageMobile.locator('[data-testid="barras-resumo-mes-categoria"]').isVisible(),
    );

    const outDir = path.join(root, 'docs', 'screenshots');
    mkdirSync(outDir, { recursive: true });
    await pageMobile.locator('[data-testid="painel-resumo-mes-categoria"]').scrollIntoViewIfNeeded();
    await pageMobile.screenshot({ path: path.join(outDir, 'mobile-360-resumo-mes-categoria.png') });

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
