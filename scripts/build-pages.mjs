// Build estático PRONTO pra
// hospedar numa página estática (GitHub Pages/Netlify/etc, que serve um
// diretório puro e não sabe nada de Angular). Gera dist/pages/ com:
//   - index.html / index.en.html -- a página de apresentação (public/
//     apresentacao/) como ENTRADA do site, não a demo diretamente.
//   - app/ -- o build Angular normal (`ng build`), nested, igual ao de
//     `npm run build` só que movido pra dentro de app/.
//   - 404.html -- fallback pra qualquer caminho não encontrado no host
//     estático (GitHub Pages serve este arquivo com status 404).
// A apresentação (public/apresentacao/) linka a demo como "../index.html"
// porque hoje ela vive nested em dist/<nome>/browser/apresentacao/ (o
// `ng build` normal, via assets glob, a copia pra lá -- ver
// scripts/eval_pagina_apresentacao.py e npm run demo). Em dist/pages/ ela
// vira a RAIZ do site e a demo passa a viver em app/, então o link precisa
// apontar pra "app/index.html" em vez de "../index.html" -- única
// transformação de conteúdo feita aqui, nos 2 HTMLs da apresentação.
//
// Base href configurável via BASE_HREF (padrão "./", igual ao `ng build`
// hoje): aplica-se ao <base href> do app Angular dentro de app/.
//   - "./" (padrão): relativo ao próprio diretório do index.html do app
//     (app/) -- funciona em qualquer subcaminho servido por um servidor
//     estático simples, sem precisar saber o caminho final (aberto via
//     file:// direto NÃO funciona: o navegador bloqueia por CORS o
//     script principal do bundle).
//   - BASE_HREF="/categorizador-transacoes/" (ex.: GitHub Pages de
//     projeto): vira "/categorizador-transacoes/app/" -- absoluto, porque
//     o host serve o site nesse subcaminho fixo.
//
// Uso: node scripts/build-pages.mjs   (chamado por `npm run build:pages`)
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const appBuildDir = path.join(root, 'dist', 'categorizador-transacoes', 'browser');
const pagesDir = path.join(root, 'dist', 'pages');
const apresentacaoDir = path.join(root, 'public', 'apresentacao');

function baseHrefDoApp() {
  const bruto = process.env.BASE_HREF ?? './';
  if (bruto === './' || bruto === '.') return './';
  const comBarra = bruto.endsWith('/') ? bruto : `${bruto}/`;
  return `${comBarra}app/`;
}

function main() {
  const baseHrefApp = baseHrefDoApp();

  const build = spawnSync('npx', ['ng', 'build', `--base-href=${baseHrefApp}`], {
    cwd: root,
    stdio: 'inherit',
  });
  if (build.status !== 0) {
    console.error('ng build falhou -- build:pages abortado.');
    process.exitCode = build.status ?? 1;
    return;
  }

  return montarPages(baseHrefApp);
}

async function montarPages(baseHrefApp) {
  await rm(pagesDir, { recursive: true, force: true });
  await mkdir(pagesDir, { recursive: true });

  // app/: build Angular completo, movido pra dentro de dist/pages/app/.
  await cp(appBuildDir, path.join(pagesDir, 'app'), { recursive: true });

  // apresentação como entrada: copia os 2 HTMLs reapontando o link da demo
  // ("../index.html", válido dentro de public/apresentacao/) pra
  // "app/index.html" (válido a partir da raiz de dist/pages/); CSS e
  // screenshot não referenciam a demo, copiados sem alteração.
  for (const nome of ['index.html', 'index.en.html']) {
    const conteudo = await readFile(path.join(apresentacaoDir, nome), 'utf-8');
    if (!conteudo.includes('../index.html')) {
      throw new Error(`${nome}: link esperado "../index.html" não encontrado -- apresentação mudou? ajuste build-pages.mjs.`);
    }
    const ajustado = conteudo.replaceAll('../index.html', 'app/index.html');
    await writeFile(path.join(pagesDir, nome), ajustado);
  }
  await cp(path.join(apresentacaoDir, 'apresentacao.css'), path.join(pagesDir, 'apresentacao.css'));
  for (const captura of ['screenshot-demo.png', 'screenshot-demo.en.png']) {
    await cp(path.join(apresentacaoDir, captura), path.join(pagesDir, captura));
  }

  // 404.html: fallback do host estático -- mesma página de entrada (pt),
  // pra quem cai num caminho inexistente sempre ter de onde recomeçar.
  const entrada = await readFile(path.join(pagesDir, 'index.html'), 'utf-8');
  await writeFile(path.join(pagesDir, '404.html'), entrada);

  console.log(`dist/pages/ gerado -- base href do app: ${baseHrefApp}`);
}

await main();
