#!/usr/bin/env python3
"""Eval: histórico de importações, com "Desfazer" em cada uma.

Critérios:
1. O painel é um componente próprio, com o seu CSS, e o histórico entra na
   cópia de segurança e no "Apagar tudo".
2. A spec cobre registro, desfazer, Ctrl+Z, duas abas, cópia de segurança e
   dado salvo antes de o histórico existir.
3. `node scripts/e2e-historico-importacoes.mjs` sai 100% verde num Chromium
   real: 2 importações, desfazer a 1a, recarregar, teclado, axe e 360px.
4. Zero-serving: a porta do e2e fica livre depois de rodar.

Uso: python3 scripts/eval_historico_importacoes.py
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

SCRIPT_E2E = PROJECT / "scripts" / "e2e-historico-importacoes.mjs"
PORT = 4347
MINIMO_ASSERTS = 24

results: list[tuple[str, bool, str]] = []


def record(name: str, ok: bool, detail: str = "") -> None:
    results.append((name, ok, detail))
    status = "OK" if ok else "FALHOU"
    print(f"[{status}] {name}" + (f" — {detail}" if detail else ""))


def ler(caminho: str) -> str:
    return (PROJECT / "src/app" / caminho).read_text(encoding="utf-8")


def check_codigo() -> None:
    checks = {
        "componente com CSS próprio": (PROJECT / "src/app/historico-importacoes/historico-importacoes.css").is_file()
        and "historico-" not in ler("app.css"),
        "cópia de segurança": "importacoes: this.importacoes()" in ler("backup-dados/backup-dados.ts"),
        "dado guardado (e apagado) com os outros": "importacoes: []," in ler("services/persistence.service.ts"),
    }
    record("componente próprio, na cópia de segurança e no apagar tudo", all(checks.values()), str(checks))


def check_specs() -> None:
    texto = ler("historico-importacoes/historico-importacoes.spec.ts")
    grupos = ["registro", "desfazer uma importação", "Ctrl+Z depois", "com duas abas", "cópia de segurança", "painel do histórico"]
    faltando = [g for g in grupos if not re.search(rf"describe\('[^']*{re.escape(g)}", texto)]
    if "antes do histórico" not in texto:
        faltando.append("antes do histórico")
    record("a spec cobre cada interação", not faltando, f"faltando={faltando}")


def porta_livre(porta: int) -> bool:
    for tentativa in range(10):
        proc = subprocess.run(["ss", "-ltn"], capture_output=True, text=True)
        if not re.search(rf":{porta}\b", proc.stdout):
            return True
        if tentativa < 9:
            time.sleep(0.2)
    return False


def rodar_e2e() -> None:
    proc = subprocess.run(["node", str(SCRIPT_E2E)], cwd=PROJECT, capture_output=True, text=True, timeout=180)
    saida = proc.stdout + proc.stderr
    print("\n--- saída do e2e-historico-importacoes.mjs ---")
    print(saida)
    m = re.search(r"Score:\s*(\d+)/(\d+)", saida)
    ok_count, total = (int(m.group(1)), int(m.group(2))) if m else (0, 0)
    verde = proc.returncode == 0 and total > 0 and ok_count == total
    record(f"e2e 100% verde ({ok_count}/{total})", verde, "" if verde else saida[-800:])
    record(f"pelo menos {MINIMO_ASSERTS} asserts no e2e", total >= MINIMO_ASSERTS, f"total={total}")
    if os.environ.get("EVALS_SHARED_SERVER_PORT"):
        record("zero-serving (servidor compartilhado da bateria)", True, "porta provada no fim por run-evals.mjs")
    else:
        record("porta do e2e livre depois (zero-serving)", porta_livre(PORT))


def main() -> int:
    check_codigo()
    check_specs()
    rodar_e2e()

    total = len(results)
    ok_count = sum(1 for _, ok, _ in results if ok)
    print(f"\nScore: {ok_count}/{total}")
    return 0 if ok_count == total else 1


if __name__ == "__main__":
    sys.exit(main())
