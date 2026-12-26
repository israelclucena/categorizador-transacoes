"""Eval: detalhes que só aparecem num navegador de verdade (scripts/e2e-detalhes-da-tela.mjs, sobre o build).

Alvos de toque de 44 px, link "Pular para as transações" só para quem está no teclado e Ctrl+Z depois de desfazer
a única importação.
"""
from __future__ import annotations

import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def main() -> int:
    if not (ROOT / "dist/categorizador-transacoes/browser/index.html").exists():
        build = subprocess.run(["npm", "run", "build"], cwd=ROOT)
        if build.returncode != 0:
            return 1
    return subprocess.run(["node", "scripts/e2e-detalhes-da-tela.mjs"], cwd=ROOT, timeout=600).returncode


if __name__ == "__main__":
    sys.exit(main())
