// E2E com o app aberto em 2 abas do mesmo navegador: a aba B importa, a aba A
// edita uma etiqueta e as duas mudanças ficam na tela das duas e depois de
// recarregar; "Apagar tudo" numa aba vale para as duas; com o armazenamento
// cheio de verdade, o botão "Baixar cópia" baixa tudo o que está na tela.
// Dados sintéticos, montados aqui mesmo. Sobe `ng serve` temporariamente e mata
// o servidor ao final (zero-serving).
//
// Playwright/Chromium: mesma convenção dos demais scripts/e2e-*.mjs --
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

const port = portaCompartilhada() ?? Number(process.env.E2E_DUAS_ABAS_PORT ?? 4335);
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
    // Mesmo contexto = mesmo localStorage, como duas abas da mesma janela.
    const contexto = await browser.newContext({ locale: 'pt-BR', viewport: { width: 1440, height: 900 }, acceptDownloads: true });
    await contexto.addInitScript(() => {
      localStorage.setItem('categorizador-transacoes:ajuda-vista', '1');
    });
    const abrirAba = async () => {
      const pagina = await contexto.newPage();
      await pagina.goto(url);
      await pagina.waitForSelector('[data-testid="input-csv"]', { state: 'attached' });
      return pagina;
    };
    const contarLinhas = (pagina) => pagina.locator('.tabela-transacoes tbody tr').count();
    const esperarLinhas = (pagina, total) =>
      pagina
        .waitForFunction((n) => document.querySelectorAll('.tabela-transacoes tbody tr').length === n, total, { timeout: 10000 })
        .then(
          () => true,
          () => false,
        );
    const importar = async (pagina, nome, conteudo) => {
      await pagina.setInputFiles('[data-testid="input-csv"]', {
        name: nome,
        mimeType: 'text/csv',
        buffer: Buffer.from(conteudo, 'utf8'),
      });
      await pagina.waitForSelector('[data-testid="painel-conferencia"]');
      await pagina.click('[data-testid="botao-confirmar-importacao"]');
    };
    const etiquetar = async (pagina, id, etiqueta) => {
      const campo = pagina.locator(`[data-testid="nova-etiqueta-${id}"]`);
      await campo.fill(etiqueta);
      await campo.press('Enter');
      await pagina.locator(`[data-testid="etiqueta-${id}-${etiqueta}"]`).waitFor();
    };
    const temEtiqueta = (pagina, id, etiqueta) =>
      pagina
        .locator(`[data-testid="etiqueta-${id}-${etiqueta}"]`)
        .waitFor({ timeout: 10000 })
        .then(
          () => true,
          () => false,
        );

    // --- A importa 2; B abre já com as 2.
    const abaA = await abrirAba();
    await importar(abaA, 'janeiro.csv', 'data,descricao,valor\n2026-01-02,Uber Trip Centro,-18.40\n2026-01-03,Mercado Bom Preco,-152.30');
    assert('aba A mostra as 2 transações importadas', await esperarLinhas(abaA, 2));
    const abaB = await abrirAba();
    assert('aba B abre com as 2 transações', await esperarLinhas(abaB, 2));

    // --- B importa mais 2, A edita uma etiqueta: as duas mudanças ficam.
    await importar(abaB, 'fevereiro.csv', 'data,descricao,valor\n2026-02-04,Farmacia Exemplo,-31.00\n2026-02-05,Cinema Exemplo,-42.00');
    assert('aba B mostra 4 transações', await esperarLinhas(abaB, 4));
    assert('a importação de B aparece em A sem recarregar', await esperarLinhas(abaA, 4), `obtido ${await contarLinhas(abaA)}`);
    const testid = await abaA.locator('.tabela-transacoes tbody tr').first().getAttribute('data-testid');
    const id = testid.replace('linha-transacao-', '');
    await etiquetar(abaA, id, 'viagem');
    assert('a etiqueta de A aparece em B sem recarregar', await temEtiqueta(abaB, id, 'viagem'));
    for (const [nome, pagina] of [['A', abaA], ['B', abaB]]) {
      await pagina.reload();
      assert(`recarregar ${nome} mantém as 4 transações`, await esperarLinhas(pagina, 4), `obtido ${await contarLinhas(pagina)}`);
      assert(`recarregar ${nome} mantém a etiqueta`, await temEtiqueta(pagina, id, 'viagem'));
    }

    // --- As abas paradas não ficam regravando uma por causa da outra.
    const gravacoes = async (pagina) => pagina.evaluate(() => window.__gravacoes);
    for (const pagina of [abaA, abaB]) {
      await pagina.evaluate(() => {
        window.__gravacoes = 0;
        const original = Storage.prototype.setItem;
        Storage.prototype.setItem = function (chave, valor) {
          window.__gravacoes += 1;
          return original.call(this, chave, valor);
        };
      });
    }
    await etiquetar(abaA, id, 'reembolso');
    await temEtiqueta(abaB, id, 'reembolso');
    await delay(500);
    assert('B recebe a mudança sem gravar nada', (await gravacoes(abaB)) === 0, `obtido ${await gravacoes(abaB)}`);
    assert('A grava uma vez só', (await gravacoes(abaA)) === 1, `obtido ${await gravacoes(abaA)}`);

    // --- "Apagar tudo" em B vale para A, e a próxima importação de A não traz nada de volta.
    await abrirRecolhido(abaB, 'painel-backup-dados');
    await abaB.click('[data-testid="botao-apagar-tudo"]');
    await abaB.click('[data-testid="botao-confirmar-apagar-tudo"]');
    assert('"Apagar tudo" em B limpa B', await esperarLinhas(abaB, 0));
    assert('"Apagar tudo" em B limpa A', await esperarLinhas(abaA, 0));
    await importar(abaA, 'marco.csv', 'data,descricao,valor\n2026-03-01,Padaria Exemplo,-12.00');
    assert('importar em A depois disso mostra só a transação nova', await esperarLinhas(abaA, 1));
    await abaB.close();

    // --- Armazenamento cheio de verdade: ocupa a cota até não caber mais nada.
    await abaA.reload();
    await esperarLinhas(abaA, 1);
    await abaA.evaluate(() => {
      let numero = 0;
      for (let tamanho = 1024 * 1024; tamanho >= 1; tamanho = Math.floor(tamanho / 2)) {
        for (;;) {
          try {
            localStorage.setItem(`ocupa-espaco-${numero}`, 'x'.repeat(tamanho));
            numero += 1;
          } catch {
            break;
          }
        }
      }
    });
    const botaoCopia = abaA.locator('[data-testid="botao-baixar-copia-armazenamento"]');
    assert('sem mudança pendente, o botão "Baixar cópia" do aviso não aparece', (await botaoCopia.count()) === 0);
    await importar(abaA, 'abril.csv', 'data,descricao,valor\n2026-04-01,Livraria Exemplo,-60.00\n2026-04-02,Teatro Exemplo,-80.00');
    await esperarLinhas(abaA, 3);
    await botaoCopia.waitFor();
    const aviso = await abaA.locator('[data-testid="aviso-armazenamento"]').innerText();
    assert('aviso diz que não foi possível salvar', aviso.includes('Não foi possível salvar'), aviso);
    const [download] = await Promise.all([abaA.waitForEvent('download'), botaoCopia.click()]);
    const copia = JSON.parse(readFileSync(await download.path(), 'utf8'));
    assert('a cópia baixada tem as 3 transações da tela', copia.transacoes.length === 3, `obtido ${copia.transacoes.length}`);
    assert(
      'a cópia traz também regras, categorias, metas e preferências',
      ['regras', 'categorias', 'metas', 'preferencias'].every((campo) => campo in copia),
      Object.keys(copia).join(', '),
    );
    await contexto.close();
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
