#!/usr/bin/env python3
"""Eval: comando único
verificar (lint+testes+build) + workflow de CI escrito e validado.

Critérios (gerador-avaliador):
1. `npm run verificar` roda e termina com exit 0 (lint + testes + build).
2. O workflow .github/workflows/categorizador-transacoes-ci.yml é YAML
   válido e tem job que roda `npm run verificar`.
3. O workflow dispara em push/pull_request escopado à pasta do projeto.
4. README (pt + en) documenta o comando e o status real do CI.

Uso: python3 scripts/eval_verificar_ci.py
"""
import re
import subprocess
import sys
from pathlib import Path

PROJ = Path(__file__).resolve().parent.parent
REPO_ROOT = PROJ.parent.parent
WORKFLOW = REPO_ROOT / ".github/workflows/categorizador-transacoes-ci.yml"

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
    ok = "npm run verificar" in steps_text
    check("workflow YAML válido com step 'npm run verificar'", ok)
except Exception as e:
    check("workflow YAML válido com step 'npm run verificar'", False, str(e))

# 3. triggers escopados à pasta do projeto
try:
    with open(WORKFLOW) as f:
        raw = f.read()
    on_block = yaml.safe_load(raw)
    on = on_block.get("on", on_block.get(True, {}))
    push_paths = on.get("push", {}).get("paths", [])
    pr_paths = on.get("pull_request", {}).get("paths", [])
    ok = any("categorizador-transacoes" in p for p in push_paths) and any(
        "categorizador-transacoes" in p for p in pr_paths
    )
    check("push/pull_request escopados à pasta do projeto", ok)
except Exception as e:
    check("push/pull_request escopados à pasta do projeto", False, str(e))

# 4. READMEs documentam o comando e o status do CI
readme_pt = (PROJ / "README.md").read_text()
readme_en = (PROJ / "README.en.md").read_text()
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
