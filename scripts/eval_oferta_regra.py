#!/usr/bin/env python3
"""Eval: oferecer criar regra generalizada ao corrigir categoria na mão.

Critérios (definidos antes de avaliar, Protocolo Gerador-Avaliador):
1. `node scripts/e2e-oferta-regra.mjs` cobre, em Chromium real e só com
   teclado (Tab/Enter/ArrowDown/Ctrl+Z):
   - corrigir a categoria de uma transação mostra a oferta "Aplicar a
     todas com <trecho>?" com o trecho sem o número de documento e a
     contagem de transações que seriam reclassificadas, anunciada na
     região aria-live;
   - "Criar regra" reclassifica na hora as transações que casam o trecho
     (e só essas) e fica desfazível por Ctrl+Z (regra volta ao padrão
     exato, transações voltam à categoria automática);
   - "Agora não" fecha a oferta e não insiste de novo na mesma sessão
     para o mesmo trecho;
   - 360px sem overflow horizontal com a oferta visível.
2. Roda verde (todas as asserções OK).
3. Zero-serving: a porta usada pelo e2e (padrão 4328) fica livre depois.
4. `ng test` (specs do trecho sugerido, da regra e do componente) passa
   100% -- cobertura unitária complementar ao e2e.

Uso: python3 scripts/eval_oferta_regra.py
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

exigir_playwright_ou_pular(PROJECT, __file__)
SCRIPT = PROJECT / "scripts" / "e2e-oferta-regra.mjs"
PORT = 4328
MINIMO_ASSERTS = 14

results: list[tuple[str, bool, str]] = []
ANSI_PATTERN = re.compile(r"\x1b\[[0-9;]*m")


def sem_ansi(texto: str) -> str:
    return ANSI_PATTERN.sub("", texto)


def record(name: str, ok: bool, detail: str = "") -> None:
    results.append((name, ok, detail))
    status = "OK" if ok else "FALHOU"
    print(f"[{status}] {name}" + (f" — {detail}" if detail else ""))


def porta_livre(porta: int) -> bool:
    for tentativa in range(10):
        proc = subprocess.run(["ss", "-ltn"], capture_output=True, text=True)
        livre = not re.search(rf":{porta}\b", proc.stdout)
        if livre:
            return True
        if tentativa < 9:
            time.sleep(0.2)
    return False


def checar_zero_serving(porta: int) -> tuple[bool, str]:
    if os.environ.get("EVALS_SHARED_SERVER_PORT"):
        return True, "servidor compartilhado da bateria (zero-serving provado no fim por run-evals.mjs)"
    return porta_livre(porta), ""


def rodar_e2e() -> tuple[bool, int, int, str]:
    proc = subprocess.run(
        ["node", str(SCRIPT)],
        cwd=PROJECT,
        capture_output=True,
        text=True,
        timeout=180,
    )
    saida = proc.stdout + proc.stderr
    print("\n--- saída do e2e ---")
    print(saida)

    m = re.search(r"Score:\s*(\d+)/(\d+)", saida)
    ok_count, total = (int(m.group(1)), int(m.group(2))) if m else (0, 0)
    verde = proc.returncode == 0 and total > 0 and ok_count == total
    return verde, ok_count, total, saida


def run_ng_test() -> None:
    try:
        proc = subprocess.run(
            [
                "npx",
                "ng",
                "test",
                "--include=src/app/app.spec.ts",
                "--include=src/app/services/sugestao-regra.service.spec.ts",
                "--include=src/app/services/rules.service.spec.ts",
                "--watch=false",
            ],
            cwd=PROJECT,
            capture_output=True,
            text=True,
            timeout=180,
        )
        saida = sem_ansi(proc.stdout + proc.stderr)
        print("\n--- saída de `ng test` (specs do trecho sugerido, da regra e do componente) ---")
        print(saida[-3000:])
        m = re.search(r"Tests\s+(\d+) passed \((\d+)\)", saida)
        if m:
            passados, total = int(m.group(1)), int(m.group(2))
            ok = proc.returncode == 0 and passados == total and total > 0
            record("ng test (sugestao-regra + rules.service + app) passa 100%", ok, f"{passados}/{total} testes")
        else:
            record("ng test (sugestao-regra + rules.service + app) passa 100%", False, saida[-500:])
    except subprocess.TimeoutExpired:
        record("ng test (sugestao-regra + rules.service + app) passa 100%", False, "timeout")


def main() -> int:
    record("script e2e existe", SCRIPT.exists(), str(SCRIPT))
    if not SCRIPT.exists():
        print(f"\nScore: {sum(1 for _, ok, _ in results if ok)}/{len(results)}")
        return 1

    verde, ok_e2e, total_e2e, _saida = rodar_e2e()
    record(f"e2e verde ({ok_e2e}/{total_e2e})", verde, "" if verde else f"ok={ok_e2e} total={total_e2e}")
    ok_porta, detalhe_porta = checar_zero_serving(PORT)
    record("porta do e2e livre depois (zero-serving)", ok_porta, detalhe_porta)
    record(
        f"pelo menos {MINIMO_ASSERTS} asserts no e2e (cobre oferta, criar regra, desfazer, agora-não, 360px)",
        total_e2e >= MINIMO_ASSERTS,
        f"total={total_e2e}",
    )

    run_ng_test()

    total = len(results)
    ok_count = sum(1 for _, ok, _ in results if ok)
    print(f"\nScore: {ok_count}/{total}")
    return 0 if ok_count == total else 1


if __name__ == "__main__":
    sys.exit(main())
