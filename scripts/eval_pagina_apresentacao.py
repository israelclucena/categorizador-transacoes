#!/usr/bin/env python3
"""Eval: landing estática de uma tela em public/apresentacao/ (o que o app
faz, 3 passos, captura real da demo, link pra demo local), pt + en,
composição própria, sem dependência nova e sem caminho absoluto interno.

Critérios (Protocolo Gerador-Avaliador, definidos antes de medir):
1. Os 4 arquivos esperados existem (index.html, index.en.html,
   apresentacao.css, screenshot-demo.png) dentro de public/apresentacao/.
2. Nenhum HTML da landing referencia caminho absoluto interno (href/src
   começando com "/", "file://" ou contendo um path absoluto da máquina
   como "/home/") -- só caminhos relativos, pra funcionar em qualquer
   subpasta depois do build.
3. screenshot-demo.png é cópia real de um screenshot já existente em
   docs/screenshots/ (bytes idênticos) -- "captura real da demo", não uma
   imagem fabricada/placeholder.
4. package.json não ganhou dependência nem devDependency nova (mesmo
   conjunto de chaves de antes desta mudança).
5. `node scripts/smoke-apresentacao.mjs` roda de verdade (porta efêmera,
   Chromium real, 2 páginas) e termina com exit 0 -- 3 passos, screenshot
   carregando, link relativo pra demo, contraste AA e sem overflow em
   360px, nos dois idiomas.

Uso: python3 scripts/eval_pagina_apresentacao.py
"""
import json
import re
import subprocess
import sys
from pathlib import Path

PROJ = Path(__file__).resolve().parent.parent

from ng_m3_root import exigir_playwright_ou_pular  # noqa: E402

# Sem Playwright este eval FALHA aqui (ou pula, só com EVALS_PERMITIR_PULO=1).
exigir_playwright_ou_pular(PROJ, __file__)
APRESENTACAO = PROJ / "public" / "apresentacao"

results = []


def check(name, ok, detail=""):
    results.append((name, ok, detail))
    status = "OK" if ok else "FALHOU"
    print(f"[{status}] {name}" + (f" -- {detail}" if detail else ""))


# 1. arquivos esperados existem
arquivos_esperados = ["index.html", "index.en.html", "apresentacao.css", "screenshot-demo.png"]
faltando = [a for a in arquivos_esperados if not (APRESENTACAO / a).is_file()]
check(
    "public/apresentacao/ tem os 4 arquivos esperados (index.html, index.en.html, apresentacao.css, screenshot-demo.png)",
    not faltando,
    f"faltando: {faltando}" if faltando else "",
)

# 2. sem caminho absoluto interno nos HTMLs
PADRAO_ABSOLUTO = re.compile(r'(?:href|src)="(/[^"]*|file://[^"]*|[^"]*/home/[^"]*)"')
violacoes = {}
for nome_html in ("index.html", "index.en.html"):
    caminho = APRESENTACAO / nome_html
    if not caminho.is_file():
        continue
    achados = PADRAO_ABSOLUTO.findall(caminho.read_text(encoding="utf-8"))
    if achados:
        violacoes[nome_html] = achados
check(
    "nenhum HTML da landing usa caminho absoluto interno (href/src relativos só)",
    not violacoes,
    f"violações: {violacoes}" if violacoes else "",
)

# 3. screenshot é captura real (bytes idênticos a algum screenshot já existente)
screenshots_dir = PROJ / "docs" / "screenshots"
captura = APRESENTACAO / "screenshot-demo.png"
captura_real = False
detalhe_captura = "docs/screenshots/ não encontrado"
if captura.is_file() and screenshots_dir.is_dir():
    bytes_captura = captura.read_bytes()
    iguais = [p.name for p in screenshots_dir.glob("*.png") if p.read_bytes() == bytes_captura]
    captura_real = bool(iguais)
    detalhe_captura = f"idêntico a docs/screenshots/{iguais[0]}" if iguais else "nenhum screenshot em docs/screenshots/ bate byte a byte"
check("screenshot-demo.png é captura real (idêntico a um screenshot existente em docs/screenshots/)", captura_real, detalhe_captura)

# 4. nenhuma dependência nova em package.json
pkg = json.loads((PROJ / "package.json").read_text(encoding="utf-8"))
deps_esperadas = {
    "@angular/common", "@angular/compiler", "@angular/core", "@angular/forms",
    "@angular/platform-browser", "@angular/router", "@israelclucena/core",
    "@material/web", "leaflet", "rxjs", "tslib",
}
devdeps_esperadas = {
    "@angular/build", "@angular/cli", "@angular/compiler-cli", "angular-eslint",
    "axe-core", "eslint", "jsdom", "playwright", "prettier", "typescript",
    "typescript-eslint", "vitest",
}
deps_atuais = set(pkg.get("dependencies", {}))
devdeps_atuais = set(pkg.get("devDependencies", {}))
deps_novas = (deps_atuais - deps_esperadas) | (devdeps_atuais - devdeps_esperadas)
check(
    "package.json não ganhou dependência/devDependency nova",
    not deps_novas,
    f"novas: {sorted(deps_novas)}" if deps_novas else "",
)

# 5. smoke real (Playwright, 360px, pt+en) termina verde
smoke = subprocess.run(["node", "scripts/smoke-apresentacao.mjs"], cwd=PROJ, capture_output=True, text=True)
score_match = re.search(r"Score: (\d+)/(\d+)", smoke.stdout)
smoke_ok = smoke.returncode == 0 and bool(score_match) and score_match.group(1) == score_match.group(2)
check(
    "node scripts/smoke-apresentacao.mjs sai com exit 0 (3 passos, screenshot, link, contraste AA, sem overflow 360px, pt+en)",
    smoke_ok,
    (smoke.stdout[-1500:] + smoke.stderr[-500:]) if not smoke_ok else f"score={score_match.group(0)}",
)

total = len(results)
passed = sum(1 for _, ok, _ in results if ok)
print(f"\nSCORE: {passed}/{total}")
sys.exit(0 if passed == total else 1)
