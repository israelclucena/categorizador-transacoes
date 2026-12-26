#!/usr/bin/env python3
"""Eval: comando único
verificar (lint+testes+build) + workflow de CI escrito e validado.

Critérios:
1. `npm run verificar` roda e termina com exit 0 (lint + testes + build).
2. O workflow .github/workflows/ci.yml é YAML válido, tem um job que roda
   `npm run verificar:ci` e outro que instala o navegador do próprio projeto e
   roda os testes de tela.
3. O workflow dispara em push e em pull_request, sem depender de subpasta.
4. A documentação (pt + en) conta o comando e o workflow.

Uso: python3 scripts/eval_verificar_ci.py
"""
import re
import subprocess
import sys
from pathlib import Path

from documentacao import documentacao  # noqa: E402

PROJ = Path(__file__).resolve().parent.parent
WORKFLOW = PROJ / ".github/workflows/ci.yml"

results = []


def check(name, ok, detail=""):
    results.append((name, ok, detail))
    status = "OK" if ok else "FALHOU"
    print(f"[{status}] {name}" + (f" -- {detail}" if detail else ""))


# 1. npm run verificar verde
proc = subprocess.run(
    ["npm", "run", "verificar"], cwd=PROJ, capture_output=True, text=True
)
check(
    "npm run verificar sai com exit 0",
    proc.returncode == 0,
    "" if proc.returncode == 0 else proc.stdout[-800:] + proc.stderr[-800:],
)

# 2. workflow YAML válido com job que roda verificar
try:
    import yaml

    with open(WORKFLOW) as f:
        wf = yaml.safe_load(f)
    jobs = wf.get("jobs", {})
    steps_text = " ".join(
        str(step.get("run", "")) for job in jobs.values() for step in job.get("steps", [])
    )
    ok = all(passo in steps_text for passo in ("npm run verificar:ci", "playwright install", "npm run e2e"))
    check("workflow YAML válido com lint, testes, build e testes no navegador", ok)
except Exception as e:
    check("workflow YAML válido com lint, testes, build e testes no navegador", False, str(e))

# 3. gatilhos
try:
    with open(WORKFLOW) as f:
        raw = f.read()
    on_block = yaml.safe_load(raw)
    on = on_block.get("on", on_block.get(True, {}))
    ok = {"push", "pull_request"} <= set(on) and "paths" not in raw and "working-directory" not in raw
    check("dispara em push e pull_request, sem depender de subpasta", ok)
except Exception as e:
    check("dispara em push e pull_request, sem depender de subpasta", False, str(e))

# 4. READMEs documentam o comando e o status do CI
readme_pt = documentacao(PROJ, "pt")
readme_en = documentacao(PROJ, "en")
ok = (
    "npm run verificar" in readme_pt
    and "npm run verificar" in readme_en
    and re.search(r"\.github/workflows/", readme_pt)
    and re.search(r"\.github/workflows/", readme_en)
)
check("READMEs (pt + en) documentam 'npm run verificar' e o workflow de CI", bool(ok))

total = len(results)
passed = sum(1 for _, ok, _ in results if ok)
print(f"\nSCORE: {passed}/{total}")
sys.exit(0 if passed == total else 1)
