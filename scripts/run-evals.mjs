// Um comando roda TODOS os evals do projeto. Antes deste script,
// `npm run verificar` só cobria lint+testes+build -- um eval podia quebrar
// outro eval (ex.: e2e ou export) e isso só aparecia na revisão manual.
// Este script descobre todo `scripts/eval_*.py`, roda cada um com python3 e
// falha se QUALQUER um cair, imprimindo um placar no final.
//
// Uso: node scripts/run-evals.mjs  (chamado por `npm run evals`, que por
// sua vez entra em `npm run verificar`).
import { spawn } from 'node:child_process';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { subirServidorCompartilhado } from './e2e-shared-server.mjs';
import { ativarCache } from './comando-com-cache.mjs';

const scriptsDir = path.dirname(fileURLToPath(import.meta.url));
const root = path.dirname(scriptsDir);

// Trava de reentrância: eval_verificar_ci.py chama `npm run verificar` para
// provar que o comando de CI local sai com exit 0. Como `verificar` agora
// inclui `evals` (que roda o próprio eval_verificar_ci.py), uma chamada
// aninhada recairia em recursão infinita. Quando este script já está em
// execução mais acima na pilha, a chamada aninhada só confirma a trava e
// sai -- a chamada de topo (a real) continua rodando todos os evals.
if (process.env.EVALS_RUNNING_GUARD === '1') {
  console.log('npm run evals já está em execução mais acima na pilha -- pulando para evitar recursão (eval_verificar_ci.py chama npm run verificar).');
  process.exit(0);
}

const evals = readdirSync(scriptsDir)
  .filter((f) => f.startsWith('eval_') && f.endsWith('.py'))
  .sort();

if (evals.length === 0) {
  console.error('nenhum scripts/eval_*.py encontrado');
  process.exit(1);
}

// Marca o eval como pulado quando a saída dele traz "PULADO" (evals que
// dependem do ng-m3 só pulam com EVALS_PERMITIR_PULO=1 explícito, pra
// quem clona sem o ng-m3 ao lado -- isso NUNCA é silencioso:
// o eval aparece como PULADO em vez de OK e o placar final SEMPRE mostra
// quantos pularam, inclusive 0).
function rodarEval(nome) {
  return new Promise((resolve) => {
    const inicio = Date.now();
    const proc = spawn('python3', [path.join(scriptsDir, nome)], {
      cwd: root,
      env: { ...process.env, ...cache.env, EVALS_RUNNING_GUARD: '1' },
    });
    let saida = '';
    proc.stdout.on('data', (chunk) => {
      process.stdout.write(chunk);
      saida += chunk;
    });
    proc.stderr.on('data', (chunk) => {
      process.stderr.write(chunk);
      saida += chunk;
    });
    proc.on('close', (code) => {
      const duracaoMs = Date.now() - inicio;
      const pulado = /\bPULADO\b/.test(saida);
      resolve({ nome, ok: code === 0, duracaoMs, pulado });
    });
  });
}

// Falha tem precedência; um eval que saiu 0 mas pulou (todo ou em parte)
// nunca aparece como OK puro.
function linhaPlacar(r) {
  const estado = !r.ok ? 'FALHOU' : r.pulado ? 'PULADO' : 'OK';
  return `[${estado}] ${r.nome} (${(r.duracaoMs / 1000).toFixed(1)}s)`;
}

const resultados = [];
const inicioTotal = Date.now();

// Vários evals repetem a mesma suíte de testes e o mesmo build sem o código ter
// mudado: dentro da bateria cada um roda uma vez por versão do código.
const cache = ativarCache();

// Os e2e que dependem de
// `ng serve` (estados, fluxo-completo, acessibilidade, ajuda-atalhos,
// resumo-mensal) subiam e derrubavam o PRÓPRIO servidor a cada chamada --
// com 2 rodadas em vários desses evals, isso recompilava o Angular ~9x e
// levava a bateria inteira a ~10min. Sobe UM servidor aqui (porta
// efêmera), propaga a porta via env pros evals filhos reusarem, e derruba
// no fim -- cada e2e continua funcionando sozinho (isolado) quando essa
// env var não está presente.
console.log('\nSubindo servidor compartilhado (ng serve, porta efêmera) para a bateria...');
const servidorCompartilhado = await subirServidorCompartilhado(root);
console.log(`Servidor compartilhado no ar em http://localhost:${servidorCompartilhado.port}`);
process.env.EVALS_SHARED_SERVER_PORT = String(servidorCompartilhado.port);

try {
  for (const nome of evals) {
    console.log(`\n=== ${nome} ===`);
    const r = await rodarEval(nome);
    resultados.push(r);
    console.log(linhaPlacar(r));
  }
} finally {
  servidorCompartilhado.derrubar();
  delete process.env.EVALS_SHARED_SERVER_PORT;
  console.log(`\n${cache.encerrar()} execuções repetidas de testes/build reaproveitadas (código idêntico).`);
}

// Prova de zero-serving do servidor compartilhado: nenhum processo/porta
// vivo no fim da bateria (sucesso explícito do card, não só "não travou").
async function portaLivreDepoisDeDerrubar(port, tentativas = 10) {
  for (let i = 0; i < tentativas; i++) {
    const { stdout } = await new Promise((resolve) => {
      const proc = spawn('ss', ['-ltn']);
      let saida = '';
      proc.stdout.on('data', (c) => (saida += c));
      proc.on('close', () => resolve({ stdout: saida }));
    });
    if (!new RegExp(`:${port}\\b`).test(stdout)) return true;
    await new Promise((r) => setTimeout(r, 200));
  }
  return false;
}

const servidorCompartilhadoLiberado = await portaLivreDepoisDeDerrubar(servidorCompartilhado.port);
console.log(
  `\n[${servidorCompartilhadoLiberado ? 'OK' : 'FALHOU'}] servidor compartilhado (porta ${servidorCompartilhado.port}) livre no fim da bateria (zero-serving)`,
);

const duracaoTotalMs = Date.now() - inicioTotal;
const passou = resultados.filter((r) => r.ok).length;
const totalPulados = resultados.filter((r) => r.pulado).length;

console.log('\n=== Placar dos evals ===');
for (const r of resultados) {
  console.log(linhaPlacar(r));
}
console.log(
  `\nScore: ${passou}/${resultados.length} evals OK em ${(duracaoTotalMs / 1000).toFixed(1)}s -- ` +
    `${totalPulados} pulado(s)` +
    (totalPulados ? ' (EVALS_PERMITIR_PULO=1: evals pulados NÃO verificaram nada)' : ''),
);

process.exitCode = passou === resultados.length && servidorCompartilhadoLiberado ? 0 : 1;
