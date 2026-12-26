// Cada e2e-*.mjs subia e derrubava o PRÓPRIO `ng serve`, o que fazia a bateria completa
// (scripts/run-evals.mjs) levar ~10min -- a maior parte era recompilação
// Angular repetida 5x (e 2x disso, pois 4 evals rodam o e2e em 2 rodadas
// pra pegar flake). Agora `run-evals.mjs` sobe UM `ng serve` compartilhado
// (porta efêmera) antes do loop e seta EVALS_SHARED_SERVER_PORT no
// ambiente; cada e2e-*.mjs chamado dentro da bateria detecta isso e reusa
// a porta em vez de subir a própria -- rodado ISOLADO (sem a env var),
// continua subindo e derrubando sozinho, como antes.
import { createServer } from 'node:net';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';

export function portaCompartilhada() {
  const porta = Number(process.env.EVALS_SHARED_SERVER_PORT ?? 0);
  return porta > 0 ? porta : null;
}

export function subindoServidorProprio() {
  return portaCompartilhada() === null;
}

export function matarServidorProprio(servidor, port, spawn) {
  if (!servidor) return; // servidor compartilhado: quem sobe é run-evals.mjs, não este script
  if (servidor.pid) {
    try {
      process.kill(-servidor.pid, 'SIGKILL');
    } catch {
      servidor.kill('SIGKILL');
    }
  }
  // Rede de segurança: garante zero-serving mesmo se o grupo de processos do
  // ng serve escapar (esbuild/vite podem destacar-se do pgid do npx).
  spawn('bash', ['-c', `fuser -k ${port}/tcp 2>/dev/null || true`], { stdio: 'ignore' });
}

// Porta livre escolhida pelo SO (bind em 0, lê, fecha) -- mesma técnica já
// usada por startServer(0) em serve-dist.mjs. Janela de corrida mínima
// entre o close() e o `ng serve` pegar a porta é aceitável aqui: o pior
// caso é falhar a subida do servidor compartilhado (detectado no
// waitForServer logo depois), não um false-positivo silencioso.
export function portaLivre() {
  return new Promise((resolve, reject) => {
    const servidorSonda = createServer();
    servidorSonda.on('error', reject);
    servidorSonda.listen(0, '127.0.0.1', () => {
      const { port } = servidorSonda.address();
      servidorSonda.close(() => resolve(port));
    });
  });
}

function aguardarServidor(url, tentativas = 90) {
  return new Promise((resolve, reject) => {
    const tentar = async (restantes) => {
      try {
        const resposta = await fetch(url);
        if (resposta.ok) return resolve();
      } catch {
        // servidor ainda não está de pé
      }
      if (restantes <= 0) return reject(new Error(`timeout aguardando servidor compartilhado em ${url}`));
      await delay(1000);
      tentar(restantes - 1);
    };
    tentar(tentativas);
  });
}

// Sobe UM `ng serve` para a bateria inteira (chamado só por run-evals.mjs).
// Retorna a porta e uma função `derrubar()` que mata o grupo de processos +
// a rede de segurança do fuser -k, igual ao que cada e2e-*.mjs fazia sozinho.
export async function subirServidorCompartilhado(root) {
  const port = await portaLivre();
  const servidor = spawn('npx', ['ng', 'serve', '--port', String(port), '--no-live-reload', '--no-hmr'], {
    cwd: root,
    detached: true,
    stdio: 'ignore',
  });
  await aguardarServidor(`http://localhost:${port}`);
  return {
    port,
    derrubar() {
      matarServidorProprio(servidor, port, spawn);
    },
  };
}

// O elemento ficou visível? Espera até 10 s: o app baixa os textos do idioma antes de desenhar a tela, então
// olhar no instante em que a página "carregou" reprova à toa quando a máquina está ocupada.
export async function apareceu(page, seletor) {
  return page.locator(seletor).waitFor({ state: 'visible', timeout: 10_000 }).then(() => true, () => false);
}

// "R$ 2.054,60" (como a tela mostra) -> 2054.6. Texto sem esse formato vira NaN, e a asserção que
// compara o número falha.
export function lerReais(texto) {
  const partes = /(-?)R\$\s*([\d.]+),(\d{2})/.exec(texto);
  return partes ? Number(`${partes[1]}${partes[2].replace(/\./g, '')}.${partes[3]}`) : NaN;
}

// Abre um bloco recolhido (<details>) pelo resumo dele, como a pessoa faz; se já estiver aberto, nada muda.
export async function abrirRecolhido(page, testid) {
  const bloco = page.locator(`[data-testid="${testid}"]`);
  if (!(await bloco.evaluate((el) => el.open))) {
    await bloco.locator('> summary').click();
  }
}
