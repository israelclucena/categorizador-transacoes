// E2E do botão "Carregar dados de exemplo" no estado vazio: clicar o botão
// -> importar o CSV fictício embutido (public/dados-exemplo.csv) -> chegar
// no resumo com total, maior categoria e gráfico reais, sem precisar
// escolher/baixar nenhum arquivo primeiro. Sobe `ng serve` temporariamente
// e mata o servidor ao final (zero-serving).
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { abrirNavegador } from './navegador.mjs';
import { apareceu, lerReais, matarServidorProprio, portaCompartilhada, subindoServidorProprio } from './e2e-shared-server.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

const port = portaCompartilhada() ?? Number(process.env.E2E_DEMO_PORT ?? 4326);
const url = `http://localhost:${port}`;
const outDir = path.join(root, 'docs', 'screenshots');
mkdirSync(outDir, { recursive: true });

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
  const browser = await abrirNavegador();
  try {
    const amostraCsv = path.join(root, 'public', 'dados-exemplo.csv');
    const linhasAmostra = readFileSync(amostraCsv, 'utf8')
      .trim()
      .split(/\r?\n/)
      .slice(1); // sem cabeçalho
    // O exemplo é trazido para hoje; com o relógio no fim do último mês do arquivo, entra inteiro e sem mudar data.
    const maiorGastoEsperado = 5602.85; // Moradia: 4 aluguéis e 4 contas de energia
    const totalEsperado = linhasAmostra.reduce((soma, linha) => soma + Number(linha.split(',').pop()), 0);

    const page = await browser.newPage({ locale: 'pt-BR', viewport: { width: 1440, height: 900 } });
    // O painel "Como usar" abre sozinho na primeira visita e a
    // sobreposição dele intercepta os cliques deste fluxo -- marca como já
    // visto antes de navegar, igual a um usuário que já passou por ele. A
    // primeira visita em si é coberta por scripts/e2e-ajuda-atalhos.mjs.
    await page.addInitScript(() => {
      localStorage.setItem('categorizador-transacoes:ajuda-vista', '1');
    });
    await page.clock.setFixedTime(new Date('2026-01-28T12:00:00'));
    await page.goto(url);

    assert('estado vazio visível antes do clique', await apareceu(page, '[data-testid="estado-vazio"]'));
    const botaoExemplo = page.locator('[data-testid="botao-carregar-exemplo"]');
    assert('botão "Carregar dados de exemplo" visível no estado vazio', await botaoExemplo.isVisible());

    await botaoExemplo.click();
    // Sem conferência de colunas: carregarExemplo() importa direto -- o
    // clique único já é o fluxo completo até o resumo.
    await page.waitForSelector('[data-testid="painel-resumo"]');

    assert('estado vazio sai de cena depois do clique', !(await page.locator('[data-testid="estado-vazio"]').isVisible()));
    assert(
      'estado de carregando não trava aceso depois de importar',
      !(await page.locator('[data-testid="estado-carregando"]').isVisible()),
    );

    await page.waitForSelector('.painel-tabela table');
    const linhasTabela = page.locator('.painel-tabela tbody tr');
    assert(
      'tabela mostra uma linha por transação do CSV de exemplo',
      (await linhasTabela.count()) === linhasAmostra.length,
      `esperado ${linhasAmostra.length}, obtido ${await linhasTabela.count()}`,
    );

    const textoTotal = await page.locator('[data-testid="resumo-numero-total"]').textContent();
    const totalExibido = lerReais((textoTotal ?? '').trim());
    assert(
      'resumo mostra o total geral correto das transações de exemplo',
      Math.abs(totalExibido - totalEsperado) < 0.01,
      `exibido=${totalExibido} esperado=${totalEsperado.toFixed(2)}`,
    );

    assert(
      'resumo destaca o maior gasto (Moradia), não a maior receita',
      (await page.locator('.cartao-frase .resumo-frase').innerText()).includes('Moradia') &&
        lerReais(await page.locator('[data-testid="resumo-maior-gasto"]').innerText()) === maiorGastoEsperado,
      await page.locator('[data-testid="resumo-maior-gasto"]').innerText(),
    );

    // --- No primeiro clique, sem digitar nada: orçamento, evolução e comparação já têm o que mostrar.
    assert('o orçamento do mês já aparece preenchido', (await page.inputValue('[data-testid="orcamento-input"]')) === '3.000,00');
    const mesesNaEvolucao = await page.locator('app-evolucao-meses').innerText();
    assert(
      'a evolução mostra os 4 meses até hoje',
      ['10/2025', '11/2025', '12/2025', '01/2026'].every((mes) => mesesNaEvolucao.includes(mes)),
      mesesNaEvolucao,
    );
    const recorrentes = await page.locator('[data-testid="painel-recorrentes"]').innerText();
    assert(
      'só o que é mesmo mensal aparece em "Todo mês"',
      ['Aluguel Apartamento', 'Conta Energia Eletrica', 'Netflix Assinatura', 'Spotify Premium'].every((nome) => recorrentes.includes(nome)) &&
        !/Restaurante|Posto|Mercado|Supermercado|Uber/.test(recorrentes),
      recorrentes,
    );
    await page.click('[data-testid="botao-abrir-resumo-impressao"]');
    await page.waitForSelector('[data-testid="tabela-comparativo-categorias"]');
    assert(
      'o resumo do mês já compara com o mês anterior',
      (await page.locator('[data-testid="tabela-comparativo-categorias"] tbody tr').count()) >= 4,
    );
    await page.click('[data-testid="botao-voltar-resumo-impressao"]');
    await page.waitForSelector('.painel-tabela table');

    const barras = page.locator('[data-testid="barras-resumo-mes-categoria"] .barra-linha');
    assert('gráfico por categoria tem ao menos 1 barra', (await barras.count()) > 0);

    const linhasRegras = page.locator('[data-testid="painel-regras"] tbody tr');
    assert(
      'nenhuma regra de categorização aparece sem o usuário corrigir nada',
      (await linhasRegras.count()) === 0,
      `obtido ${await linhasRegras.count()}`,
    );

    assert('botão de exportar CSV aparece após carregar o exemplo', await page.locator('[data-testid="botao-exportar-csv"]').isVisible());

    await assertContraste(page, 'contraste AA: número do total no resumo', '[data-testid="resumo-numero-total"]', 4.5);

    await page.close();

    // --- Mobile 360px: clicar no exemplo e chegar ao resumo sem overflow
    const pageMobile = await browser.newPage({ locale: 'pt-BR', viewport: { width: 360, height: 760 } });
    await pageMobile.addInitScript(() => {
      localStorage.setItem('categorizador-transacoes:ajuda-vista', '1');
    });
    await pageMobile.clock.setFixedTime(new Date('2026-01-28T12:00:00'));
    await pageMobile.goto(url);
    await pageMobile.locator('[data-testid="botao-carregar-exemplo"]').click();
    await pageMobile.waitForSelector('[data-testid="painel-resumo"]');

    const semOverflowResumo = await pageMobile.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    );
    assert('360px sem overflow horizontal (resumo após carregar o exemplo)', semOverflowResumo);
    await pageMobile.screenshot({ path: path.join(outDir, 'mobile-360-resumo-exemplo.png') });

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
