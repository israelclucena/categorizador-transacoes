// Sobe `ng serve` temporariamente, exercita o fluxo real (importar CSV ->
// categorizar -> corrigir categoria) com Playwright e grava screenshots de
// portfólio em docs/screenshots/. Mata o servidor ao final (zero-serving).
//
// Playwright/Chromium: NUNCA rode `playwright install` neste projeto (nem em
// nenhum outro em coding/) -- o cache em ~/.cache/ms-playwright é
// COMPARTILHADO por todos os evals de tela da máquina; `playwright install`
// com outra versão já apagou o chromium-1255 que a suíte inteira usava
// (incidente de 11/12: outra instalação apagou o chromium que a suíte inteira usava).
// Em vez de instalar um Playwright próprio aqui, este script REUSA o
// Playwright já instalado no ng-m3 (cross-repo, mesma convenção
// PW_PLAYWRIGHT/PW_EXECUTABLE).
// Se algum dia precisar de uma versão de Chromium diferente da do ng-m3,
// instale num PLAYWRIGHT_BROWSERS_PATH próprio (isolado), nunca no cache
// compartilhado.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { mkdirSync, readdirSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CHEIO } from './extrato-do-ano.mjs';
import { resolvePlaywrightModule } from './ng-m3-root.mjs';

const require = createRequire(import.meta.url);
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const outDir = process.env.SCREENSHOTS_OUT_DIR
  ? path.resolve(process.env.SCREENSHOTS_OUT_DIR)
  : path.join(root, 'docs', 'screenshots');
mkdirSync(outDir, { recursive: true });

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
        'neste cache compartilhado (apaga o binário que outros evals usam); defina ' +
        'PW_EXECUTABLE ou instale num PLAYWRIGHT_BROWSERS_PATH próprio.',
    );
  }
  return path.join(pwCache, dir, 'chrome-linux64', 'chrome');
}

const port = 4321;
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

async function corrigirPrimeiraCategoria(pagina, categoria) {
  await pagina.waitForSelector('.painel-tabela md-outlined-select');
  await pagina.evaluate((valor) => {
    const select = document.querySelector('.painel-tabela md-outlined-select');
    select.value = valor;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  }, categoria);
}

/** Corrige a categoria da linha cuja descrição contém `trechoDescricao` (ex.: "iFood Pedido",
 * que tem um número de documento -- útil pra capturar a oferta "Aplicar a todas com <trecho>?"). */
async function corrigirCategoriaDaLinha(pagina, trechoDescricao, categoria) {
  await pagina.waitForSelector('.painel-tabela md-outlined-select');
  await pagina.evaluate(
    ({ trecho, valor }) => {
      const linhas = Array.from(document.querySelectorAll('.tabela-transacoes tbody tr'));
      const linha = linhas.find((tr) => tr.getAttribute('aria-label')?.includes(trecho));
      const select = linha?.querySelector('md-outlined-select');
      select.value = valor;
      select.dispatchEvent(new Event('change', { bubbles: true }));
    },
    { trecho: trechoDescricao, valor: categoria },
  );
}

async function main() {
  await waitForServer(url);

  const { chromium } = require(playwrightModule);
  const executablePath = resolveChromePath();
  const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });
  try {
    const amostraCsv = path.join(root, 'public', 'dados-exemplo.csv');

    // O painel "Como usar" abre sozinho na primeira visita e
    // intercepta os clicks destes fluxos de captura -- marca como já visto
    // antes de cada navegação, igual um usuário que já passou por ele.
    const semAjuda = async (pagina) => {
      // Data fixa no mês do CSV de exemplo: o orçamento é do mês atual, e o print não muda com o dia.
      await pagina.clock.setFixedTime(new Date('2026-01-28T12:00:00'));
      await pagina.addInitScript(() => {
        localStorage.setItem('categorizador-transacoes:ajuda-vista', '1');
      });
    };

    // Mobile — 360px
    const paginaMobile = await browser.newPage({ locale: 'pt-BR', viewport: { width: 360, height: 760 } });
    await semAjuda(paginaMobile);
    await paginaMobile.goto(url);

    // Mobile — 360px, estado vazio com o guia "Como funciona" (iu-list)
    await paginaMobile.waitForSelector('[data-testid="painel-como-funciona"] iu-list-item');
    // O link de pular para a tabela aparece com transição quando recebe foco; tira o foco e espera
    // a transição acabar para o print sair igual em toda captura.
    await paginaMobile.evaluate(() => document.activeElement?.blur?.());
    await paginaMobile.waitForTimeout(300);
    await paginaMobile.screenshot({ path: path.join(outDir, 'mobile-360-vazio.png') });

    await paginaMobile.setInputFiles('[data-testid="input-csv"]', amostraCsv);

    // Tela de conferência de colunas (antes de confirmar a importação)
    await paginaMobile.waitForSelector('[data-testid="painel-conferencia"]');
    // O link de pular para a tabela aparece com transição quando recebe foco; tira o foco e espera
    // a transição acabar para o print sair igual em toda captura.
    await paginaMobile.evaluate(() => document.activeElement?.blur?.());
    await paginaMobile.waitForTimeout(300);
    await paginaMobile.screenshot({ path: path.join(outDir, 'mobile-360-conferencia.png') });
    await paginaMobile.click('[data-testid="botao-confirmar-importacao"]');

    await paginaMobile.waitForSelector('.painel-tabela table');
    // O link de pular para a tabela aparece com transição quando recebe foco; tira o foco e espera
    // a transição acabar para o print sair igual em toda captura.
    await paginaMobile.evaluate(() => document.activeElement?.blur?.());
    await paginaMobile.waitForTimeout(300);
    await paginaMobile.screenshot({ path: path.join(outDir, 'mobile-360-importado.png') });

    // Mobile — 360px, a tabela de transações em forma de lista
    await paginaMobile.evaluate(() => {
      window.scrollBy(0, document.querySelector('.painel-tabela').getBoundingClientRect().top);
    });
    await paginaMobile.screenshot({ path: path.join(outDir, 'mobile-360-tabela-transacoes-lista.png') });

    // Mobile — 360px, busca por descrição filtrando a tabela
    await paginaMobile.locator('[data-testid="painel-filtros"]').scrollIntoViewIfNeeded();
    await paginaMobile.fill('[data-testid="filtro-busca"]', 'uber');
    await paginaMobile.waitForFunction(
      () => document.querySelectorAll('.painel-tabela tbody tr').length === 1,
    );
    // O link de pular para a tabela aparece com transição quando recebe foco; tira o foco e espera
    // a transição acabar para o print sair igual em toda captura.
    await paginaMobile.evaluate(() => document.activeElement?.blur?.());
    await paginaMobile.waitForTimeout(300);
    await paginaMobile.screenshot({ path: path.join(outDir, 'mobile-360-filtro-busca.png') });

    // Mobile — 360px, recorte vazio (busca sem correspondência)
    await paginaMobile.fill('[data-testid="filtro-busca"]', 'inexistente-xyz');
    await paginaMobile.waitForSelector('[data-testid="estado-vazio-filtro"]');
    // O link de pular para a tabela aparece com transição quando recebe foco; tira o foco e espera
    // a transição acabar para o print sair igual em toda captura.
    await paginaMobile.evaluate(() => document.activeElement?.blur?.());
    await paginaMobile.waitForTimeout(300);
    await paginaMobile.screenshot({ path: path.join(outDir, 'mobile-360-filtro-vazio.png') });
    await paginaMobile.fill('[data-testid="filtro-busca"]', '');

    // Mobile — 360px, gráfico de barras por categoria
    await paginaMobile.waitForSelector('[data-testid="painel-grafico-categorias"]');
    await paginaMobile.locator('[data-testid="painel-grafico-categorias"]').scrollIntoViewIfNeeded();
    // O link de pular para a tabela aparece com transição quando recebe foco; tira o foco e espera
    // a transição acabar para o print sair igual em toda captura.
    await paginaMobile.evaluate(() => document.activeElement?.blur?.());
    await paginaMobile.waitForTimeout(300);
    await paginaMobile.screenshot({ path: path.join(outDir, 'mobile-360-grafico-categoria.png') });

    // Mobile — 360px, orçamento do mês definido
    await paginaMobile.fill('[data-testid="orcamento-input"]', '3000');
    await paginaMobile.locator('[data-testid="orcamento-input"]').dispatchEvent('change');
    await paginaMobile.waitForSelector('[data-testid="orcamento-estado"]');
    await paginaMobile.evaluate(() => {
      const bloco = document.querySelector('[data-testid="orcamento-mes"]');
      window.scrollBy(0, bloco.getBoundingClientRect().top - 36);
    });
    await paginaMobile.evaluate(() => document.activeElement?.blur?.());
    await paginaMobile.waitForTimeout(300);
    await paginaMobile.screenshot({ path: path.join(outDir, 'mobile-360-orcamento-mes.png') });
    await paginaMobile.fill('[data-testid="orcamento-input"]', '');
    await paginaMobile.locator('[data-testid="orcamento-input"]').dispatchEvent('change');
    await paginaMobile.waitForSelector('[data-testid="orcamento-convite"]');

    // Mobile — 360px, painel de regras após uma correção manual
    // (iu-select não é um <select> nativo; Playwright selectOption() não
    // serve — fixa o valor no <md-outlined-select> real e dispara o change
    // que o componente ouve, igual a uma escolha real do usuário faria.)
    await corrigirPrimeiraCategoria(paginaMobile, 'Lazer');
    await paginaMobile.waitForSelector('[data-testid="painel-regras"] .tabela-regras');
    await paginaMobile
      .locator('[data-testid="painel-regras"]')
      .scrollIntoViewIfNeeded();
    // O link de pular para a tabela aparece com transição quando recebe foco; tira o foco e espera
    // a transição acabar para o print sair igual em toda captura.
    await paginaMobile.evaluate(() => document.activeElement?.blur?.());
    await paginaMobile.waitForTimeout(300);
    await paginaMobile.screenshot({ path: path.join(outDir, 'mobile-360-regras.png') });

    // Mobile — 360px, painel de categorias (criar/renomear/arquivar)
    await paginaMobile.waitForSelector('[data-testid="painel-categorias"] .tabela-categorias');
    await paginaMobile.locator('[data-testid="painel-categorias"]').scrollIntoViewIfNeeded();
    // O link de pular para a tabela aparece com transição quando recebe foco; tira o foco e espera
    // a transição acabar para o print sair igual em toda captura.
    await paginaMobile.evaluate(() => document.activeElement?.blur?.());
    await paginaMobile.waitForTimeout(300);
    await paginaMobile.screenshot({ path: path.join(outDir, 'mobile-360-categorias.png') });
    await paginaMobile.close();

    // Mobile — 360px, oferta de regra generalizada ("Aplicar a todas com <trecho>?"):
    // página própria com um CSV sintético que tem 2 descrições com o mesmo trecho e
    // números de documento diferentes (dados-exemplo.csv só repete isso em 1 linha,
    // o que faria a contagem da oferta dar zero e ela nunca apareceria).
    const paginaOferta = await browser.newPage({ locale: 'pt-BR', viewport: { width: 360, height: 760 } });
    await semAjuda(paginaOferta);
    await paginaOferta.goto(url);
    await paginaOferta.waitForSelector('[data-testid="input-csv"]');
    await paginaOferta.evaluate(() => {
      const csv =
        'data,descricao,valor\n' +
        '2026-01-07,iFood Pedido 4521,-37.90\n' +
        '2026-01-09,iFood Pedido 7788,-29.90\n' +
        '2026-01-11,Mercado Bom Preco,-64.00';
      const arquivo = new File([csv], 'oferta-regra.csv', { type: 'text/csv' });
      const transferencia = new DataTransfer();
      transferencia.items.add(arquivo);
      const input = document.querySelector('[data-testid="input-csv"]');
      input.files = transferencia.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await paginaOferta.waitForSelector('[data-testid="painel-conferencia"]');
    await paginaOferta.click('[data-testid="botao-confirmar-importacao"]');
    await paginaOferta.waitForSelector('.tabela-transacoes');
    await corrigirCategoriaDaLinha(paginaOferta, 'iFood Pedido', 'Lazer');
    await paginaOferta.waitForSelector('[data-testid="oferta-regra"]');
    await paginaOferta.locator('[data-testid="oferta-regra"]').scrollIntoViewIfNeeded();
    // O link de pular para a tabela aparece com transição quando recebe foco; tira o foco e espera
    // a transição acabar para o print sair igual em toda captura.
    await paginaOferta.evaluate(() => document.activeElement?.blur?.());
    await paginaOferta.waitForTimeout(300);
    await paginaOferta.screenshot({ path: path.join(outDir, 'mobile-360-oferta-regra.png') });
    await paginaOferta.close();

    // Desktop
    const paginaDesktop = await browser.newPage({ locale: 'pt-BR', viewport: { width: 1440, height: 900 } });
    await semAjuda(paginaDesktop);
    await paginaDesktop.goto(url);
    await paginaDesktop.setInputFiles('[data-testid="input-csv"]', amostraCsv);
    await paginaDesktop.waitForSelector('[data-testid="painel-conferencia"]');
    await paginaDesktop.click('[data-testid="botao-confirmar-importacao"]');
    await paginaDesktop.waitForSelector('.painel-tabela table');

    await paginaDesktop.fill('[data-testid="orcamento-input"]', '3000');
    await paginaDesktop.locator('[data-testid="orcamento-input"]').dispatchEvent('change');
    await paginaDesktop.waitForSelector('[data-testid="orcamento-estado"]');
    await corrigirPrimeiraCategoria(paginaDesktop, 'Lazer');
    await paginaDesktop.waitForSelector('.selo-corrigida');

    // O link de pular para a tabela aparece com transição quando recebe foco; tira o foco e espera
    // a transição acabar para o print sair igual em toda captura.
    await paginaDesktop.evaluate(() => document.activeElement?.blur?.());
    await paginaDesktop.waitForTimeout(300);
    await paginaDesktop.screenshot({ path: path.join(outDir, 'desktop-corrigido.png') });

    // Desktop — página de resumo mensal para impressão
    await paginaDesktop.click('[data-testid="botao-abrir-resumo-impressao"]');
    await paginaDesktop.waitForSelector('[data-testid="folha-resumo"]');
    // O link de pular para a tabela aparece com transição quando recebe foco; tira o foco e espera
    // a transição acabar para o print sair igual em toda captura.
    await paginaDesktop.evaluate(() => document.activeElement?.blur?.());
    await paginaDesktop.waitForTimeout(300);
    await paginaDesktop.screenshot({ path: path.join(outDir, 'desktop-resumo-mensal.png') });

    await paginaDesktop.close();

    // Resumo do ano, com 12 meses de extrato
    for (const [nome, viewport] of [
      ['desktop-resumo-ano.png', { width: 1440, height: 900 }],
      ['mobile-360-resumo-ano.png', { width: 360, height: 760 }],
    ]) {
      const paginaAno = await browser.newPage({ locale: 'pt-BR', viewport });
      await semAjuda(paginaAno);
      await paginaAno.goto(url);
      await paginaAno.setInputFiles('[data-testid="input-csv"]', { name: 'extrato.csv', mimeType: 'text/csv', buffer: Buffer.from(CHEIO) });
      await paginaAno.click('[data-testid="botao-confirmar-importacao"]');
      await paginaAno.click('[data-testid="botao-abrir-ano"]');
      await paginaAno.waitForSelector('[data-testid="resumo-ano"]');
      await paginaAno.evaluate(() => document.activeElement?.blur?.());
      await paginaAno.waitForTimeout(400);
      await paginaAno.screenshot({ path: path.join(outDir, nome) });
      await paginaAno.close();
    }

    console.log('Screenshots salvos em', outDir);
  } finally {
    await browser.close();
  }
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
