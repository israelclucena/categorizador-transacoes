// Abre o Chromium dos testes de tela com o Playwright deste projeto (package.json). Na primeira vez:
//   npx playwright install chromium
// PW_EXECUTABLE aponta para outro Chrome/Chromium já instalado.
import { existsSync } from 'node:fs';
import { chromium, devices } from 'playwright';

export { chromium, devices };

export async function abrirNavegador(opcoes = {}) {
  const executablePath = process.env.PW_EXECUTABLE || chromium.executablePath();
  if (!existsSync(executablePath)) {
    throw new Error(`Navegador não encontrado em ${executablePath}. Rode "npx playwright install chromium" ou defina PW_EXECUTABLE.`);
  }
  return chromium.launch({ executablePath, args: ['--no-sandbox'], ...opcoes });
}
