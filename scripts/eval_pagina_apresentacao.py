#!/usr/bin/env python3
"""Eval: landing estática de uma tela em public/apresentacao/ (o que o app
faz, 3 passos, captura real da demo, link pra demo local), pt + en,
composição própria, sem dependência nova e sem caminho absoluto interno.

Critérios (Protocolo Gerador-Avaliador, definidos antes de medir):
1. Os 5 arquivos esperados existem (index.html, index.en.html,
   apresentacao.css e a captura em cada idioma) dentro de public/apresentacao/.
2. Nenhum HTML da landing referencia caminho absoluto interno (href/src
   começando com "/", "file://" ou contendo um path absoluto da máquina
   como "/home/") -- só caminhos relativos, pra funcionar em qualquer
   subpasta depois do build.
3. screenshot-demo.png é cópia real de um screenshot já existente em
   docs/screenshots/ (equivalente por conteúdo via scripts/screenshot_diff.py,
   mesmo critério tolerante a jitter de rasterização usado pelos outros evals
   de screenshot do projeto -- bytes exatos são frágeis demais: a bateria
   completa regenera docs/screenshots/desktop-corrigido.png como efeito
   colateral de outros evals, com jitter mínimo de poucos pixels a cada
   captura, o que já causou falso vermelho aqui) -- "captura real da demo",
   não uma imagem fabricada/placeholder.
4. package.json não ganhou dependência nem devDependency nova SÓ PRA
   LANDING (a landing continua composição própria sem lib nova); a lista
   abaixo é a allowlist do app inteiro, atualizada quando uma dependência
   nova é mesmo necessária pro app (ex.: `@angular/service-worker`, o
   mecanismo oficial do Angular pra funcionar offline) -- não trava
   dependência legítima do app, só a landing puxando algo por conta própria.
5. `node scripts/smoke-apresentacao.mjs` roda de verdade (porta efêmera,
   Chromium real, 2 páginas) e termina com exit 0 -- 3 passos, screenshot
   carregando, link relativo pra demo, contraste AA e sem overflow em
   360px, nos dois idiomas.
6. Os dois HTMLs citam, em texto, as funções atuais do app (gráfico por
   categoria, vários formatos de extrato, aviso de transação repetida,
   oferta de regra ao corrigir, salvar/carregar regras, metas por
   categoria, comparação com o mês anterior, continuar de onde parou e
   exportações em CSV) -- falha se qualquer uma sumir da landing.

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
arquivos_esperados = ["index.html", "index.en.html", "apresentacao.css", "screenshot-demo.png", "screenshot-demo.en.png"]
faltando = [a for a in arquivos_esperados if not (APRESENTACAO / a).is_file()]
check(
    "public/apresentacao/ tem os 5 arquivos esperados (index.html, index.en.html, apresentacao.css, screenshot-demo.png, screenshot-demo.en.png)",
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

# 3. screenshot é captura real (equivalente por conteúdo a algum screenshot
# já existente -- tolera o jitter de rasterização entre capturas, igual ao
# critério usado pelos demais evals de screenshot do projeto).
SCREENSHOT_DIFF = PROJ / "scripts" / "screenshot_diff.py"
screenshots_dir = PROJ / "docs" / "screenshots"
for nome_captura, pasta in (("screenshot-demo.png", screenshots_dir), ("screenshot-demo.en.png", screenshots_dir / "en")):
    captura = APRESENTACAO / nome_captura
    equivalentes = []
    # Quem tem os mesmos bytes vai primeiro, e a busca para no primeiro equivalente: comparar pixels é lento.
    iguais_primeiro = lambda png: (png.read_bytes() != captura.read_bytes(), png.name)  # noqa: E731
    for png in sorted(pasta.glob("*.png"), key=iguais_primeiro) if captura.is_file() else []:
        diff = subprocess.run(
            [sys.executable, str(SCREENSHOT_DIFF), str(captura), str(png)],
            capture_output=True,
            text=True,
            timeout=30,
        )
        if diff.returncode == 0 and "EQUIVALENTE" in diff.stdout:
            equivalentes.append(png.name)
            break
    rotulo = pasta.relative_to(PROJ)
    check(
        f"{nome_captura} é captura real (equivalente por conteúdo a um screenshot existente em {rotulo}/)",
        bool(equivalentes),
        f"equivalente a {rotulo}/{equivalentes[0]}" if equivalentes else f"nenhum screenshot em {rotulo}/ bate por conteúdo",
    )

# 4. nenhuma dependência nova em package.json
pkg = json.loads((PROJ / "package.json").read_text(encoding="utf-8"))
deps_esperadas = {
    "@angular/common", "@angular/compiler", "@angular/core", "@angular/forms",
    "@angular/platform-browser", "@angular/router", "@angular/service-worker", "ng-m3",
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

# 6. as funções atuais do app continuam citadas nos dois HTMLs (falha se
# alguma sumir da landing numa revisão futura sem ninguém notar).
FUNCOES_LANDING = [
    ("gráfico por categoria", re.compile(r"gr[áa]fico (de barras )?por categoria|chart by category", re.IGNORECASE)),
    ("vários formatos de extrato", re.compile(r"v[áa]rios formatos de extrato|several statement formats", re.IGNORECASE)),
    ("aviso de transação repetida", re.compile(r"transa[çc][ãa]o repetida|duplicate transaction", re.IGNORECASE)),
    ("oferta de regra ao corrigir", re.compile(r"oferta de regra ao corrigir|rules from your corrections", re.IGNORECASE)),
    ("salvar/carregar regras", re.compile(r"salvar/carregar regras|save and load rules", re.IGNORECASE)),
    ("metas por categoria", re.compile(r"metas por categoria|category limits", re.IGNORECASE)),
    ("comparação com o mês anterior", re.compile(r"compara[çc][ãa]o com o m[êe]s anterior|comparison with the previous month", re.IGNORECASE)),
    ("continuar de onde parou", re.compile(r"continuar de onde parou|pick up where you left off", re.IGNORECASE)),
    ("exportações em csv", re.compile(r"exporta[çc][õo]es em csv|csv exports?", re.IGNORECASE)),
]
for nome_html in ("index.html", "index.en.html"):
    caminho = APRESENTACAO / nome_html
    if not caminho.is_file():
        continue
    texto = caminho.read_text(encoding="utf-8")
    faltando_funcoes = [nome for nome, padrao in FUNCOES_LANDING if not padrao.search(texto)]
    check(
        f"{nome_html}: cita as funções atuais do app ({len(FUNCOES_LANDING)} verificadas)",
        not faltando_funcoes,
        f"faltando: {faltando_funcoes}" if faltando_funcoes else "",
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
