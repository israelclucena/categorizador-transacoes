#!/usr/bin/env python3
"""Eval: o app abre rápido -- pacote inicial dentro do limite, sem truque.

Critérios:
1. O limite de aviso do pacote inicial no angular.json é no máximo 700 kB
   (subir o limite não conta como melhora).
2. `npx ng build` sai com exit 0, sem aviso de limite, e o pacote inicial
   informado por ele fica abaixo de 700 kB.
3. A lista de componentes do Material deixados de fora (externalDependencies
   no angular.json) é igual à do importmap no src/index.html, só tem módulos
   de @material/web, e o importmap vem antes de qualquer script. Um nome que
   falte no importmap impede o app de abrir.
4. Todo módulo deixado de fora ainda é importado pela ng-m3 instalada -- nome
   que sobrou de uma versão antiga da biblioteca é lista morta.
5. A divisão, o resumo para impressão e o resumo do ano continuam fora do pacote inicial.
6. Os textos de cada idioma ficam num arquivo próprio, fora do pacote inicial,
   e o pacote somado ao maior deles -- o que se baixa de fato para abrir --
   também fica abaixo de 700 kB.

7. O tamanho citado em docs/ é o do build atual.

Que nenhum componente USADO ficou de fora é conferido no navegador por
scripts/e2e-instalar-offline.mjs (via eval_instalar_como_app.py).

Uso: python3 scripts/eval_pacote_inicial.py
"""
from __future__ import annotations

import json
import re
import subprocess
import sys
from pathlib import Path

PROJ = Path(__file__).resolve().parent.parent
LIMITE_KB = 700.0

resultados: list[bool] = []


def check(nome: str, ok: bool, detalhe: str = "") -> None:
    resultados.append(ok)
    print(f"[{'OK' if ok else 'FALHOU'}] {nome}" + (f" -- {detalhe}" if detalhe else ""))


build = json.loads((PROJ / "angular.json").read_text(encoding="utf-8"))["projects"]["categorizador-transacoes"]["architect"]["build"]
limite = next(b for b in build["configurations"]["production"]["budgets"] if b["type"] == "initial")["maximumWarning"]
m = re.fullmatch(r"(\d+(?:\.\d+)?)kB", limite)
check("limite de aviso do pacote inicial não passou de 700 kB", bool(m) and float(m.group(1)) <= LIMITE_KB, limite)

fora = build["options"].get("externalDependencies", [])
html = (PROJ / "src" / "index.html").read_text(encoding="utf-8")
mapa = re.search(r'<script type="importmap">(.*?)</script>', html, re.S)
imports = json.loads(mapa.group(1))["imports"] if mapa else {}
check(
    "lista do angular.json e importmap do index.html são iguais",
    bool(fora) and sorted(fora) == sorted(imports) and len(fora) == len(set(fora)),
    f"{len(fora)} módulos; diferença: {sorted(set(fora) ^ set(imports))}",
)
check("só módulos de @material/web ficam de fora", all(x.startswith("@material/web/") for x in fora))
check("o importmap é o primeiro script da página", bool(mapa) and html.index("<script") == mapa.start())

fonte = (PROJ / "node_modules" / "ng-m3" / "fesm2022" / "ng-m3.mjs").read_text(encoding="utf-8")
mortos = [x for x in fora if f'import "{x}"' not in fonte]
check("todo módulo deixado de fora ainda é importado pela ng-m3 instalada", not mortos, ", ".join(mortos))

r = subprocess.run(["npx", "ng", "build"], cwd=PROJ, capture_output=True, text=True, timeout=300)
saida = re.sub(r"\x1b\[[0-9;]*m", "", r.stdout + r.stderr)
total = re.search(r"Initial total\s*\|\s*([\d.]+) (kB|MB)", saida)
kb = float(total.group(1)) * (1000 if total.group(2) == "MB" else 1) if total else float("inf")
check("build de produção sai com exit 0", r.returncode == 0, saida[-300:] if r.returncode else "")
check("pacote inicial abaixo de 700 kB, sem aviso", kb < LIMITE_KB and "exceeded maximum budget" not in saida, f"{kb:.2f} kB")
sob_demanda = saida.split("Lazy chunk files")[-1] if "Lazy chunk files" in saida else ""
check(
    "divisão, resumo para impressão e resumo do ano são carregados sob demanda",
    all(nome in sob_demanda for nome in ("dividir-transacao", "resumo-impressao", "resumo-ano")),
)
textos = [float(t) for t in re.findall(r"textos-(?:pt|en)\s*\|\s*([\d.]+) kB", sob_demanda)]
check(
    "cada idioma é carregado à parte, e abrir o app continua abaixo de 700 kB",
    len(textos) == 2 and kb + max(textos) < LIMITE_KB,
    f"{kb:.2f} kB + {max(textos, default=0):.2f} kB de textos = {kb + max(textos, default=0):.2f} kB",
)

escritos = {
    nome: [float(n) for n in re.findall(r"\*\*([\d.]+) kB\*\*\s+raw", (PROJ / "docs" / nome).read_text(encoding="utf-8"))]
    for nome in ("desenvolvimento.md", "development.en.md")
}
check(
    "o tamanho escrito na documentação é o do build (diferença de até 1%)",
    all(len(n) == 1 and abs(n[0] - kb) <= kb * 0.01 for n in escritos.values()),
    f"build={kb:.0f} kB, escritos={escritos}",
)

print(f"\nScore: {sum(resultados)}/{len(resultados)}")
sys.exit(0 if all(resultados) else 1)
