// Um comando roda TODOS os evals do projeto. Antes deste script,
// `npm run verificar` só cobria lint+testes+build -- um eval podia quebrar
// outro eval (ex.: e2e ou export) e isso só aparecia na revisão manual.
// Este script descobre todo `scripts/eval_*.py`, roda cada um com python3 e
// falha se QUALQUER um cair, imprimindo um placar no final.
//
// Roda vários evals ao mesmo tempo (até EVALS_PARALELOS, padrão 4), mas nunca
// dois que mexem na mesma coisa -- ver USO. A saída de cada eval sai inteira,
// quando ele termina.
//
// Uso: node scripts/run-evals.mjs  (chamado por `npm run evals`, que por
// sua vez entra em `npm run verificar`).
import { spawn } from 'node:child_process';
import { readdirSync } from 'node:fs';
import os from 'node:os';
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

// O que cada eval usa além de ler o código. Dois evals rodam juntos se, em tudo
// o que têm em comum, estão no mesmo modo e esse modo não é 'sozinho'.
//   dist    build de produção na pasta do projeto ('sozinho' apaga ou troca)
//   prints  docs/screenshots ('grava' regenera; 'compara' lê a pasta)
//   projeto arquivos do projeto ('sozinho' tira um arquivo por um instante
//           para provar que a conferência acusa; 'le' percorre a árvore)
//   copia   instala e testa uma cópia limpa ('sozinho': a segunda aproveita os
//           testes e o build da primeira, se os pacotes instalados são iguais)
//   testes  pede a suíte de testes. Ela roda uma vez, na cópia limpa do primeiro
//           eval da fila ('sozinho'), e vale para os outros se o código e os
//           pacotes são os mesmos, assim que ela termina. Quem só pede a suíte no fim não precisa
//           declarar: enquanto ela não sai, vai fazendo o resto.
// Eval novo que ainda não está na tabela roda sem mais ninguém (SOZINHO).
const SOZINHO = 'sozinho';
const NAVEGADOR = {};
const USO = {
  'eval_acessibilidade_teclado.py': NAVEGADOR,
  'eval_ajuda_atalhos.py': { testes: 'usa', dist: 'usa', prints: 'grava' },
  'eval_avisar_transacao_repetida.py': NAVEGADOR,
  'eval_backup_restaurar_dados.py': { testes: 'usa' },
  'eval_build_estatico_demo.py': { testes: 'usa', dist: 'sozinho' },
  'eval_build_pages.py': { dist: 'sozinho' },
  'eval_categorias_personalizadas.py': { dist: 'usa' },
  'eval_comparativo_mes_anterior.py': { testes: 'usa', prints: 'grava' },
  'eval_conferencia_final.py': { projeto: 'sozinho' },
  'eval_contraste_aa.py': NAVEGADOR,
  'eval_copia_exportacao.py': { projeto: 'le', prints: 'compara', copia: 'sozinho', testes: 'sozinho' },
  'eval_dados_exemplo.py': { prints: 'grava' },
  'eval_desfazer_apos_importar.py': NAVEGADOR,
  'eval_desfazer_correcao.py': NAVEGADOR,
  'eval_dividir_transacao.py': { testes: 'usa', dist: 'usa' },
  'eval_duas_abas.py': NAVEGADOR,
  'eval_e2e_fluxo_completo.py': NAVEGADOR,
  'eval_estados_vazio_erro_carregando.py': { testes: 'usa', dist: 'usa', prints: 'grava' },
  'eval_etiquetas_nota.py': { testes: 'usa' },
  'eval_evolucao_meses.py': { testes: 'usa', dist: 'usa', prints: 'grava' },
  'eval_export_resumo.py': { testes: 'usa', dist: 'usa', prints: 'grava' },
  'eval_filtro_busca_teclado.py': NAVEGADOR,
  'eval_historico_importacoes.py': NAVEGADOR,
  'eval_idioma.py': { dist: 'usa', projeto: 'le' },
  'eval_importar_csv_formatos.py': { testes: 'usa' },
  'eval_importar_formatos_extrato.py': NAVEGADOR,
  'eval_importar_lote.py': NAVEGADOR,
  'eval_importar_ofx.py': NAVEGADOR,
  'eval_instalar_como_app.py': { testes: 'usa', dist: 'sozinho' },
  'eval_linhas_ignoradas.py': { testes: 'usa' },
  'eval_meta_categoria.py': { testes: 'usa', prints: 'grava' },
  'eval_navegacao_linhas_teclado.py': NAVEGADOR,
  'eval_oferta_regra.py': { testes: 'usa' },
  'eval_orcamento_mes.py': { testes: 'usa' },
  'eval_pacote_inicial.py': { dist: 'usa' },
  'eval_pagina_apresentacao.py': { prints: 'compara' },
  'eval_persistencia_local.py': { testes: 'usa', dist: 'usa' },
  'eval_pre_publicacao.py': { dist: 'usa', prints: 'compara', projeto: 'le' },
  'eval_readme_fluxo_sequencia.py': { prints: 'compara' },
  'eval_reaproveitamento_da_bateria.py': NAVEGADOR,
  'eval_readme_portfolio.py': { projeto: 'le', copia: 'sozinho' },
  'eval_recorrentes.py': NAVEGADOR,
  'eval_regras_editar_apagar_desfazer.py': { testes: 'usa' },
  'eval_regras_salvar_carregar_arquivo.py': { testes: 'usa' },
  'eval_resumo_ano.py': { dist: 'usa' },
  'eval_resumo_categoria_tela.py': { testes: 'usa', prints: 'grava' },
  'eval_resumo_mensal_impressao.py': { testes: 'usa', dist: 'usa', prints: 'grava' },
  'eval_screenshot_diff.py': NAVEGADOR,
  'eval_tema_claro_escuro.py': { testes: 'usa' },
  'eval_usa_ng_m3_de_verdade.py': { testes: 'usa', dist: 'usa', prints: 'compara', projeto: 'le' },
  'eval_verificar_ci.py': { testes: 'usa', dist: 'usa' },
};

function podemRodarJuntos(a, b) {
  const [usoA, usoB] = [USO[a] ?? SOZINHO, USO[b] ?? SOZINHO];
  if (usoA === SOZINHO || usoB === SOZINHO) return false;
  return Object.keys(usoA).every(
    (x) => !(x in usoB) || (usoA[x] === usoB[x] && usoA[x] !== 'sozinho') || (x === 'testes' && cache.testesProntos()),
  );
}

// Preparo: lint e build do código atual, uma vez, enquanto os evals que só abrem
// o navegador já andam. Quem precisa do resultado espera por ele. Se
// falhar, cada eval que depende disso recebe a mesma falha e reprova.
const PREPARO = 'preparo (lint e build)';
USO[PREPARO] = { dist: 'sozinho' };

// Os mais demorados saem primeiro, para nenhum sobrar rodando sozinho no fim.
const PRIMEIRO = [
  'eval_copia_exportacao.py', 'eval_navegacao_linhas_teclado.py', 'eval_idioma.py', 'eval_resumo_ano.py', 'eval_pre_publicacao.py', 'eval_usa_ng_m3_de_verdade.py',
  'eval_readme_fluxo_sequencia.py', 'eval_pagina_apresentacao.py', 'eval_readme_portfolio.py',
];

const PARALELOS = Math.max(1, Number(process.env.EVALS_PARALELOS) || Math.min(4, os.cpus().length - 2));

/**
 * Quem regenera docs/screenshots espera todos os que comparam essa pasta com a tela atual. Na ordem inversa o print
 * antigo já teria sido trocado pelo novo, e a comparação daria sempre igual.
 */
const cedoDemais = (nome, pendentes) => USO[nome]?.prints === 'grava' && pendentes.some((outro) => USO[outro]?.prints === 'compara');

/**
 * Roda todos, começando pelo primeiro da fila que combina com os que já estão no ar. Quem está só esperando um
 * comando de outro eval terminar não gasta máquina, então não ocupa vaga.
 */
async function rodarTodos(fila) {
  const pendentes = [PREPARO, ...PRIMEIRO.filter((nome) => fila.includes(nome)), ...fila.filter((nome) => !PRIMEIRO.includes(nome))];
  const noAr = new Map();
  while (pendentes.length || noAr.size) {
    for (let i = 0; i < pendentes.length && noAr.size - cache.esperando() < PARALELOS; ) {
      const nome = pendentes[i];
      if (!cedoDemais(nome, pendentes) && [...noAr.keys()].every((outro) => podemRodarJuntos(nome, outro))) {
        pendentes.splice(i, 1);
        noAr.set(nome, nome === PREPARO ? rodar(nome, 'sh', ['-c', 'npm run lint && npm run build']) : rodar(nome, 'python3', [path.join(scriptsDir, nome)]));
      } else i++;
    }
    const r = await Promise.race([...noAr.values(), pausa(500)]);
    if (!r) continue;
    noAr.delete(r.nome);
    if (r.nome === PREPARO) {
      console.log(`\n=== ${r.nome} ===\n${r.ok ? '' : r.saida}[${r.ok ? 'OK' : 'FALHOU'}] ${r.nome} (${(r.duracaoMs / 1000).toFixed(1)}s)`);
      continue;
    }
    resultados.push(r);
    console.log(`\n=== ${r.nome} ===\n${r.saida}${linhaPlacar(r)}`);
  }
  resultados.sort((x, y) => x.nome.localeCompare(y.nome));
}

// Marca o eval como pulado quando a saída dele traz "PULADO" (evals que
// dependem do ng-m3 só pulam com EVALS_PERMITIR_PULO=1 explícito, pra
// quem clona sem o ng-m3 ao lado -- isso NUNCA é silencioso:
// o eval aparece como PULADO em vez de OK e o placar final SEMPRE mostra
// quantos pularam, inclusive 0).
function rodar(nome, comando, args) {
  return new Promise((resolve) => {
    const inicio = Date.now();
    const proc = spawn(comando, args, {
      cwd: root,
      env: { ...process.env, ...cache.env, EVALS_RUNNING_GUARD: '1' },
    });
    let saida = '';
    proc.stdout.setEncoding('utf8').on('data', (chunk) => (saida += chunk));
    proc.stderr.setEncoding('utf8').on('data', (chunk) => (saida += chunk));
    proc.on('close', (code) => {
      const duracaoMs = Date.now() - inicio;
      const pulado = /\bPULADO\b/.test(saida);
      resolve({ nome, ok: code === 0, duracaoMs, pulado, saida });
    });
  });
}

// Falha tem precedência; um eval que saiu 0 mas pulou (todo ou em parte)
// nunca aparece como OK puro.
function linhaPlacar(r) {
  const estado = !r.ok ? 'FALHOU' : r.pulado ? 'PULADO' : 'OK';
  return `[${estado}] ${r.nome} (${(r.duracaoMs / 1000).toFixed(1)}s)`;
}

const pausa = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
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

// Interrompida no meio (Ctrl+C, kill), a bateria não deixa servidor nem pasta temporária para trás.
for (const [sinal, codigo] of [['SIGINT', 130], ['SIGTERM', 143]]) {
  process.once(sinal, () => {
    servidorCompartilhado.derrubar();
    cache.encerrar();
    process.exit(codigo);
  });
}

try {
  await rodarTodos(evals);
} finally {
  servidorCompartilhado.derrubar();
  delete process.env.EVALS_SHARED_SERVER_PORT;
  const { reaproveitados, executados } = cache.encerrar();
  console.log(`\n${reaproveitados} execuções repetidas reaproveitadas (código idêntico). Rodaram de verdade:`);
  for (const linha of executados) console.log(`  ${linha}`);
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
