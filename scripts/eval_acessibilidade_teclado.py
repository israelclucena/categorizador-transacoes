#!/usr/bin/env python3
"""Eval: acessibilidade (AA) e navegação por teclado no
categorizador-transacoes.

Critérios (definidos antes de rodar, Protocolo Gerador-Avaliador):
1. `node scripts/e2e-acessibilidade-teclado.mjs` cobre, em Chromium real:
   - axe-core (wcag2a + wcag2aa) nas 2 telas (estado vazio/importação e
     estado carregado com tabela + regras), sem violações "serious" ou
     "critical";
   - o fluxo importar -> corrigir categoria feito SÓ com teclado (Tab/
     Enter/ArrowDown, sem page.mouse nem .click() depois do upload);
   - foco visível (halo de box-shadow) num controle nativo sem estilo M3;
   - anúncio da correção na região aria-live.
2. Roda verde (todas as asserções OK) em 2 rodadas consecutivas, não só
   uma (detecta flake, igual ao eval do fluxo e2e completo).
3. Zero-serving: a porta usada pelo e2e (padrão 4324) fica livre depois
   de cada rodada.

Uso: python3 scripts/eval_acessibilidade_teclado.py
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

# Sem Playwright este eval FALHA aqui (ou pula, só com EVALS_PERMITIR_PULO=1).
exigir_playwright_ou_pular(PROJECT, __file__)
SCRIPT = PROJECT / "scripts" / "e2e-acessibilidade-teclado.mjs"
PORT = 4324
MINIMO_ASSERTS = 10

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
    # Dentro da bateria
    # (run-evals.mjs), run-evals.mjs sobe UM `ng serve` compartilhado e o
    # mantém no ar entre rodadas/evals de propósito -- este e2e não é mais
    # quem sobe/derruba o servidor, então checar a porta aqui testaria o
    # servidor ERRADO. A prova de zero-serving nesse caso é o próprio
    # run-evals.mjs (ele confere a porta livre depois de derrubar no fim
    # da bateria). Isolado (sem a env var), o e2e ainda sobe/derruba
    # sozinho e esta checagem continua real.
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
    record("script e2e de acessibilidade existe", SCRIPT.exists(), str(SCRIPT))
    if not SCRIPT.exists():
        print(f"\nScore: {sum(1 for _, ok, _ in results if ok)}/{len(results)}")
        return 1

    verde1, ok1, total1 = rodar_e2e(1)
    record(f"rodada 1 verde ({ok1}/{total1})", verde1, "" if verde1 else f"ok={ok1} total={total1}")
    ok_porta1, detalhe_porta1 = checar_zero_serving(PORT)
    record("rodada 1: porta do e2e livre depois (zero-serving)", ok_porta1, detalhe_porta1)

    verde2, ok2, total2 = rodar_e2e(2)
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
