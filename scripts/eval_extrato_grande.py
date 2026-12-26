"""Eval: um extrato de 5.000 linhas não trava o app.

Roda scripts/e2e-extrato-grande.mjs sobre o build de produção: importar e recarregar em menos de 3 s, buscar e
filtrar em menos de 300 ms, e teclado, contagem, exportação e seletor de categoria corretos para a lista inteira.
FATOR_TEMPO multiplica os limites; na bateria, com outros navegadores abertos ao mesmo tempo, vale 3.
"""
from __future__ import annotations

import os
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def main() -> int:
    env = {**os.environ}
    if env.get("EVALS_RUNNING_GUARD") == "1":
        env.setdefault("FATOR_TEMPO", "3")
    if not (ROOT / "dist/categorizador-transacoes/browser/index.html").exists():
        build = subprocess.run(["npm", "run", "build"], cwd=ROOT, env=env)
        if build.returncode != 0:
            return 1
    return subprocess.run(["node", "scripts/e2e-extrato-grande.mjs"], cwd=ROOT, env=env, timeout=600).returncode


if __name__ == "__main__":
    sys.exit(main())
