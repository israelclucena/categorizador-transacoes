// Detalhes que só aparecem num navegador de verdade, sobre o build de produção: tamanho dos alvos de toque, o link
// "Pular para as transações" (some com o mouse, aparece com o teclado) e Ctrl+Z depois de desfazer a única
// importação. Dados inventados.
//   node scripts/e2e-detalhes-da-tela.mjs
import { startServer } from './serve-dist.mjs';
import { abrirNavegador } from './navegador.mjs';

const id = (testid) => `[data-testid="${testid}"]`;
const CSV = 'data,descricao,valor\n2026-01-05,Mercado Exemplo,-100.00\n2026-01-06,Cinema Exemplo,-40.00';

let falhas = 0;
function assert(nome, ok, detalhe = '') {
  if (!ok) falhas += 1;
  console.log(`[${ok ? 'OK' : 'FALHOU'}] ${nome}${ok ? '' : ` -- ${detalhe}`}`);
}

const { server, port } = await startServer(0);
const browser = await abrirNavegador();
try {
  for (const largura of [360, 1280]) {
    const context = await browser.newContext({ locale: 'pt-BR', viewport: { width: largura, height: 800 } });
    const page = await context.newPage();
    await page.addInitScript(() => localStorage.setItem('categorizador-transacoes:ajuda-vista', '1'));
    await page.goto(`http://127.0.0.1:${port}/`);
    await page.setInputFiles(id('input-csv'), { name: 'extrato.csv', mimeType: 'text/csv', buffer: Buffer.from(CSV) });
    await page.click(`${id('botao-confirmar-importacao')} .iu-btn`);
    await page.waitForSelector('.tabela-transacoes');
    await page.waitForTimeout(300);

    const linkNaTela = () => page.locator(id('link-pular-tabela')).evaluate((el) => el.getBoundingClientRect().bottom > 0);
    assert(`${largura}px: depois de importar com o mouse, "Pular para as transações" não cobre a tela`, !(await linkNaTela()));
    await page.reload();
    await page.waitForSelector('.tabela-transacoes');
    await page.keyboard.press('Tab');
    await page.waitForTimeout(300);
    assert(`${largura}px: com Tab, o link aparece`, await linkNaTela());

    await page.evaluate(() => document.querySelectorAll('details').forEach((bloco) => (bloco.open = true)));
    await page.locator('.botao-categoria').first().click();
    await page.waitForSelector('.celula-categoria md-outlined-select');
    await page.keyboard.press('Escape');
    const baixos = await page.evaluate(() => {
      const alvos = '.seletor-idioma button, .botao-arquivo, input:not([type="file"]):not([type="radio"]), md-outlined-select, .botao-categoria, .iu-btn--sm, .link-exemplo';
      return [...document.querySelectorAll(alvos)]
        .filter((el) => el.checkVisibility())
        .map((el) => ({ nome: el.closest('[data-testid]')?.dataset.testid ?? el.className, caixa: el.getBoundingClientRect() }))
        .filter(({ caixa }) => caixa.height < 43.5 || caixa.width < 43.5)
        .map(({ nome, caixa }) => `${nome}: ${Math.round(caixa.width)}x${Math.round(caixa.height)}`);
    });
    assert(`${largura}px: idioma, Importar, campos, seletores, botões e link do CSV têm pelo menos 44 px`, baixos.length === 0, baixos.join(', '));
    const sobra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert(`${largura}px: nada passa da largura da tela`, sobra <= 0, `${sobra}px`);

    await page.locator('[data-testid^="desfazer-importacao-"] .iu-btn').click();
    await page.waitForSelector(id('estado-vazio'));
    await page.keyboard.press('Control+z');
    const voltou = await page.waitForSelector('.tabela-transacoes', { timeout: 5000 }).then(() => true, () => false);
    assert(`${largura}px: Ctrl+Z traz de volta a única importação desfeita`, voltou);
    await context.close();
  }
} finally {
  await browser.close();
  server.close();
}
console.log(falhas ? `\n${falhas} FALHA(S)` : '\nTudo certo');
process.exit(falhas ? 1 : 0);
