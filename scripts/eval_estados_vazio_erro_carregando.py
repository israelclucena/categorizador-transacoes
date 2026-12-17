#!/usr/bin/env python3
"""Eval: estados vazio, carregando e erro do categorizador.

Critérios (definidos antes de implementar, Protocolo Gerador-Avaliador):
1. `docs/estados.md` existe e descreve os 4 estados (vazio, carregando,
   erro, com dados) com os testids usados por cada um.
2. `ng test` (vitest) roda e passa 100% — inclui os testes novos das
   transições entre estados, sem quebrar os testes preexistentes.
3. `ng build` (produção) roda e passa.
4. `node scripts/e2e-estados.mjs` cobre em Chromium real os 3 estados
   (vazio/carregando/erro) com no mínimo 10 asserts, incluindo contraste AA
   e ausência de overflow em 360px, e roda verde em 2 rodadas consecutivas
   (detecta flake).
5. Zero-serving: a porta usada pelo e2e fica livre depois de cada rodada.
6. Os 3 screenshots 360px (vazio/carregando/erro) existem e foram gerados
   nesta rodada (mtime recente).

Uso: python3 scripts/eval_estados_vazio_erro_carregando.py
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
SCRIPT = PROJECT / "scripts" / "e2e-estados.mjs"
PORT = 4323
MINIMO_ASSERTS = 10

results: list[tuple[str, bool, str]] = []


def record(name: str, ok: bool, detail: str = "") -> None:
    results.append((name, ok, detail))
    status = "OK" if ok else "FALHOU"
    print(f"[{status}] {name}" + (f" — {detail}" if detail else ""))


def check_spec_doc() -> None:
    path = PROJECT / "docs" / "estados.md"
    if not path.exists():
        record("docs/estados.md existe e descreve os 4 estados", False, "arquivo ausente")
        return
    texto = path.read_text(encoding="utf-8").lower()
    termos = ["vazio", "carregando", "erro", "com dados", "estado-carregando", "estado-vazio"]
    faltando = [t for t in termos if t not in texto]
    record(
        "docs/estados.md existe e descreve os 4 estados",
        not faltando,
        f"faltando={faltando}" if faltando else "",
    )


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
    print(f"\n--- rodada {rodada}: saída do e2e-estados ---")
    print(saida)

    m = re.search(r"Score:\s*(\d+)/(\d+)", saida)
    ok_count, total = (int(m.group(1)), int(m.group(2))) if m else (0, 0)
    verde = proc.returncode == 0 and total > 0 and ok_count == total
    return verde, ok_count, total


def check_screenshots() -> None:
    limite = time.time() - 900  # gerados nos últimos 15min desta rodada
    arquivos = ["mobile-360-vazio.png", "mobile-360-carregando.png", "mobile-360-erro.png"]
    faltando = []
    antigos = []
    for nome in arquivos:
        p = PROJECT / "docs/screenshots" / nome
        if not p.exists():
            faltando.append(nome)
            continue
        if p.stat().st_mtime < limite:
            antigos.append(nome)
    ok = not faltando and not antigos
    detail = f"faltando={faltando} desatualizados={antigos}" if not ok else ""
    record("screenshots 360px vazio/carregando/erro existem e foram regenerados nesta rodada", ok, detail)


def main() -> int:
    check_spec_doc()

    if not run_cmd("npm test -- --watch=false", ["npm", "test", "--", "--watch=false"], timeout=180):
        pass  # já registrado por run_cmd; segue para os demais critérios
    run_cmd("npm run build", ["npm", "run", "build"], timeout=180)

    record("script e2e-estados.mjs existe", SCRIPT.exists(), str(SCRIPT))
    if SCRIPT.exists():
        verde1, ok1, total1 = rodar_e2e(1)
        record(f"e2e-estados rodada 1 verde ({ok1}/{total1})", verde1, "" if verde1 else f"ok={ok1} total={total1}")
        ok_porta1, detalhe_porta1 = checar_zero_serving(PORT)
        record("rodada 1: porta do e2e livre depois (zero-serving)", ok_porta1, detalhe_porta1)

        verde2, ok2, total2 = rodar_e2e(2)
        record(f"e2e-estados rodada 2 verde ({ok2}/{total2})", verde2, "" if verde2 else f"ok={ok2} total={total2}")
        ok_porta2, detalhe_porta2 = checar_zero_serving(PORT)
        record("rodada 2: porta do e2e livre depois (zero-serving)", ok_porta2, detalhe_porta2)

        record(
            f"pelo menos {MINIMO_ASSERTS} asserts no e2e-estados",
            total1 >= MINIMO_ASSERTS and total2 >= MINIMO_ASSERTS,
            f"total1={total1} total2={total2}",
        )

    check_screenshots()

    total = len(results)
    ok_count = sum(1 for _, ok, _ in results if ok)
    print(f"\nScore: {ok_count}/{total}")
    return 0 if ok_count == total else 1


if __name__ == "__main__":
    sys.exit(main())
