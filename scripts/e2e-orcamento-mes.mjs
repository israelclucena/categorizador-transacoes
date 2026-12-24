// E2E do orçamento mensal total ("quanto ainda posso gastar no mês"): definir o orçamento no
// bloco do topo do resumo da tela principal, conferir o estado (texto + ícone, não só cor) nos
// três níveis (dentro/apertado ou dentro no fim do mês/estourado), o cálculo de "quanto dá por
// dia", a persistência local, o convite quando não há orçamento definido e que o resumo de
// impressão de um mês PASSADO não mostra "por dia" (só o mês corrente de verdade tem isso). Usa
// datas relativas a "hoje" de verdade (não fixas), porque o cálculo depende do dia real em que o
// script roda. Confere 360px sem overflow. Sobe `ng serve` temporariamente e mata o servidor ao
// final (zero-serving).
//
// Playwright/Chromium: mesma convenção dos demais scripts/e2e-*.mjs -- NUNCA roda
// `playwright install` neste projeto; reusa o Chromium já instalado no ng-m3
// (PW_PLAYWRIGHT/PW_EXECUTABLE) a partir do cache compartilhado ~/.cache/ms-playwright.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { readdirSync, writeFileSync } from 'node:fs';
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

const port = portaCompartilhada() ?? Number(process.env.E2E_ORCAMENTO_MES_PORT ?? 4333);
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
  return false;
}

function aaaaMm(data) {
  return `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, '0')}`;
}

// Dia (1-indexado) dentro do mês informado, seguro contra meses de 28-31 dias: sempre perto do
// início, nunca cai fora do mês corrente real.
const hoje = new Date();
const diaHoje = hoje.getDate();
const mesAtual = aaaaMm(hoje);
const dataMesAtual = `${mesAtual}-05`; // dia 5 sempre existe em qualquer mês
const dataMesAnterior = (() => {
  const d = new Date(hoje.getFullYear(), hoje.getMonth() - 1, 5);
  return `${aaaaMm(d)}-05`;
})();
const mesAnterior = dataMesAnterior.slice(0, 7);

// Faltando 25+ (dia do mês >= limiar de "apertado"), gastar 90% de um orçamento pequeno já é
// esperado perto do fim do mês -- a UI classifica isso como "dentro", não "apertado" (ver
// orcamento.service.ts). O teste confere o ramo certo pro dia real em que está rodando, em vez de
// supor um dia fixo.
const estadoEsperado90Porcento = diaHoje < 25 ? 'apertado' : 'dentro';

const csv = `data,descricao,valor
${dataMesAnterior},Aluguel Apartamento,-500.00
${dataMesAtual},Mercado Bom Preco,-300.00`;
const csvPath = path.join(os.tmpdir(), `categorizador-e2e-orcamento-mes-${process.pid}.csv`);
writeFileSync(csvPath, csv, 'utf-8');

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
    const page = await browser.newPage({ locale: 'pt-BR', viewport: { width: 1440, height: 900 } });
    await page.addInitScript(() => {
      localStorage.setItem('categorizador-transacoes:ajuda-vista', '1');
    });
    await page.goto(url);
    await page.setInputFiles('[data-testid="input-csv"]', csvPath);
    await page.waitForSelector('[data-testid="painel-conferencia"]');
    await page.click('[data-testid="botao-confirmar-importacao"]');
    await page.waitForSelector('[data-testid="orcamento-mes"]');

    // --- Sem orçamento definido: convite, sem número inventado.
    const convite = (await page.locator('[data-testid="orcamento-convite"]').textContent()) ?? '';
    assert('sem orçamento definido, o bloco mostra um convite (não um número inventado)', convite.length > 0, convite);
    assert('sem orçamento, não há barra nem estado', (await page.locator('[data-testid="orcamento-estado"]').count()) === 0);

    // --- Define o orçamento só com teclado (Tab até o campo).
    const chegouNoInput = await tabAte(page, 'orcamento-input');
    assert('Tab (sem mouse) chega no campo de orçamento mensal', chegouNoInput);
    await page.keyboard.type('1000'); // gasto do mês corrente = 300 -> 30%, "dentro"
    await page.keyboard.press('Tab');
    await page.waitForSelector('[data-testid="orcamento-estado"]');

    const estadoDentro = page.locator('[data-testid="orcamento-estado"]');
    assert('30% do orçamento: estado "dentro" com a classe correspondente', (await estadoDentro.getAttribute('class'))?.includes('dentro') ?? false);
    const textoDentro = (await estadoDentro.textContent()) ?? '';
    assert('estado "dentro" tem texto (não só cor)', textoDentro.includes('Dentro do orçamento'), textoDentro);
    assert(
      'estado tem um ícone visível (não só a cor)',
      ((await page.locator('[data-testid="orcamento-estado"] .orcamento-icone').textContent()) ?? '').trim().length > 0,
    );
    const altBarra = (await page.locator('[data-testid="orcamento-barra"]').getAttribute('aria-label')) ?? '';
    assert('a barra de progresso tem role="img" com texto alternativo', altBarra.includes('300,00'), altBarra);

    const gastoTexto = (await page.locator('[data-testid="orcamento-gasto"]').textContent()) ?? '';
    assert('mostra o gasto até agora do mês corrente (300,00, não soma o mês anterior)', gastoTexto.includes('300,00') && !gastoTexto.includes('800,00'), gastoTexto);
    const restanteTexto = (await page.locator('[data-testid="orcamento-restante"]').textContent()) ?? '';
    assert('mostra quanto ainda falta (700,00)', restanteTexto.includes('700,00'), restanteTexto);
    assert(
      'mês corrente: mostra "quanto dá por dia até o fim do mês"',
      (await page.locator('[data-testid="orcamento-por-dia"]').count()) === 1,
    );

    // --- Reduz o orçamento pra 333.33 (300/333.33 = 90%): "apertado" ou "dentro" dependendo do dia real.
    await page.fill('[data-testid="orcamento-input"]', '333.33');
    await page.locator('[data-testid="orcamento-input"]').dispatchEvent('change');
    await page.waitForFunction(
      (estadoEsperado) => document.querySelector('[data-testid="orcamento-estado"]')?.classList.contains(estadoEsperado),
      estadoEsperado90Porcento,
    );
    assert(`90% do orçamento no dia ${diaHoje} do mês: estado "${estadoEsperado90Porcento}"`, true);

    // --- Orçamento menor que o gasto (estourado): restante negativo, barra trava em 100%.
    await page.fill('[data-testid="orcamento-input"]', '200');
    await page.locator('[data-testid="orcamento-input"]').dispatchEvent('change');
    await page.waitForFunction(() => document.querySelector('[data-testid="orcamento-estado"]')?.classList.contains('estourado'));
    const estadoEstourado = (await page.locator('[data-testid="orcamento-estado"]').textContent()) ?? '';
    assert('estourar o orçamento mostra estado "Estourado" com texto', estadoEstourado.includes('Estourado'), estadoEstourado);
    const restanteEstourado = (await page.locator('[data-testid="orcamento-restante"]').textContent()) ?? '';
    assert('passando do orçamento, mostra "Estourou em" com o valor excedente (100,00)', restanteEstourado.includes('Estourou em') && restanteEstourado.includes('100,00'), restanteEstourado);
    const larguraBarra = await page.locator('[data-testid="orcamento-barra"] .orcamento-fill').evaluate((el) => el.style.width);
    assert('a barra trava em 100% mesmo estourado (não passa do contêiner)', larguraBarra === '100%', larguraBarra);

    // --- Recarregar a página: o orçamento definido continua lá (persistência local).
    await page.reload();
    await page.waitForSelector('[data-testid="orcamento-mes"]');
    await page.waitForFunction(() => document.querySelector('[data-testid="orcamento-input"]')?.value === '200,00');
    assert('recarregar a página mantém o orçamento definido (persistência local)', (await page.locator('[data-testid="orcamento-input"]').inputValue()) === '200,00');

    // --- Resumo de impressão do mês ANTERIOR (passado): gasto de 500 contra orçamento de 200 =
    // estourado, mas sem "por dia" (mês já fechado, não há resto de mês nele).
    await page.click('[data-testid="botao-abrir-resumo-impressao"]');
    await page.waitForSelector('[data-testid="pagina-resumo-impressao"]');
    await page.evaluate(
      (mes) => {
        const select = document.querySelector('[data-testid="select-mes-resumo-impressao"] md-outlined-select');
        select.value = mes;
        select.dispatchEvent(new Event('change', { bubbles: true }));
      },
      mesAnterior,
    );
    const rotuloMesAnterior = `${mesAnterior.split('-')[1]}/${mesAnterior.split('-')[0]}`;
    await page.waitForFunction(
      (rotulo) => document.querySelector('[data-testid="folha-resumo-mes"]')?.textContent?.includes(rotulo),
      rotuloMesAnterior,
    );
    await page.waitForSelector('[data-testid="orcamento-estado"]');
    assert(
      'resumo de impressão de um mês passado: o bloco de orçamento NÃO mostra "por dia"',
      (await page.locator('[data-testid="orcamento-por-dia"]').count()) === 0,
    );
    assert(
      'resumo de impressão: não há campo de edição (só leitura)',
      (await page.locator('[data-testid="orcamento-input"]').count()) === 0,
    );
    const estadoImpressaoMesPassado = (await page.locator('[data-testid="orcamento-estado"]').textContent()) ?? '';
    assert('mês passado com 500/200: ainda mostra o estado "Estourado" calculado certo', estadoImpressaoMesPassado.includes('Estourado'), estadoImpressaoMesPassado);
    await page.click('[data-testid="botao-voltar-resumo-impressao"]');
    await page.waitForSelector('[data-testid="orcamento-mes"]');

    // --- Apagar o campo remove o orçamento (volta ao convite).
    await page.fill('[data-testid="orcamento-input"]', '');
    await page.locator('[data-testid="orcamento-input"]').dispatchEvent('change');
    await page.waitForSelector('[data-testid="orcamento-convite"]');
    assert('apagar o campo de orçamento remove o orçamento (volta ao convite)', true);

    await page.close();

    // --- Mobile 360px: bloco de orçamento legível, sem overflow horizontal.
    const pageMobile = await browser.newPage({ locale: 'pt-BR', viewport: { width: 360, height: 760 } });
    await pageMobile.addInitScript(() => {
      localStorage.setItem('categorizador-transacoes:ajuda-vista', '1');
    });
    await pageMobile.goto(url);
    await pageMobile.setInputFiles('[data-testid="input-csv"]', csvPath);
    await pageMobile.waitForSelector('[data-testid="painel-conferencia"]');
    await pageMobile.click('[data-testid="botao-confirmar-importacao"]');
    await pageMobile.waitForSelector('[data-testid="orcamento-mes"]');
    await pageMobile.fill('[data-testid="orcamento-input"]', '1000');
    await pageMobile.locator('[data-testid="orcamento-input"]').dispatchEvent('change');
    await pageMobile.waitForSelector('[data-testid="orcamento-estado"]');

    const semOverflow360 = await pageMobile.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    );
    assert('360px sem overflow horizontal com o bloco de orçamento visível', semOverflow360);
    assert('em 360px o bloco de orçamento continua visível (não cortado)', await pageMobile.locator('[data-testid="orcamento-mes"]').isVisible());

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
