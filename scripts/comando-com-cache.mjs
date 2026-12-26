// Evita repetir, dentro de UMA bateria de evals, o mesmo lint, a mesma suíte de
// testes, o mesmo build e a mesma geração de prints sobre o mesmo código.
// `run-evals.mjs` põe na frente do PATH três atalhos (`npm`, `npx` e `node`)
// que chamam este script; fora da bateria nada muda.
//
// Só reaproveita quando TUDO é igual: comando (`npm test` e `npx ng test` contam
// como um só, porque o package.json diz que são), lugar, variáveis relevantes e o
// conteúdo de cada arquivo que entra no resultado. Um eval que altera o código
// de propósito (mutação) muda a chave e roda de verdade. O que o comando gera
// (`dist` do build, imagens dos prints) fica guardado junto e é devolvido como
// saiu. Falha volta como falha: o mesmo código quebrado não é testado vinte
// vezes para dar o mesmo vermelho. Dois evals que pedem a mesma coisa ao mesmo
// tempo não rodam duas vezes: o segundo espera o primeiro.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  chmodSync, copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync,
  rmSync, writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PROJETO = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const CODIGO = [
  'src', 'public', 'package.json', 'package-lock.json', 'angular.json', 'ngsw-config.json',
  'tsconfig.json', 'tsconfig.app.json', 'tsconfig.spec.json',
];
const VARIAVEIS = ['CI', 'NG_M3_ROOT', 'NODE_OPTIONS', 'NODE_ENV', 'PW_PLAYWRIGHT', 'PW_EXECUTABLE', 'PW_CHROME', 'FFMPEG_PATH'];
const TESTES = new Set(['npm test', 'npm test -- --watch=false', 'npx ng test --watch=false']);
const BUILDS = new Set(['npm run build', 'npx ng build']);
const DIST = path.join('dist', 'categorizador-transacoes');
// Os três primeiros só geram prints. Os outros são testes que também geram: só são reaproveitados quando quem
// chama quer os prints (define SCREENSHOTS_OUT_DIR). Como teste, cada rodada deles é de verdade.
const PRINTS = new Set(['capture-screenshots', 'capture-fluxo-completo', 'capture-screenshots-tema'].map((n) => `node scripts/${n}.mjs`));
const TESTES_COM_PRINTS = new Set(
  ['e2e-ajuda-atalhos', 'e2e-meta-categoria', 'e2e-comparativo-mes-anterior'].map((n) => `node scripts/${n}.mjs`),
);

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
    for (const filho of filhos) if (filho !== '__pycache__') visitar(path.join(relativo, filho));
  };
  for (const entrada of entradas) visitar(entrada);
  return hash.digest('hex');
}

/** Cria os atalhos e devolve as variáveis de ambiente da bateria. */
export function ativarCache() {
  const pasta = mkdtempSync(path.join(os.tmpdir(), 'evals-cache-'));
  const este = fileURLToPath(import.meta.url);
  mkdirSync(path.join(pasta, 'esperando'));
  const cache = (nome, real) => `exec "${process.execPath}" "${este}" "${pasta}" "${nome}" "${real}" "$@"`;
  for (const nome of ['npm', 'npx', 'node']) {
    const real = spawnSync('which', [nome], { encoding: 'utf8' }).stdout.trim();
    const corpo =
      nome === 'node' ? `case "$1" in scripts/capture-*|scripts/e2e-*) ${cache(nome, real)};; esac\nexec "${real}" "$@"` : cache(nome, real);
    const atalho = path.join(pasta, nome);
    writeFileSync(atalho, `#!/bin/sh\n${corpo}\n`);
    chmodSync(atalho, 0o755);
  }
  return {
    env: { PATH: `${pasta}${path.delimiter}${process.env.PATH}` },
    /** A suíte de testes já rodou: quem pedir de novo, com o mesmo código, não espera. */
    testesProntos: () => existsSync(path.join(pasta, 'testes-prontos')),
    /** Quantos comandos estão parados esperando outro igual terminar. */
    esperando: () => readdirSync(path.join(pasta, 'esperando')).filter((pid) => vivo(Number(pid))).length,
    /** Apaga a pasta da bateria e devolve quantas vezes algo foi reaproveitado e o que rodou de verdade. */
    encerrar: () => {
      const ler = (nome) => {
        const registro = path.join(pasta, nome);
        return existsSync(registro) ? readFileSync(registro, 'utf8').split('\n').filter(Boolean) : [];
      };
      const resumo = { reaproveitados: ler('reaproveitados.txt').length, executados: ler('executados.txt') };
      rmSync(pasta, { recursive: true, force: true });
      return resumo;
    },
  };
}

/** O que o comando lê e a pasta que ele gera, ou null se não é para reaproveitar. */
function descrever(comando) {
  if (comando === 'npm run lint') return { entradas: [...CODIGO, 'scripts', 'eslint.config.js'] };
  if (TESTES.has(comando)) return { entradas: CODIGO };
  if (BUILDS.has(comando)) return { entradas: CODIGO, gera: DIST };
  const pedida = process.env.SCREENSHOTS_OUT_DIR;
  if (!process.env.SCREENSHOTS_IDIOMA && (PRINTS.has(comando) || (pedida && TESTES_COM_PRINTS.has(comando)))) {
    return { entradas: [...CODIGO, 'scripts'], prints: pedida ? path.resolve(pedida) : path.join(process.cwd(), 'docs', 'screenshots') };
  }
  return null;
}

/** `npm test` e `npx ng test` são a mesma execução enquanto o package.json disser isso; idem para o build. */
function mesmoQue(comando, cwd) {
  if (!TESTES.has(comando) && !BUILDS.has(comando)) return comando;
  const { scripts } = JSON.parse(readFileSync(path.join(cwd, 'package.json'), 'utf8'));
  if (TESTES.has(comando) && scripts.test === 'ng test') return 'ng test';
  if (BUILDS.has(comando) && scripts.build === 'ng build') return 'ng build';
  return comando;
}

/**
 * Onde o comando roda. Lint, testes e prints só leem o código e os pacotes, então valem para qualquer pasta com o
 * mesmo código E os mesmos pacotes: o `.package-lock.json` que o npm grava em node_modules lista cada um dos que
 * estão ali. O build do projeto não serve para as cópias limpas dele (as que provam que um clone novo instala e
 * funciona): a primeira cópia sempre compila de verdade, e a segunda aproveita dela.
 */
function lugar(cwd, valeEmQualquerPasta) {
  const instalados = path.join('node_modules', '.package-lock.json');
  if (!existsSync(path.join(cwd, instalados)) || (cwd === PROJETO && !valeEmQualquerPasta)) return cwd;
  return `${valeEmQualquerPasta ? 'qualquer pasta' : 'cópia'} com ${hashDe(cwd, [instalados])}`;
}

const vivo = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

/** Roda `acao` sem que outro processo da bateria rode a mesma `trava` junto. Enquanto espera, avisa em `espera`. */
function comTrava(trava, espera, acao) {
  mkdirSync(path.dirname(trava), { recursive: true });
  for (;;) {
    try {
      writeFileSync(trava, String(process.pid), { flag: 'wx' });
      rmSync(espera, { force: true });
      break;
    } catch (erro) {
      if (erro.code !== 'EEXIST') throw erro;
      let dono = '';
      try {
        dono = readFileSync(trava, 'utf8');
      } catch {
        continue; // liberada entre as duas chamadas
      }
      if (dono && !vivo(Number(dono))) rmSync(trava, { force: true });
      else if (!existsSync(espera)) writeFileSync(espera, '');
      else Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
    }
  }
  try {
    return acao();
  } finally {
    rmSync(trava, { force: true });
  }
}

/** Copia cada print com troca atômica: quem estiver lendo a pasta nunca vê um arquivo pela metade. */
function entregarPrints(origem, destino) {
  mkdirSync(destino, { recursive: true });
  for (const nome of readdirSync(origem)) {
    const parcial = path.join(destino, `.${nome}.${process.pid}`);
    copyFileSync(path.join(origem, nome), parcial);
    renameSync(parcial, path.join(destino, nome));
  }
}

function executar([pasta, nome, real, ...args]) {
  const comando = [nome, ...args].join(' ');
  const tarefa = descrever(comando);
  if (!tarefa) return spawnSync(real, args, { stdio: 'inherit' }).status ?? 1;

  const cwd = process.cwd();
  const codigo = () => hashDe(cwd, tarefa.entradas);
  const ambiente = VARIAVEIS.map((v) => `${v}=${process.env[v] ?? ''}`).join('\0');
  const chaveDe = (hash) => createHash('sha256').update([mesmoQue(comando, cwd), lugar(cwd, !tarefa.gera), ambiente, hash].join('\0')).digest('hex');
  const chave = chaveDe(codigo());
  const trava = (nome) => path.join(pasta, 'travas', createHash('sha256').update(nome).digest('hex'));
  const espera = path.join(pasta, 'esperando', String(process.pid));
  const rodar = () => comTrava(trava(chave), espera, () => {
    const antes = codigo();
    const guardado = path.join(pasta, 'resultados', chaveDe(antes));
    const gerado = path.join(guardado, 'gerado');
    const saida = path.join(guardado, 'saida.json');
    if (existsSync(saida)) {
      const { status, stdout, stderr } = JSON.parse(readFileSync(saida, 'utf8'));
      if (status === 0 && tarefa.gera && hashDe(cwd, [tarefa.gera]) !== hashDe(gerado, [tarefa.gera])) {
        rmSync(path.join(cwd, tarefa.gera), { recursive: true, force: true });
        cpSync(path.join(gerado, tarefa.gera), path.join(cwd, tarefa.gera), { recursive: true });
      }
      if (status === 0 && tarefa.prints) entregarPrints(gerado, tarefa.prints);
      process.stdout.write(stdout);
      process.stderr.write(stderr);
      writeFileSync(path.join(pasta, 'reaproveitados.txt'), `${comando}\n`, { flag: 'a' });
      return status;
    }

    rmSync(guardado, { recursive: true, force: true });
    mkdirSync(gerado, { recursive: true });
    const inicio = Date.now();
    const r = spawnSync(real, args, {
      encoding: 'utf8',
      maxBuffer: 256 * 1024 * 1024,
      stdio: ['inherit', 'pipe', 'pipe'],
      env: tarefa.prints ? { ...process.env, SCREENSHOTS_OUT_DIR: gerado } : process.env,
    });
    const duracao = ((Date.now() - inicio) / 1000).toFixed(1);
    writeFileSync(path.join(pasta, 'executados.txt'), `${duracao}s ${comando}${cwd === PROJETO ? '' : ' (cópia)'}\n`, { flag: 'a' });
    process.stdout.write(r.stdout ?? '');
    process.stderr.write(r.stderr ?? '');
    if (TESTES.has(comando)) writeFileSync(path.join(pasta, 'testes-prontos'), '');
    if (r.status === null) return 1; // interrompido: não diz nada sobre o código
    if (r.status === 0 && tarefa.prints) entregarPrints(gerado, tarefa.prints);
    // Se o código mudou durante a execução, o resultado não vale para nenhuma chave.
    if (codigo() === antes) {
      if (r.status === 0 && tarefa.gera) cpSync(path.join(cwd, tarefa.gera), path.join(gerado, tarefa.gera), { recursive: true });
      writeFileSync(saida, JSON.stringify({ status: r.status, stdout: r.stdout, stderr: r.stderr }));
    }
    return r.status;
  });
  // Builds diferentes da mesma pasta também esperam um pelo outro: escrevem no mesmo `dist`.
  return tarefa.gera ? comTrava(trava(`${cwd}\0build`), espera, rodar) : rodar();
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = executar(process.argv.slice(2));
}
