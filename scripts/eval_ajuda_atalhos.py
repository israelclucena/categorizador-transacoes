#!/usr/bin/env python3
"""Eval: painel "Como usar" + atalhos de teclado.

Critérios (definidos antes de implementar, Protocolo Gerador-Avaliador):
1. `npm run lint` (eslint, inclui a11y do Angular) passa sem erro.
2. `npm test` (vitest) passa 100% — inclui os specs novos de
   AjudaService e do painel de ajuda em App, sem quebrar os preexistentes.
3. `npm run build` (produção) passa.
4. `node scripts/e2e-ajuda-atalhos.mjs` cobre em Chromium real: abertura
   automática na primeira visita, os 4 passos, a lista de atalhos,
   contraste AA, ausência de overflow em 360px, não-reabertura depois de
   fechado uma vez, reabertura pelo botão "Ajuda" e pelo atalho "?",
   fechamento por Esc/clique fora/botão de fechar, e o guard que ignora
   "?" com foco num campo editável — com no mínimo 15 asserts, e roda
   verde em 2 rodadas consecutivas (detecta flake).
5. Zero-serving: a porta usada pelo e2e fica livre depois de cada rodada.
6. O screenshot 360px do painel de ajuda existe e foi gerado nesta rodada
   (mtime recente).

Uso: python3 scripts/eval_ajuda_atalhos.py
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
SCRIPT = PROJECT / "scripts" / "e2e-ajuda-atalhos.mjs"
PORT = 4325
MINIMO_ASSERTS = 15

results: list[tuple[str, bool, str]] = []


def record(name: str, ok: bool, detail: str = "") -> None:
    results.append((name, ok, detail))
    status = "OK" if ok else "FALHOU"
    print(f"[{status}] {name}" + (f" — {detail}" if detail else ""))


def run_cmd(name: str, cmd: list[str], timeout: int) -> bool:
    try:
        proc = subprocess.run(cmd, cwd=PROJECT, capture_output=True, text=True, timeout=timeout)
        ok = proc.returncode == 0
        detail = "" if ok else (proc.stdout[-1000:] + proc.stderr[-1000:])
        record(f"comando `{name}` passa", ok, detail)
        return ok
    except subprocess.TimeoutExpired:
        record(f"comando `{name}` passa", False, "timeout")
        return False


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
    print(f"\n--- rodada {rodada}: saída do e2e-ajuda-atalhos ---")
    print(saida)

    m = re.search(r"Score:\s*(\d+)/(\d+)", saida)
    ok_count, total = (int(m.group(1)), int(m.group(2))) if m else (0, 0)
    verde = proc.returncode == 0 and total > 0 and ok_count == total
    return verde, ok_count, total


def check_screenshot() -> None:
    limite = time.time() - 900  # gerado nos últimos 15min desta rodada
    p = PROJECT / "docs" / "screenshots" / "mobile-360-ajuda.png"
    if not p.exists():
        record("screenshot 360px do painel de ajuda existe", False, "arquivo ausente")
        return
    desatualizado = p.stat().st_mtime < limite
    record(
        "screenshot 360px do painel de ajuda existe e foi regenerado nesta rodada",
        not desatualizado,
        "" if not desatualizado else "mtime antigo",
    )


def main() -> int:
    run_cmd("npm run lint", ["npm", "run", "lint"], timeout=120)
    run_cmd("npm test -- --watch=false", ["npm", "test", "--", "--watch=false"], timeout=180)
    run_cmd("npm run build", ["npm", "run", "build"], timeout=180)

    record("script e2e-ajuda-atalhos.mjs existe", SCRIPT.exists(), str(SCRIPT))
    if SCRIPT.exists():
        verde1, ok1, total1 = rodar_e2e(1)
        record(f"e2e-ajuda-atalhos rodada 1 verde ({ok1}/{total1})", verde1, "" if verde1 else f"ok={ok1} total={total1}")
        ok_porta1, detalhe_porta1 = checar_zero_serving(PORT)
        record("rodada 1: porta do e2e livre depois (zero-serving)", ok_porta1, detalhe_porta1)

        verde2, ok2, total2 = rodar_e2e(2)
        record(f"e2e-ajuda-atalhos rodada 2 verde ({ok2}/{total2})", verde2, "" if verde2 else f"ok={ok2} total={total2}")
        ok_porta2, detalhe_porta2 = checar_zero_serving(PORT)
        record("rodada 2: porta do e2e livre depois (zero-serving)", ok_porta2, detalhe_porta2)

        record(
            f"pelo menos {MINIMO_ASSERTS} asserts no e2e-ajuda-atalhos",
            total1 >= MINIMO_ASSERTS and total2 >= MINIMO_ASSERTS,
            f"total1={total1} total2={total2}",
        )

    check_screenshot()

    total = len(results)
    ok_count = sum(1 for _, ok, _ in results if ok)
    print(f"\nScore: {ok_count}/{total}")
    return 0 if ok_count == total else 1


if __name__ == "__main__":
    sys.exit(main())
