// Resolve o checkout do ng-m3 usado por vários e2e/smoke deste projeto só
// para reaproveitar o módulo @playwright/test (e @axe-core/playwright) já
// instalado lá -- NUNCA fixar o caminho absoluto desta máquina aqui: quem
// clona o repo não tem a mesma máquina/usuário que gerou este checkout.
//
// Ordem de resolução:
//   1. NG_M3_ROOT (variável de ambiente) -- se definida, tem de existir.
//   2. Padrão RELATIVO ao projeto: <root>/../repo/ng-m3 (convenção desta
//      máquina: categorizador-transacoes e repo/ng-m3 são irmãos dentro de
//      coding/). NUNCA um caminho absoluto fixo.
//   3. Se nem o padrão existir: por default o chamador deve FALHAR (não
//      inventar um verde) -- só pula com EVALS_PERMITIR_PULO=1 explícito,
//      e aí resolveNgM3Root devolve null para o chamador imprimir PULADO.
//
// Os scripts e2e/smoke/captura NÃO repetem essa lógica: chamam
// resolvePlaywrightModule(root) logo no topo (antes de subir servidor), que
// devolve o módulo @playwright/test ou encerra o processo -- exit 1 com
// "FALHOU: ..." por default, exit 0 com "PULADO: ..." só com
// EVALS_PERMITIR_PULO=1. PW_PLAYWRIGHT (caminho direto do módulo) tem
// precedência sobre tudo e dispensa o ng-m3.
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

/**
 * @param {string} root diretório raiz do projeto (categorizador-transacoes)
 * @returns {string | null} caminho do ng-m3, ou null se PULADO foi permitido
 */
export function resolveNgM3Root(root) {
  const viaEnv = process.env.NG_M3_ROOT;
  if (viaEnv) {
    if (!existsSync(viaEnv)) {
      throw new Error(`NG_M3_ROOT="${viaEnv}" não existe`);
    }
    return viaEnv;
  }

  const padrao = path.resolve(root, '..', 'repo', 'ng-m3');
  if (existsSync(padrao)) return padrao;

  if (process.env.EVALS_PERMITIR_PULO === '1') return null;

  throw new Error(
    `ng-m3 não encontrado em "${padrao}" nem via NG_M3_ROOT -- defina ` +
      'NG_M3_ROOT=<caminho do checkout do ng-m3> ou rode com ' +
      'EVALS_PERMITIR_PULO=1 para pular este eval (clone sem o ng-m3 ao lado).',
  );
}

/**
 * Caminho do módulo @playwright/test a carregar com require(). Nunca
 * devolve null: sem Playwright disponível o processo termina aqui.
 * @param {string} root diretório raiz do projeto (categorizador-transacoes)
 * @returns {string}
 */
export function resolvePlaywrightModule(root) {
  if (process.env.PW_PLAYWRIGHT) return process.env.PW_PLAYWRIGHT;

  let ngM3;
  try {
    ngM3 = resolveNgM3Root(root);
  } catch (erro) {
    console.error(`FALHOU: ${erro.message}`);
    process.exit(1);
  }
  if (ngM3 === null) {
    console.log(
      'PULADO: ng-m3 não encontrado e EVALS_PERMITIR_PULO=1 -- nada foi ' +
        'verificado (sem @playwright/test emprestado do ng-m3 neste ambiente).',
    );
    process.exit(0);
  }
  try {
    return createRequire(import.meta.url).resolve('@playwright/test', { paths: [ngM3] });
  } catch {
    console.error(
      `FALHOU: @playwright/test não está instalado em "${ngM3}" -- rode a ` +
        'instalação de dependências do ng-m3 ou defina PW_PLAYWRIGHT=<caminho do módulo>.',
    );
    process.exit(1);
  }
}
