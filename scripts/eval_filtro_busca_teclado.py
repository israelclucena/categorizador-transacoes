#!/usr/bin/env python3
"""Eval: busca por descrição + filtro de categoria na tabela de transações
do categorizador-transacoes.

Critérios:
1. `node scripts/e2e-filtro-busca-teclado.mjs` cobre, em Chromium real, TUDO
   operado só com teclado (Tab/digitação/seleção, sem page.mouse nem
   .click()):
   - busca por descrição sozinha filtra a tabela e a região aria-live
     anuncia a contagem;
   - filtro de categoria sozinho filtra a tabela para só aquela categoria;
   - busca + categoria combinados aplicam E lógico (recorte menor ou igual
     ao de só um dos dois);
   - estado vazio dedicado quando a busca não encontra nada (sem renderizar
     a tabela), com a região aria-live anunciando contagem zero;
   - botão "Limpar filtros" alcançável por Tab, habilitado com filtro
     ativo, e que ao confirmar com Enter zera busca e categoria e volta a
     mostrar as 15 transações, ficando desabilitado de novo.
2. Roda verde (todas as asserções OK) em 2 rodadas consecutivas, não só
   uma (detecta flake, igual aos demais evals de e2e do projeto).
3. Zero-serving: a porta usada pelo e2e (padrão 4328) fica livre depois de
   cada rodada.

Uso: python3 scripts/eval_filtro_busca_teclado.py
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
SCRIPT = PROJECT / "scripts" / "e2e-filtro-busca-teclado.mjs"
PORT = 4328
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
    record("script e2e de filtro/busca existe", SCRIPT.exists(), str(SCRIPT))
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
