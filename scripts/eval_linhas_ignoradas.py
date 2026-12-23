#!/usr/bin/env python3
"""Eval: extratos como os bancos exportam, e aviso do que não foi entendido.

Critérios:
1. Há um arquivo sintético em fixtures/extratos/ por caso (aspas, milhar, moeda,
   data com hífen, débito negativo, cabeçalhos, valor ambíguo), e
   csv-parser.extratos.spec.ts traz cada um com o mesmo conteúdo.
2. `ng test` do leitor de CSV e do aviso de linhas ignoradas passa inteiro.
3. `node scripts/e2e-linhas-ignoradas.mjs` sai 100% verde: prévia com 2 linhas
   ignoradas (número e motivo), anúncio ao leitor de tela, 360px sem overflow e
   importação de vários arquivos.
4. A porta do e2e fica livre depois de rodar.

Uso: python3 scripts/eval_linhas_ignoradas.py
"""
from __future__ import annotations

import os
import re
import subprocess
import sys
import time
from pathlib import Path

PROJECT = Path(__file__).resolve().parent.parent

from ng_m3_root import exigir_playwright_ou_pular  # noqa: E402

FIXTURES_DIR = PROJECT / "fixtures" / "extratos"
SPEC = PROJECT / "src/app/services/csv-parser.extratos.spec.ts"
SCRIPT_E2E = PROJECT / "scripts" / "e2e-linhas-ignoradas.mjs"
PORT = 4351
CASOS = [
    "aspas-com-virgula.csv",
    "tudo-entre-aspas.csv",
    "quebra-de-linha-no-campo.csv",
    "milhar-virgula-decimal-ponto.csv",
    "milhar-sem-centavos.csv",
    "milhar-ambiguo.csv",
    "milhar-com-espaco.csv",
    "debito-ja-negativo.csv",
    "data-com-hifen.csv",
    "valor-com-moeda.csv",
    "cabecalho-data-mov.csv",
    "cabecalho-title.csv",
    "virgula-decimal-sem-aspas.csv",
    "duas-linhas-ignoradas.csv",
]

results: list[tuple[str, bool, str]] = []


def record(name: str, ok: bool, detail: str = "") -> None:
    results.append((name, ok, detail))
    status = "OK" if ok else "FALHOU"
    print(f"[{status}] {name}" + (f" — {detail}" if detail else ""))


def conteudo_no_spec(spec: str, arquivo: str) -> str | None:
    """Junta os literais de `conteudo:` do caso, desfazendo os escapes de string."""
    caso = re.search(rf"arquivo: '{re.escape(arquivo)}',.*?conteudo:(.*?)linhas: \[", spec, re.S)
    if not caso:
        return None
    literais = re.findall(r"'((?:[^'\\\n]|\\.)*)'|\"((?:[^\"\\\n]|\\.)*)\"", caso.group(1))
    texto = "".join(simples or duplas for simples, duplas in literais)
    escapes = {"n": "\n", "u00a0": "\u00a0"}
    return re.sub(r"\\(u00a0|.)", lambda m: escapes.get(m.group(1), m.group(1)), texto)


def check_fixtures() -> None:
    spec = SPEC.read_text(encoding="utf-8") if SPEC.exists() else ""
    problemas = []
    for nome in CASOS:
        arquivo = FIXTURES_DIR / nome
        if not arquivo.exists():
            problemas.append(f"{nome}: ausente")
        elif conteudo_no_spec(spec, nome) != arquivo.read_text(encoding="utf-8"):
            problemas.append(f"{nome}: conteúdo diferente do spec")
    record(f"{len(CASOS)} extratos sintéticos, iguais aos do spec", not problemas, "; ".join(problemas))


def rodar_testes() -> None:
    proc = subprocess.run(
        [
            "npx", "ng", "test", "--watch=false",
            "--include", "src/app/services/csv-parser*.spec.ts",
            "--include", "src/app/linhas-ignoradas/*.spec.ts",
        ],
        cwd=PROJECT, capture_output=True, text=True, timeout=300,
    )
    saida = re.sub(r"\x1b\[[0-9;]*m", "", proc.stdout + proc.stderr)
    m = re.search(r"Tests\s+(\d+) passed", saida)
    ok = proc.returncode == 0 and m is not None and int(m.group(1)) >= len(CASOS)
    record("testes do leitor e do aviso passam", ok, f"{m.group(1)} testes" if ok and m else saida[-800:])


def porta_livre(porta: int) -> bool:
    for _ in range(10):
        proc = subprocess.run(["ss", "-ltn"], capture_output=True, text=True)
        if not re.search(rf":{porta}\b", proc.stdout):
            return True
        time.sleep(0.2)
    return False


def rodar_e2e() -> None:
    proc = subprocess.run(
        ["node", str(SCRIPT_E2E)], cwd=PROJECT, capture_output=True, text=True, timeout=180
    )
    saida = proc.stdout + proc.stderr
    print("\n--- saída do e2e-linhas-ignoradas.mjs ---")
    print(saida)
    m = re.search(r"Score:\s*(\d+)/(\d+)", saida)
    ok_count, total = (int(m.group(1)), int(m.group(2))) if m else (0, 0)
    verde = proc.returncode == 0 and total >= 20 and ok_count == total
    record(f"e2e das linhas ignoradas verde ({ok_count}/{total})", verde, "" if verde else saida[-500:])
    if os.environ.get("EVALS_SHARED_SERVER_PORT"):
        record("servidor compartilhado da bateria", True, "porta conferida no fim por run-evals.mjs")
    else:
        record("porta do e2e livre depois", porta_livre(PORT))


def main() -> int:
    exigir_playwright_ou_pular(PROJECT, __file__)
    check_fixtures()
    rodar_testes()
    rodar_e2e()

    total = len(results)
    ok_count = sum(1 for _, ok, _ in results if ok)
    print(f"\nScore: {ok_count}/{total}")
    return 0 if ok_count == total else 1


if __name__ == "__main__":
    sys.exit(main())
