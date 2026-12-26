// Extrato grande no navegador, sobre o build de produção (dist/): importar, recarregar, buscar, filtrar e
// corrigir 5.000 linhas, com limites de tempo; e o que vale para a lista inteira, não só para a página na
// tela: teclado, contagem para o leitor de tela, totais, exportação e CSV.
//
//   node scripts/e2e-extrato-grande.mjs                 # confere (FATOR_TEMPO=3 afrouxa em máquina lenta)
//   LINHAS=1000 SO_MEDIR=1 DIST=<pasta> node scripts/e2e-extrato-grande.mjs   # só cronometra um build
//   CPU=4 ...                                           # processador 4x mais lento e tela de celular
import { readFileSync } from 'node:fs';
import { startServer, distDir } from './serve-dist.mjs';
import { abrirNavegador } from './navegador.mjs';

const LINHAS = Number(process.env.LINHAS ?? 5000);
const CPU = Number(process.env.CPU ?? 1);
const SO_MEDIR = process.env.SO_MEDIR === '1';
const FATOR = Number(process.env.FATOR_TEMPO ?? 1);
const LIMITE_ABRIR = 3000 * FATOR;
const LIMITE_FILTRAR = 300 * FATOR;
/** Mais do que isto e a medição desiste. */
const ESPERA = 180_000;

const NOMES = ['Mercado Aurora', 'Uber Viagem', 'Farmacia Sol', 'Cinema Lua', 'Escola Pinheiro', 'Aluguel Casa', 'Loja Sem Nome', 'Padaria Trigo'];
function extrato(linhas) {
  const corpo = Array.from({ length: linhas }, (_, i) => {
    const data = new Date(Date.UTC(2026, 0, 1 + (i % 330))).toISOString().slice(0, 10);
    return `${data},${NOMES[i % NOMES.length]} ${i},${i % 25 === 0 ? '1500.00' : `-${(i % 300) + 1}.50`}`;
  });
  return ['data,descricao,valor', ...corpo].join('\n');
}

let falhas = 0;
function conferir(nome, ok, detalhe = '') {
  if (!ok) falhas += 1;
  console.log(`[${ok ? 'OK' : 'FALHOU'}] ${nome}${ok || detalhe === '' ? '' : ` -- ${detalhe}`}`);
}
function tempo(nome, ms, limite) {
  console.log(`      ${nome}: ${Math.round(ms)} ms`);
  if (!SO_MEDIR) conferir(`${nome} em menos de ${limite} ms`, ms < limite, `${Math.round(ms)} ms`);
}

/** Faz a ação dentro da página e mede até o quadro seguinte ao que `pronto` passa a valer. */
const medirNaPagina = (page, acao, pronto, arg) =>
  page.evaluate(
    async ({ acao, pronto, arg }) => {
      const quadro = () => new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve)));
      const inicio = performance.now();
      new Function('arg', acao)(arg);
      const chegou = new Function('arg', `return (${pronto})`);
      while (!chegou(arg)) await quadro();
      await quadro();
      return performance.now() - inicio;
    },
    { acao, pronto, arg },
  );

const { server, port } = await startServer(0, process.env.DIST ?? distDir);
const browser = await abrirNavegador();
try {
  const context = await browser.newContext({ acceptDownloads: true, locale: 'pt-BR', viewport: CPU > 1 ? { width: 390, height: 844 } : { width: 1280, height: 900 } });
  await context.addInitScript(() => localStorage.setItem('categorizador-transacoes:ajuda-vista', '1'));
  const page = await context.newPage();
  page.setDefaultTimeout(ESPERA);
  const erros = [];
  page.on('pageerror', (erro) => erros.push(String(erro)));
  if (CPU > 1) await (await context.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: CPU });
  await page.goto(`http://127.0.0.1:${port}/`);
  await page.waitForSelector('[data-testid="input-csv"]', { state: 'attached' });

  console.log(`${LINHAS} linhas, processador ${CPU}x mais lento`);
  // O arquivo já está na página antes do cronômetro: conta o trabalho do app, não o do Playwright.
  const conferencia = await medirNaPagina(
    page,
    `const campo = document.querySelector('[data-testid="input-csv"]');
     const dados = new DataTransfer();
     dados.items.add(new File([arg], 'grande.csv', { type: 'text/csv' }));
     campo.files = dados.files;
     campo.dispatchEvent(new Event('change', { bubbles: true }));`,
    `!!document.querySelector('[data-testid="botao-confirmar-importacao"]')`,
    extrato(LINHAS),
  );
  const importacao = await medirNaPagina(
    page,
    `document.querySelector('[data-testid="botao-confirmar-importacao"] .iu-btn').click();`,
    `!!document.querySelector('.tabela-transacoes tbody tr')`,
  );
  console.log(`      conferência ${Math.round(conferencia)} ms + importação ${Math.round(importacao)} ms`);
  tempo('importar', conferencia + importacao, LIMITE_ABRIR);

  const inicioRecarga = Date.now();
  await page.reload();
  await page.waitForSelector('.tabela-transacoes tbody tr');
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve))));
  tempo('recarregar', Date.now() - inicioRecarga, LIMITE_ABRIR);

  const buscar = (texto) =>
    medirNaPagina(
      page,
      `window.__antes = document.querySelector('[data-testid="filtros-resumo"]').textContent;
       const campo = document.querySelector('[data-testid="filtro-busca"]');
       campo.value = arg; campo.dispatchEvent(new Event('input', { bubbles: true }));`,
      `document.querySelector('[data-testid="filtros-resumo"]').textContent !== window.__antes`,
      texto,
    );
  tempo('buscar', await buscar('mercado'), LIMITE_FILTRAR);
  tempo('limpar a busca', await buscar(''), LIMITE_FILTRAR);
  const marcar = `window.__antes = document.querySelector('[data-testid="filtros-resumo"]').textContent;
    document.querySelector('[data-testid="filtro-categoria-Transporte"] md-checkbox').click();`;
  const mudou = `document.querySelector('[data-testid="filtros-resumo"]').textContent !== window.__antes`;
  await page.evaluate(() => { document.querySelector('[data-testid="mais-filtros"]').open = true; });
  tempo('filtrar por categoria', await medirNaPagina(page, marcar, mudou), LIMITE_FILTRAR);
  tempo('tirar o filtro', await medirNaPagina(page, marcar, mudou), LIMITE_FILTRAR);

  if (!SO_MEDIR) await conferirListaInteira(page);
  conferir('nenhum erro na página', erros.length === 0, erros.join(' | '));
} finally {
  await browser.close();
  server.close();
}
console.log(falhas ? `\n${falhas} FALHA(S)` : '\nTudo certo');
process.exit(falhas ? 1 : 0);

async function conferirListaInteira(page) {
  const noTopo = () => page.evaluate(() => document.activeElement?.closest('tr')?.getAttribute('aria-rowindex'));
  const seletores = () => page.locator('.tabela-transacoes md-outlined-select').count();
  const naTela = await page.locator('.tabela-transacoes tbody tr').count();
  conferir('a tabela desenha só uma página', naTela < 200, naTela);
  conferir('nenhum seletor de categoria antes de editar', (await seletores()) === 0, await seletores());
  conferir('o leitor de tela sabe o tamanho da lista inteira', (await page.getAttribute('.tabela-transacoes', 'aria-rowcount')) === String(LINHAS + 1));

  await page.locator('.tabela-transacoes tbody tr').first().focus();
  await page.keyboard.press('End');
  await page.waitForFunction((ultima) => document.activeElement?.closest('tr')?.getAttribute('aria-rowindex') === ultima, String(LINHAS + 1), { timeout: 5000 }).catch(() => {});
  conferir('End leva à última transação da lista', (await noTopo()) === String(LINHAS + 1), await noTopo());
  await page.keyboard.press('Home');
  await page.waitForFunction(() => document.activeElement?.closest('tr')?.getAttribute('aria-rowindex') === '2', null, { timeout: 5000 }).catch(() => {});
  conferir('Home volta à primeira', (await noTopo()) === '2', await noTopo());
  for (let i = 0; i < naTela; i += 1) await page.keyboard.press('ArrowDown');
  await page.waitForFunction((linha) => document.activeElement?.closest('tr')?.getAttribute('aria-rowindex') === linha, String(naTela + 2), { timeout: 5000 }).catch(() => {});
  conferir('a seta para baixo passa para a página seguinte', (await noTopo()) === String(naTela + 2), await noTopo());

  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelector('.tabela-transacoes md-outlined-select')?.open === true, null, { timeout: 5000 }).catch(() => {});
  conferir('Enter abre o seletor só na linha em edição', (await seletores()) === 1, await seletores());
  await page.keyboard.press('Escape');

  await page.click('[data-testid="pagina-ultima"] md-icon-button');
  const focado = () => page.evaluate(() => document.activeElement?.closest('iu-icon-button')?.dataset.testid);
  await page.waitForFunction(() => document.activeElement?.closest('iu-icon-button')?.dataset.testid === 'pagina-anterior', null, { timeout: 5000 }).catch(() => {});
  conferir('na última página, o foco passa para o botão que continua valendo', (await focado()) === 'pagina-anterior', await focado());

  const [download] = await Promise.all([page.waitForEvent('download'), page.click('[data-testid="botao-exportar-csv"]')]);
  const linhas = readFileSync(await download.path(), 'utf8').trim().split('\n').length;
  conferir('o CSV leva todas as linhas', linhas === LINHAS + 1, linhas);
}
