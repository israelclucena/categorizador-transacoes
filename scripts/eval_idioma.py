#!/usr/bin/env python3
"""Eval: a tela em português e em inglês.

Critérios:
1. Todo script que abre o navegador fixa o idioma dele. Sem isso o app abre
   em inglês (é o idioma padrão do Playwright) e prints e testes quebram.
2. Nenhum texto fixo em português nos templates: tudo vem dos arquivos de
   textos.
3. Os testes de unidade passam -- inclusive o que compara as chaves dos dois
   idiomas e o que varre a tela em inglês atrás de português.
4. `npm run build` e `node scripts/e2e-idioma.mjs` (navegador de verdade: 1ª
   visita, escolha lembrada, troca no meio do uso, varredura de português,
   axe e 360px nos 2 idiomas e 2 temas, sem internet) passam por inteiro.
5. README.md e README.en.md contam que dá para escolher o idioma.

Uso: python3 scripts/eval_idioma.py
"""
from __future__ import annotations

import re
import subprocess
import sys
from pathlib import Path

PROJ = Path(__file__).resolve().parent.parent

from ng_m3_root import exigir_playwright_ou_pular  # noqa: E402

exigir_playwright_ou_pular(PROJ, __file__)

resultados: list[bool] = []


def check(nome: str, ok: bool, detalhe: str = "") -> None:
    resultados.append(ok)
    print(f"[{'OK' if ok else 'FALHOU'}] {nome}" + (f" -- {detalhe}" if detalhe and not ok else ""))


# 1. browser.newPage/newContext sempre com locale (páginas abertas a partir de um contexto herdam o dele).
sem_idioma = []
aberturas = 0
for script in sorted([*(PROJ / "scripts").glob("*.mjs"), *(PROJ / "scripts").glob("*.py")]):
    if script == Path(__file__).resolve():
        continue
    texto = script.read_text(encoding="utf-8")
    for abertura in re.finditer(r"browser\.new(?:Page|Context)\((.*?)\)", texto, re.S):
        aberturas += 1
        if "locale" not in abertura.group(1):
            sem_idioma.append(f"{script.name}:{texto[: abertura.start()].count(chr(10)) + 1}")
check(f"as {aberturas} aberturas de navegador nos scripts fixam o idioma", aberturas > 40 and not sem_idioma, ", ".join(sem_idioma))

# 2. templates sem texto em português (letra acentuada fora de comentário).
fixos = []
for template in sorted((PROJ / "src" / "app").rglob("*.html")):
    texto = re.sub(r"<!--.*?-->", "", template.read_text(encoding="utf-8"), flags=re.S)
    fixos += [f"{template.name}: {linha.strip()[:60]}" for linha in texto.splitlines() if re.search(r"[à-öø-ÿ]", linha, re.I)]
check("nenhum template tem texto fixo em português", not fixos, "; ".join(fixos[:5]))

# 4. navegador
build = subprocess.run(["npm", "run", "build"], cwd=PROJ, capture_output=True, text=True, timeout=300)
check("npm run build sai com exit 0", build.returncode == 0, (build.stdout + build.stderr)[-800:])
e2e = subprocess.run(["node", "scripts/e2e-idioma.mjs"], cwd=PROJ, capture_output=True, text=True, timeout=400)
placar = re.search(r"Score: (\d+)/(\d+)", e2e.stdout)
falhas = "\n".join(linha for linha in e2e.stdout.splitlines() if linha.startswith("[FALHOU]"))
check(
    f"e2e-idioma.mjs passa por inteiro ({placar.group(0) if placar else 'sem placar'})",
    e2e.returncode == 0 and bool(placar) and placar.group(1) == placar.group(2),
    falhas or e2e.stderr[-800:],
)

# 5. README
for nome, frase in (("README.md", "português ou inglês"), ("README.en.md", "English or Portuguese")):
    check(f"{nome} conta que dá para escolher o idioma", frase in (PROJ / nome).read_text(encoding="utf-8"), f'falta "{frase}"')

# 3. unidade (por último: na bateria a suíte pode ainda estar rodando)
testes = subprocess.run(["npx", "ng", "test", "--watch=false"], cwd=PROJ, capture_output=True, text=True, timeout=600)
check("testes de unidade passam", testes.returncode == 0, (testes.stdout + testes.stderr)[-1500:])

print(f"\nScore: {sum(resultados)}/{len(resultados)}")
sys.exit(0 if all(resultados) else 1)
