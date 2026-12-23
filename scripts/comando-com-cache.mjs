// Evita repetir, dentro de UMA bateria de evals, a mesma suíte de testes e o
// mesmo build sobre o mesmo código. `run-evals.mjs` põe na frente do PATH dois
// atalhos (`npm` e `npx`) que chamam este script; fora da bateria nada muda.
//
// Só reaproveita quando TUDO é igual: comando, pasta, variáveis relevantes e o
// conteúdo de cada arquivo que entra no resultado. Um eval que altera o código
// de propósito (mutação) muda a chave e roda de verdade. Build só é
// reaproveitado se a pasta `dist` ainda for exatamente a que ele gerou.
// Falha nunca é guardada.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync, chmodSync, rmSync, mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const TESTES = new Set(['npm test', 'npm test -- --watch=false', 'npx ng test --watch=false']);
const BUILDS = new Set(['npm run build', 'npx ng build']);
const ENTRADAS = [
  'src', 'public', 'package.json', 'package-lock.json', 'angular.json', 'ngsw-config.json',
  'tsconfig.json', 'tsconfig.app.json', 'tsconfig.spec.json',
];
const VARIAVEIS = ['CI', 'NG_M3_ROOT', 'NODE_OPTIONS', 'NODE_ENV'];

export function hashDe(pasta, entradas) {
  const hash = createHash('sha256');
  const visitar = (relativo) => {
    const alvo = path.join(pasta, relativo);
    if (!existsSync(alvo)) {
      hash.update(`ausente:${relativo}\0`);
      return;
    }
    let filhos;
    try {
      filhos = readdirSync(alvo).sort();
    } catch {
      hash.update(`arquivo:${relativo}\0`).update(readFileSync(alvo)).update('\0');
      return;
    }
    for (const filho of filhos) visitar(path.join(relativo, filho));
  };
  for (const entrada of entradas) visitar(entrada);
  return hash.digest('hex');
}

/** Cria os atalhos `npm` e `npx` e devolve as variáveis de ambiente da bateria. */
export function ativarCache() {
  const pasta = mkdtempSync(path.join(os.tmpdir(), 'evals-cache-'));
  const este = fileURLToPath(import.meta.url);
  for (const nome of ['npm', 'npx']) {
    const real = spawnSync('which', [nome], { encoding: 'utf8' }).stdout.trim();
    const atalho = path.join(pasta, nome);
    writeFileSync(atalho, `#!/bin/sh\nexec "${process.execPath}" "${este}" "${pasta}" "${nome}" "${real}" "$@"\n`);
    chmodSync(atalho, 0o755);
  }
  return {
    env: { PATH: `${pasta}${path.delimiter}${process.env.PATH}` },
    encerrar: () => {
      const registro = path.join(pasta, 'reaproveitados.txt');
      const total = existsSync(registro) ? readFileSync(registro, 'utf8').split('\n').filter(Boolean).length : 0;
      rmSync(pasta, { recursive: true, force: true });
      return total;
    },
  };
}

function executar([pasta, nome, real, ...args]) {
  const comando = [nome, ...args].join(' ');
  const ehBuild = BUILDS.has(comando);
  if (!ehBuild && !TESTES.has(comando)) {
    return spawnSync(real, args, { stdio: 'inherit' }).status ?? 1;
  }
  const cwd = process.cwd();
  const ambiente = VARIAVEIS.map((v) => `${v}=${process.env[v] ?? ''}`).join('\0');
  const chaveAntes = hashDe(cwd, ENTRADAS);
  const chave = createHash('sha256').update([comando, cwd, ambiente, chaveAntes].join('\0')).digest('hex');
  const arquivo = path.join(pasta, 'resultados', `${chave}.json`);
  if (existsSync(arquivo)) {
    const guardado = JSON.parse(readFileSync(arquivo, 'utf8'));
    if (!ehBuild || (existsSync(path.join(cwd, 'dist')) && hashDe(cwd, ['dist']) === guardado.dist)) {
      process.stdout.write(guardado.stdout);
      process.stderr.write(guardado.stderr);
      writeFileSync(path.join(pasta, 'reaproveitados.txt'), `${comando}\n`, { flag: 'a' });
      return 0;
    }
  }
  const r = spawnSync(real, args, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['inherit', 'pipe', 'pipe'] });
  process.stdout.write(r.stdout ?? '');
  process.stderr.write(r.stderr ?? '');
  // O código mudou durante a execução: o resultado não vale para nenhuma chave.
  if (r.status === 0 && hashDe(cwd, ENTRADAS) === chaveAntes) {
    mkdirSync(path.dirname(arquivo), { recursive: true });
    writeFileSync(arquivo, JSON.stringify({ stdout: r.stdout, stderr: r.stderr, dist: ehBuild ? hashDe(cwd, ['dist']) : null }));
  }
  return r.status ?? 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = executar(process.argv.slice(2));
}
