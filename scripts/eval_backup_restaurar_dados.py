#!/usr/bin/env python3
"""Eval: painel "Seus dados" (app-backup-dados) -- backup completo e restauração.

Critérios (definidos antes de avaliar, Protocolo Gerador-Avaliador):
1. `node scripts/e2e-backup-restaurar-dados.mjs` cobre, em Chromium real e só
   com teclado (Tab/Enter, sem mouse):
   - "Baixar cópia" gera um `.json` com versão do formato e os 5 campos
     (transações, regras, categorias, metas, preferências);
   - restaurar esse MESMO arquivo num perfil de navegador novo (storage
     isolado = outro aparelho) reproduz o mesmo número de transações;
   - reimportar o mesmo arquivo no modo "juntar" (padrão) não duplica nada;
   - arquivo de versão futura é recusado com mensagem clara, sem mudar nada;
   - JSON quebrado é recusado com mensagem clara, sem mudar nada.
2. Roda verde (todas as asserções OK).
3. Zero-serving: a porta usada pelo e2e (padrão 4332) fica livre depois.
4. `ng test` (specs de backup.service.ts) passa 100% -- cobertura unitária
   complementar ao e2e (ida e volta completa, juntar sem duplicar, versão
   futura, JSON corrompido, arquivo vazio).

Uso: python3 scripts/eval_backup_restaurar_dados.py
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
SCRIPT = PROJECT / "scripts" / "e2e-backup-restaurar-dados.mjs"
PORT = 4332
MINIMO_ASSERTS = 15
ANSI_PATTERN = re.compile(r"\x1b\[[0-9;]*m")

results: list[tuple[str, bool, str]] = []


def sem_ansi(texto: str) -> str:
    return ANSI_PATTERN.sub("", texto)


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
                "--include=src/app/services/backup.service.spec.ts",
                "--watch=false",
            ],
            cwd=PROJECT,
            capture_output=True,
            text=True,
            timeout=180,
        )
        saida = sem_ansi(proc.stdout + proc.stderr)
        print("\n--- saída de `ng test` (specs de backup.service.ts) ---")
        print(saida[-3000:])
        m = re.search(r"Tests\s+(\d+) passed \((\d+)\)", saida)
        if m:
            passados, total = int(m.group(1)), int(m.group(2))
            ok = proc.returncode == 0 and passados == total and total > 0
            record("ng test (backup.service) passa 100%", ok, f"{passados}/{total} testes")
        else:
            record("ng test (backup.service) passa 100%", False, saida[-500:])
    except subprocess.TimeoutExpired:
        record("ng test (backup.service) passa 100%", False, "timeout")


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
        f"pelo menos {MINIMO_ASSERTS} asserts no e2e (cobre baixar, restaurar em outro perfil, juntar sem duplicar, versão futura e json quebrado)",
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
