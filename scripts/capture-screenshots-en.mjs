// Capturas da tela em inglês, usadas no README.en.md e na página de apresentação em inglês. Vão para
// docs/screenshots/en/ com os mesmos nomes das capturas em português. O fluxo completo (quadros e GIF)
// sai do mesmo script das capturas em português, com o navegador em inglês.
//
// Uso: node scripts/capture-screenshots-en.mjs   (chamado por `npm run screenshots:en`)
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CHEIO } from './extrato-do-ano.mjs';
import { resolvePlaywrightModule } from './ng-m3-root.mjs';
import { subirServidorCompartilhado } from './e2e-shared-server.mjs';

const require = createRequire(import.meta.url);
const scripts = path.dirname(fileURLToPath(import.meta.url));
const root = path.dirname(scripts);
const outDir = path.join(root, 'docs', 'screenshots', 'en');
mkdirSync(outDir, { recursive: true });
const { chromium } = require(resolvePlaywrightModule(root));

function resolveChromePath() {
  if (process.env.PW_EXECUTABLE) return process.env.PW_EXECUTABLE;
  if (process.env.PW_CHROME) return process.env.PW_CHROME;
  const pwCache = path.join(os.homedir(), '.cache', 'ms-playwright');
  const dir = readdirSync(pwCache)
    .filter((d) => d.startsWith('chromium-') && !d.includes('headless'))
    .sort()
    .pop();
  if (!dir) throw new Error(`nenhum chromium-* encontrado em ${pwCache}; defina PW_EXECUTABLE`);
  return path.join(pwCache, dir, 'chrome-linux64', 'chrome');
}

const EXEMPLO = path.join(root, 'public', 'sample-data.csv');
const DOIS_MESES = `date,description,amount
2025-12-02,Uber Trip Downtown,-40.00
2025-12-05,Whole Foods Market,-480.00
2025-12-09,Netflix Subscription,-39.90
2025-12-10,Payroll Direct Deposit,4500.00
2026-01-02,Uber Trip Downtown,-98.40
2026-01-05,Rent Payment Apartment 4B,-1200.00
2026-01-07,Whole Foods Market,-352.30
2026-01-08,Netflix Subscription,-39.90
2026-01-10,Payroll Direct Deposit,4500.00`;
const PEDIDOS = `date,description,amount
2026-01-07,DoorDash Order 4521,-37.90
2026-01-09,DoorDash Order 7788,-29.90
2026-01-11,Whole Foods Market,-64.00`;

const CELULAR = { width: 360, height: 760 };
const COMPUTADOR = { width: 1440, height: 900 };

const servidor = await subirServidorCompartilhado(root);
const browser = await chromium.launch({ executablePath: resolveChromePath(), args: ['--no-sandbox'] });

/** Abre o app em inglês; com `csv` (caminho ou conteúdo), já importado. */
async function abrir(viewport, { csv, tema = 'claro', ajuda = false } = {}) {
  const pagina = await browser.newPage({ locale: 'en-US', viewport });
  // Data fixa no mês do CSV de exemplo: o orçamento é do mês atual, e o print não muda com o dia.
  await pagina.clock.setFixedTime(new Date('2026-01-28T12:00:00'));
  await pagina.addInitScript(
    ([temaInicial, comAjuda]) => {
      localStorage.setItem('categorizador-transacoes:tema', temaInicial);
      if (!comAjuda) localStorage.setItem('categorizador-transacoes:ajuda-vista', '1');
    },
    [tema, ajuda],
  );
  await pagina.goto(`http://localhost:${servidor.port}`);
  if (csv) {
    const arquivo = csv.includes('\n') ? { name: 'statement.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) } : csv;
    await pagina.setInputFiles('[data-testid="input-csv"]', arquivo);
    await pagina.click('[data-testid="botao-confirmar-importacao"]');
    await pagina.waitForSelector('.painel-tabela table');
  }
  return pagina;
}

async function capturar(pagina, nome, testid) {
  if (testid) {
    await pagina.evaluate((id) => {
      window.scrollBy(0, document.querySelector(`[data-testid="${id}"]`).getBoundingClientRect().top - 24);
    }, testid);
  }
  // O link de pular para a tabela aparece com transição quando recebe foco: tira o foco e espera acabar.
  await pagina.evaluate(() => document.activeElement?.blur?.());
  await pagina.waitForTimeout(400);
  await pagina.screenshot({ path: path.join(outDir, nome) });
}

async function preencher(pagina, testid, valor) {
  await pagina.fill(`[data-testid="${testid}"]`, valor);
  await pagina.locator(`[data-testid="${testid}"]`).dispatchEvent('change');
}

async function corrigir(pagina, trecho, categoria) {
  await pagina.evaluate(
    ([texto, valor]) => {
      const linha = [...document.querySelectorAll('.tabela-transacoes tbody tr')].find((tr) => tr.getAttribute('aria-label')?.includes(texto));
      const select = linha.querySelector('md-outlined-select');
      select.value = valor;
      select.dispatchEvent(new Event('change', { bubbles: true }));
    },
    [trecho, categoria],
  );
  await pagina.waitForSelector('.selo-corrigida');
}

try {
  let pagina = await abrir(CELULAR);
  await capturar(pagina, 'mobile-360-vazio.png');
  await pagina.close();

  pagina = await abrir(CELULAR, { ajuda: true });
  await pagina.waitForSelector('[data-testid="painel-ajuda"]');
  await capturar(pagina, 'mobile-360-ajuda.png');
  await pagina.close();

  pagina = await abrir(CELULAR, { csv: EXEMPLO });
  await capturar(pagina, 'mobile-360-tema-claro.png');
  await capturar(pagina, 'mobile-360-grafico-categoria.png', 'painel-resumo-mes-categoria');
  await preencher(pagina, 'orcamento-input', '3,000');
  await capturar(pagina, 'mobile-360-orcamento-mes.png', 'orcamento-mes');
  await preencher(pagina, 'meta-input-Moradia', '1,500');
  await preencher(pagina, 'meta-input-Alimentação', '500');
  await preencher(pagina, 'meta-input-Transporte', '120');
  await capturar(pagina, 'mobile-360-metas-categoria.png', 'metas-categoria');
  await corrigir(pagina, 'Bank Transfer', 'Lazer');
  await capturar(pagina, 'mobile-360-regras.png', 'painel-regras');
  await capturar(pagina, 'mobile-360-categorias.png', 'painel-categorias');
  await pagina.close();

  pagina = await abrir(CELULAR, { csv: EXEMPLO, tema: 'escuro' });
  await capturar(pagina, 'mobile-360-tema-escuro.png');
  await pagina.close();

  pagina = await abrir(CELULAR, { csv: PEDIDOS });
  await corrigir(pagina, 'DoorDash', 'Lazer');
  await pagina.locator('[data-testid="oferta-regra"]').scrollIntoViewIfNeeded();
  await capturar(pagina, 'mobile-360-oferta-regra.png');
  await pagina.close();

  for (const [nome, viewport, tema] of [
    ['mobile-360-comparativo-mes-anterior.png', CELULAR, 'claro'],
    ['desktop-tema-escuro-comparativo-mes-anterior.png', COMPUTADOR, 'escuro'],
  ]) {
    pagina = await abrir(viewport, { csv: DOIS_MESES, tema });
    await pagina.click('[data-testid="botao-abrir-resumo-impressao"]');
    await pagina.waitForSelector('[data-testid="tabela-comparativo-categorias"]');
    await capturar(pagina, nome, 'folha-resumo-comparativo');
    await pagina.close();
  }

  pagina = await abrir(COMPUTADOR, { csv: EXEMPLO });
  await preencher(pagina, 'orcamento-input', '3,000');
  await corrigir(pagina, 'Uber', 'Lazer');
  await capturar(pagina, 'desktop-corrigido.png');
  copyFileSync(path.join(outDir, 'desktop-corrigido.png'), path.join(root, 'public', 'apresentacao', 'screenshot-demo.en.png'));
  await pagina.click('[data-testid="botao-abrir-resumo-impressao"]');
  await pagina.waitForSelector('[data-testid="folha-resumo"]');
  await capturar(pagina, 'desktop-resumo-mensal.png');
  await pagina.close();

  for (const [nome, viewport] of [['desktop-resumo-ano.png', COMPUTADOR], ['mobile-360-resumo-ano.png', CELULAR]]) {
    pagina = await abrir(viewport, { csv: CHEIO });
    await pagina.click('[data-testid="botao-abrir-ano"]');
    await pagina.waitForSelector('[data-testid="resumo-ano"]');
    await capturar(pagina, nome);
    await pagina.close();
  }
} finally {
  await browser.close();
  servidor.derrubar();
}

const fluxo = spawnSync('node', [path.join(scripts, 'capture-fluxo-completo.mjs')], {
  cwd: root,
  stdio: 'inherit',
  env: { ...process.env, SCREENSHOTS_IDIOMA: 'en' },
});
if (fluxo.status !== 0) throw new Error('as capturas do fluxo completo em inglês falharam');
console.log('Capturas em inglês salvas em', outDir);
