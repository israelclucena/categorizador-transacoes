#!/usr/bin/env python3
"""Eval: navegação por teclado entre linhas da tabela + troca/desfazer de
categoria no categorizador-transacoes.

Critérios (definidos antes de rodar, Protocolo Gerador-Avaliador):
1. `node scripts/e2e-navegacao-linhas-teclado.mjs` cobre, em Chromium real:
   - ↑/↓ movem o foco entre linhas (tabindex roving), Enter na linha focada
     abre o seletor de categoria dela;
   - a troca de categoria só com teclado funciona de ponta a ponta (chip
     "editada" + aria-live + regra aprendida), sem o foco cair no <body>;
   - 1 ÚNICA troca de categoria (teclado) + 1 ÚNICO Ctrl+Z volta à categoria
     original — o `change` duplicado do `md-outlined-select` já não empilha
     a correção 2x no UndoService, então este script não tolera mais retry
     (ver e2e-navegacao-linhas-teclado.mjs, bloco de Ctrl+Z).
2. Roda verde (todas as asserções OK) em 2 rodadas consecutivas, não só
   uma (detecta flake, igual aos demais evals de e2e do projeto).
3. Zero-serving: a porta usada pelo e2e (padrão 4326) fica livre depois de
   cada rodada.

Este script estava órfão (nenhum eval_*.py o chamava, então run-evals.mjs
nunca o rodava) -- era exatamente onde o bug do `change` duplicado tinha
sido descoberto e contornado com um retry de Ctrl+Z, removido junto com
este eval.

Uso: python3 scripts/eval_navegacao_linhas_teclado.py
"""
from __future__ import annotations

import os
import re
import subprocess
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

PROJECT = Path(__file__).resolve().parent.parent

from ng_m3_root import exigir_playwright_ou_pular  # noqa: E402

# Sem Playwright este eval FALHA aqui (ou pula, só com EVALS_PERMITIR_PULO=1).
exigir_playwright_ou_pular(PROJECT, __file__)
SCRIPT = PROJECT / "scripts" / "e2e-navegacao-linhas-teclado.mjs"
PORT = 4326
MINIMO_ASSERTS = 15

results: list[tuple[str, bool, str]] = []


def record(name: str, ok: bool, detail: str = "") -> None:
    results.append((name, ok, detail))
    status = "OK" if ok else "FALHOU"
    print(f"[{status}] {name}" + (f" — {detail}" if detail else ""))


def porta_livre(porta: int) -> bool:
    for tentativa in range(10):
        proc = subprocess.run(["ss", "-ltn"], capture_output=True, text=True)
        livre = f":{porta} " not in proc.stdout and not re.search(rf":{porta}\b", proc.stdout)
        if livre:
            return True
        if tentativa < 9:
            time.sleep(0.2)
    return False


def checar_zero_serving(porta: int) -> tuple[bool, str]:
    # Dentro da bateria (run-evals.mjs), o servidor é o compartilhado --
    # checar a porta aqui testaria o servidor ERRADO; isolado, este e2e
    # ainda sobe/derruba sozinho e a checagem continua real.
    if os.environ.get("EVALS_SHARED_SERVER_PORT"):
        return True, "servidor compartilhado da bateria (zero-serving provado no fim por run-evals.mjs)"
    return porta_livre(porta), ""


def rodar_e2e(rodada: int) -> tuple[bool, int, int]:
    proc = subprocess.run(
        ["node", str(SCRIPT)],
        cwd=PROJECT,
        capture_output=True,
        text=True,
        timeout=180,
    )
    saida = proc.stdout + proc.stderr
    print(f"\n--- rodada {rodada}: saída do e2e ---")
    print(saida)

    m = re.search(r"Score:\s*(\d+)/(\d+)", saida)
    ok_count, total = (int(m.group(1)), int(m.group(2))) if m else (0, 0)
    verde = proc.returncode == 0 and total > 0 and ok_count == total
    return verde, ok_count, total


def main() -> int:
    record("script e2e de navegação por teclado existe", SCRIPT.exists(), str(SCRIPT))
    if not SCRIPT.exists():
        print(f"\nScore: {sum(1 for _, ok, _ in results if ok)}/{len(results)}")
        return 1

    # As duas rodadas são independentes (cada uma abre o seu navegador). Com o servidor da bateria rodam juntas;
    # sem ele, uma de cada vez, porque cada uma sobe o próprio servidor na mesma porta.
    with ThreadPoolExecutor(2 if os.environ.get("EVALS_SHARED_SERVER_PORT") else 1) as rodadas:
        (verde1, ok1, total1), (verde2, ok2, total2) = rodadas.map(rodar_e2e, (1, 2))
    record(f"rodada 1 verde ({ok1}/{total1})", verde1, "" if verde1 else f"ok={ok1} total={total1}")
    ok_porta1, detalhe_porta1 = checar_zero_serving(PORT)
    record("rodada 1: porta do e2e livre depois (zero-serving)", ok_porta1, detalhe_porta1)

    record(f"rodada 2 verde ({ok2}/{total2})", verde2, "" if verde2 else f"ok={ok2} total={total2}")
    ok_porta2, detalhe_porta2 = checar_zero_serving(PORT)
    record("rodada 2: porta do e2e livre depois (zero-serving)", ok_porta2, detalhe_porta2)

    record(
        f"pelo menos {MINIMO_ASSERTS} asserts no e2e",
        total1 >= MINIMO_ASSERTS and total2 >= MINIMO_ASSERTS,
        f"total1={total1} total2={total2}",
    )

    total = len(results)
    ok_count = sum(1 for _, ok, _ in results if ok)
    print(f"\nScore: {ok_count}/{total}")
    return 0 if ok_count == total else 1


if __name__ == "__main__":
    sys.exit(main())
