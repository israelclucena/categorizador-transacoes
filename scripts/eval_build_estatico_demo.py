#!/usr/bin/env python3
"""Eval: build estático
pronto para demo (abre por file:///servidor simples, base href relativo) +
script `npm run demo` (porta efêmera) + smoke automático + bundle anotado.

Critérios (gerador-avaliador):
1. `npm run build` roda e termina com exit 0, e o dist/ gerado tem
   `<base href="./">` relativo (não "/"), compatível com file:// ou
   servidor estático simples.
2. package.json declara os scripts `demo` e `demo:smoke`.
3. `npm run demo:smoke` roda de verdade (porta efêmera, Playwright real) e
   termina com exit 0.
4. README (pt + en) documenta o tamanho do bundle e os comandos
   demo/demo:smoke.
5. `npm test` (ng test / vitest) termina com exit 0 -- 100% verde.

Uso: python3 scripts/eval_build_estatico_demo.py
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

results = []


def check(name, ok, detail=""):
    results.append((name, ok, detail))
    status = "OK" if ok else "FALHOU"
    print(f"[{status}] {name}" + (f" -- {detail}" if detail else ""))


# 1. build gera dist/ com base href relativo
build = subprocess.run(["npm", "run", "build"], cwd=PROJ, capture_output=True, text=True)
index_html = PROJ / "dist" / "categorizador-transacoes" / "browser" / "index.html"
base_href_ok = False
if index_html.exists():
    conteudo = index_html.read_text()
    m = re.search(r'<base href="([^"]*)">', conteudo)
    base_href_ok = bool(m and m.group(1) == "./")
check(
    "npm run build sai com exit 0 e dist/ tem <base href=\"./\"> relativo",
    build.returncode == 0 and base_href_ok,
    "" if build.returncode == 0 and base_href_ok else (build.stdout[-600:] + build.stderr[-600:]),
)

# 2. scripts demo e demo:smoke declarados
pkg = (PROJ / "package.json").read_text()
check(
    "package.json declara os scripts \"demo\" e \"demo:smoke\"",
    '"demo":' in pkg and '"demo:smoke":' in pkg,
)

# 3. smoke real contra o build estático
smoke = subprocess.run(["npm", "run", "demo:smoke"], cwd=PROJ, capture_output=True, text=True)
score_match = re.search(r"Score: (\d+)/(\d+)", smoke.stdout)
smoke_ok = smoke.returncode == 0 and bool(score_match) and score_match.group(1) == score_match.group(2)
check(
    "npm run demo:smoke sai com exit 0 (porta efêmera, fecha ao final)",
    smoke_ok,
    smoke.stdout[-800:] + smoke.stderr[-400:] if not smoke_ok else f"score={score_match.group(0)}",
)

# 4. READMEs documentam bundle size + comandos
readme_pt = (PROJ / "README.md").read_text()
readme_en = (PROJ / "README.en.md").read_text()
docs_ok = (
    "npm run demo" in readme_pt
    and "npm run demo:smoke" in readme_pt
    and "npm run demo" in readme_en
    and "npm run demo:smoke" in readme_en
    and re.search(r"\d+(\.\d+)? kB", readme_pt)
    and re.search(r"\d+(\.\d+)? kB", readme_en)
)
check("READMEs (pt + en) documentam bundle size e comandos demo/demo:smoke", bool(docs_ok))

# 5. testes unitários 100% verdes
test = subprocess.run(["npm", "test"], cwd=PROJ, capture_output=True, text=True)
check(
    "npm test (vitest) sai com exit 0 -- 100% verde",
    test.returncode == 0,
    "" if test.returncode == 0 else (test.stdout[-600:] + test.stderr[-600:]),
)

# limpeza: dist/ é artefato de build, não deve ficar sujando o worktree
shutil.rmtree(PROJ / "dist", ignore_errors=True)

total = len(results)
passed = sum(1 for _, ok, _ in results if ok)
print(f"\nSCORE: {passed}/{total}")
sys.exit(0 if passed == total else 1)
