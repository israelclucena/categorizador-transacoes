#!/usr/bin/env python3
"""Eval: build estático
pronto pra hospedar em página estática (GitHub Pages/Netlify/etc) via
`npm run build:pages`.

Critérios (Protocolo Gerador-Avaliador, definidos antes de medir):
1. `BASE_HREF=/categorizador-transacoes/ npm run build:pages` termina com
   exit 0 e gera `dist/pages/{index.html,index.en.html,404.html,app/index.html}`.
2. O `<base href>` do app dentro de `app/index.html` fica
   `/categorizador-transacoes/app/` (o BASE_HREF some pro app, não fica
   preso no "./" default).
3. `index.html`/`index.en.html` linkam a demo via `app/index.html` (não
   `../index.html`, que só faz sentido dentro do `dist/.../browser/` do
   `npm run build` normal) -- nenhum HTML gerado em dist/pages/ sobra com
   o link antigo.
4. `node scripts/smoke-build-pages.mjs`, servindo dist/pages/ montado em
   `/categorizador-transacoes` (Playwright real), abre a apresentação SEM
   erro de página, segue o link até a demo, e a demo também abre sem erro
   nesse subcaminho -- prova viva de que abre sem erro em servidor local
   nesse subcaminho e a apresentação linka a demo.
5. BASE_HREF default (variável ausente) gera `<base href="./">` no app --
   mantém o comportamento relativo de sempre quando ninguém pede subcaminho.
6. README (pt + en) documenta `npm run build:pages` e a variável
   `BASE_HREF`.
7. `npm run build:pages` nunca chama `git push`/`gh repo create`/
   `git remote add` (grep no próprio script) -- só gera o build local.

Uso: python3 scripts/eval_build_pages.py
"""
import re
import shutil
import subprocess
import sys
from pathlib import Path

PROJ = Path(__file__).resolve().parent.parent

from ng_m3_root import exigir_playwright_ou_pular  # noqa: E402

# Sem Playwright este eval FALHA aqui (ou pula, só com EVALS_PERMITIR_PULO=1).
exigir_playwright_ou_pular(PROJ, __file__)

PAGES_DIR = PROJ / "dist" / "pages"

results = []


def check(name, ok, detail=""):
    results.append((name, ok, detail))
    status = "OK" if ok else "FALHOU"
    print(f"[{status}] {name}" + (f" -- {detail}" if detail else ""))


def limpar_dist():
    shutil.rmtree(PROJ / "dist", ignore_errors=True)


limpar_dist()

# 1. build:pages com BASE_HREF de subcaminho (GitHub Pages de projeto)
import os

env_subcaminho = {**os.environ, "BASE_HREF": "/categorizador-transacoes/"}
build = subprocess.run(["npm", "run", "build:pages"], cwd=PROJ, capture_output=True, text=True, env=env_subcaminho)
arquivos_esperados = ["index.html", "index.en.html", "404.html", "app/index.html"]
faltando = [a for a in arquivos_esperados if not (PAGES_DIR / a).is_file()]
check(
    "npm run build:pages (BASE_HREF=/categorizador-transacoes/) sai com exit 0 e gera dist/pages/ completo",
    build.returncode == 0 and not faltando,
    "" if build.returncode == 0 and not faltando else (f"faltando={faltando} " + build.stdout[-600:] + build.stderr[-600:]),
)

# 2. base href do app reflete o BASE_HREF pedido
app_index = PAGES_DIR / "app" / "index.html"
base_href_app_ok = False
if app_index.is_file():
    m = re.search(r'<base href="([^"]*)">', app_index.read_text())
    base_href_app_ok = bool(m and m.group(1) == "/categorizador-transacoes/app/")
check(
    'app/index.html tem <base href="/categorizador-transacoes/app/">',
    base_href_app_ok,
)

# 3. apresentação linka a demo via app/index.html, sem sobra do link antigo
links_ok = True
detalhe_links = ""
for nome in ("index.html", "index.en.html"):
    caminho = PAGES_DIR / nome
    if not caminho.is_file():
        links_ok = False
        detalhe_links += f"{nome} ausente; "
        continue
    conteudo = caminho.read_text(encoding="utf-8")
    if "../index.html" in conteudo:
        links_ok = False
        detalhe_links += f"{nome} ainda tem '../index.html'; "
    if 'href="app/index.html"' not in conteudo:
        links_ok = False
        detalhe_links += f"{nome} sem link 'app/index.html'; "
check("apresentação linka a demo via \"app/index.html\" (sem sobra de \"../index.html\")", links_ok, detalhe_links)

# 4. smoke real: subcaminho fixo, Playwright, apresentação -> demo sem erro
smoke = subprocess.run(
    ["node", "scripts/smoke-build-pages.mjs"],
    cwd=PROJ,
    capture_output=True,
    text=True,
    env={**os.environ, "MOUNT_PREFIX": "/categorizador-transacoes"},
)
score_match = re.search(r"Score: (\d+)/(\d+)", smoke.stdout)
smoke_ok = smoke.returncode == 0 and bool(score_match) and score_match.group(1) == score_match.group(2)
check(
    "node scripts/smoke-build-pages.mjs sai com exit 0 (apresentação -> demo, subcaminho /categorizador-transacoes, sem erro de página)",
    smoke_ok,
    smoke.stdout[-1200:] + smoke.stderr[-400:] if not smoke_ok else f"score={score_match.group(0)}",
)

# 5. BASE_HREF default -> base href "./" no app (comportamento de sempre)
limpar_dist()
build_default = subprocess.run(["npm", "run", "build:pages"], cwd=PROJ, capture_output=True, text=True)
base_href_default_ok = False
if app_index.is_file():
    m = re.search(r'<base href="([^"]*)">', app_index.read_text())
    base_href_default_ok = bool(m and m.group(1) == "./")
check(
    'BASE_HREF ausente -> npm run build:pages gera app/index.html com <base href="./">',
    build_default.returncode == 0 and base_href_default_ok,
    "" if build_default.returncode == 0 and base_href_default_ok else (build_default.stdout[-400:] + build_default.stderr[-400:]),
)

# 6. README (pt + en) documenta build:pages + BASE_HREF
readme_pt = (PROJ / "README.md").read_text(encoding="utf-8")
readme_en = (PROJ / "README.en.md").read_text(encoding="utf-8")
docs_ok = (
    "npm run build:pages" in readme_pt
    and "BASE_HREF" in readme_pt
    and "npm run build:pages" in readme_en
    and "BASE_HREF" in readme_en
)
check("READMEs (pt + en) documentam npm run build:pages e a variável BASE_HREF", docs_ok)

# 7. build-pages.mjs nunca publica nada
codigo_build_pages = (PROJ / "scripts" / "build-pages.mjs").read_text(encoding="utf-8")
forbidden = re.findall(r"git\s+push|git\s+remote\s+add|gh\s+repo\s+create", codigo_build_pages)
check("scripts/build-pages.mjs nunca chama git push/remote add/gh repo create", not forbidden, f"achados={forbidden}" if forbidden else "")

limpar_dist()

total = len(results)
passed = sum(1 for _, ok, _ in results if ok)
print(f"\nSCORE: {passed}/{total}")
sys.exit(0 if passed == total else 1)
