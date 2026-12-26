#!/usr/bin/env python3
"""Eval: o resumo do ano (categorias mês a mês, total, média, mês mais caro).

Critérios:
1. O ano é um componente próprio, carregado sob demanda, com CSS dentro do
   limite de 16 kB por componente.
2. A conta reaproveita as das outras telas (`agruparPorCategoria` e
   `calcularGasto`), sem regra de gasto própria.
3. A tabela tem cabeçalho de coluna e de linha (`scope`).
4. Os testes de unidade passam, com os casos do ano presentes: virada de ano,
   média só dos meses com transações, divididas, estorno e receita, um mês só
   e a sequência sorteada que compara cada mês com o resumo dele.
5. `npm run build` e `node scripts/e2e-resumo-ano.mjs` (navegador de verdade)
   passam por inteiro.

Uso: python3 scripts/eval_resumo_ano.py
"""
from __future__ import annotations

import re
import subprocess
import sys
from pathlib import Path

PROJ = Path(__file__).resolve().parent.parent

from ng_m3_root import exigir_playwright_ou_pular  # noqa: E402

exigir_playwright_ou_pular(PROJ, __file__)

PASTA = PROJ / "src" / "app" / "resumo-ano"
MINIMO_E2E = 70
resultados: list[bool] = []


def check(nome: str, ok: bool, detalhe: str = "") -> None:
    resultados.append(ok)
    print(f"[{'OK' if ok else 'FALHOU'}] {nome}" + (f" -- {detalhe}" if detalhe and not ok else ""))


tela = (PROJ / "src" / "app" / "app.html").read_text(encoding="utf-8")
check("a tela do ano é carregada sob demanda", bool(re.search(r"@defer \(on immediate\) \{\s*<app-resumo-ano\b", tela)))
tamanho = (PASTA / "resumo-ano.css").stat().st_size
check("CSS do componente dentro de 16 kB", tamanho <= 16_000, f"{tamanho} bytes")

conta = (PASTA / "calculo-ano.ts").read_text(encoding="utf-8")
check(
    "a conta do ano usa as funções das outras telas",
    "agruparPorCategoria(doMes)" in conta and "calcularGasto(doMes)" in conta,
)
html = (PASTA / "resumo-ano.html").read_text(encoding="utf-8")
check("cabeçalhos de coluna e de linha na tabela", 'scope="col"' in html and '<th scope="row">' in html)

casos = (PASTA / "resumo-ano.spec.ts").read_text(encoding="utf-8")
faltam = [c for c in ("virada", "média divide só", "transação dividida", "estorno abate", "um mês só", "sequências sorteadas") if c not in casos]
check("os casos do ano estão nos testes", not faltam, ", ".join(faltam))

build = subprocess.run(["npm", "run", "build"], cwd=PROJ, capture_output=True, text=True, timeout=300)
check("npm run build sai com exit 0", build.returncode == 0, (build.stdout + build.stderr)[-800:])
e2e = subprocess.run(["node", "scripts/e2e-resumo-ano.mjs"], cwd=PROJ, capture_output=True, text=True, timeout=400)
placar = re.search(r"Score: (\d+)/(\d+)", e2e.stdout)
falhas = "\n".join(linha for linha in e2e.stdout.splitlines() if linha.startswith("[FALHOU]"))
check(
    f"e2e-resumo-ano.mjs passa por inteiro ({placar.group(0) if placar else 'sem placar'})",
    e2e.returncode == 0 and bool(placar) and placar.group(1) == placar.group(2) and int(placar.group(2)) >= MINIMO_E2E,
    falhas or e2e.stderr[-800:],
)

# Por último: na bateria a suíte pode ainda estar rodando.
testes = subprocess.run(["npx", "ng", "test", "--watch=false"], cwd=PROJ, capture_output=True, text=True, timeout=600)
check("testes de unidade passam", testes.returncode == 0, (testes.stdout + testes.stderr)[-1500:])

print(f"\nScore: {sum(resultados)}/{len(resultados)}")
sys.exit(0 if all(resultados) else 1)
