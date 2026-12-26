// Varredura de acessibilidade (axe-core, WCAG 2.1 A e AA) na tela vazia e na tela com transações.
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { portaCompartilhada, subirServidorCompartilhado, secoesProntas } from './e2e-shared-server.mjs';
import { abrirNavegador } from './navegador.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const AXE = createRequire(import.meta.url).resolve('axe-core');

// Dentro da bateria usa o servidor dela; sozinho, sobe e derruba o próprio.
const proprio = portaCompartilhada() ? null : await subirServidorCompartilhado(root);
const port = portaCompartilhada() ?? proprio.port;
let falhas = 0;
try {
  const browser = await abrirNavegador();
  try {
    const page = await browser.newPage({ locale: 'pt-BR', viewport: { width: 1280, height: 900 } });
    await page.addInitScript(() => localStorage.setItem('categorizador-transacoes:ajuda-vista', '1'));
    const varrer = async (tela) => {
      await secoesProntas(page);
      await page.addScriptTag({ path: AXE });
      const violacoes = await page.evaluate(async () => {
        const { violations } = await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } });
        return violations.map((v) => `${v.id}: ${v.nodes[0].target.join(' ')}`);
      });
      falhas += violacoes.length;
      console.log(`[${violacoes.length ? 'FALHOU' : 'OK'}] axe sem violação: ${tela}${violacoes.length ? ` -- ${violacoes.join(' | ')}` : ''}`);
    };
    await page.goto(`http://localhost:${port}`);
    await page.waitForSelector('iu-list-item');
    await varrer('tela vazia');
    await page.setInputFiles('[data-testid="input-csv"]', path.join(root, 'fixtures', 'extrato-de-um-mes.csv'));
    await page.click('[data-testid="botao-confirmar-importacao"]');
    await page.waitForSelector('.painel-tabela table');
    await page.click('[data-testid="painel-grafico-categorias"] summary');
    await page.waitForSelector('[data-testid="tabela-resumo-mes-categoria"]', { state: 'visible' });
    await varrer('com transações');
    // Com o menu aberto, a lista de opções também precisa ser uma lista de opções para o leitor de tela.
    await page.locator('.botao-categoria').first().click();
    for (const [nome, seletor] of [['categoria da linha', '.celula-categoria'], ['mês', '[data-testid="filtro-mes"]']]) {
      const campo = page.locator(`${seletor} md-outlined-select`);
      if (!(await campo.evaluate((el) => el.open))) await campo.click();
      await page.waitForFunction((el) => el.open, await campo.elementHandle());
      await page.waitForTimeout(700); // a animação de abertura esconde as opções por um instante
      await varrer(`seletor aberto: ${nome}`);
      await page.keyboard.press('ArrowDown');
      const naOpcao = await page.evaluate(() => document.activeElement?.localName === 'md-select-option');
      falhas += naOpcao ? 0 : 1;
      console.log(`[${naOpcao ? 'OK' : 'FALHOU'}] as setas andam pelas opções: ${nome}`);
      await page.keyboard.press('Escape');
      await page.waitForFunction((el) => !el.open, await campo.elementHandle());
      await page.waitForTimeout(500);
    }
  } finally {
    await browser.close();
  }
} finally {
  proprio?.derrubar();
}
process.exit(falhas ? 1 : 0);
