#!/usr/bin/env python3
"""Eval: duas abas abertas ou armazenamento cheio não fazem perder dados.

Critérios (definidos antes de medir):
1. `PersistenceService` escuta o evento `storage`, grava juntando com o que está
   no disco e guarda em outra chave o que não soube ler; o aviso de
   armazenamento cheio tem o botão "Baixar cópia".
2. `duas-abas.spec.ts` cobre transações, "Apagar tudo", desfazer, os demais
   dados, dado de versão futura e armazenamento cheio.
3. `node scripts/e2e-duas-abas.mjs` sai 100% verde num Chromium real, com 2
   abas no mesmo navegador.
4. Zero-serving: a porta do e2e fica livre depois de rodar.

Uso: python3 scripts/eval_duas_abas.py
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

SCRIPT_E2E = PROJECT / "scripts" / "e2e-duas-abas.mjs"
PORT = 4335
MINIMO_ASSERTS = 18

results: list[tuple[str, bool, str]] = []


def record(name: str, ok: bool, detail: str = "") -> None:
    results.append((name, ok, detail))
    status = "OK" if ok else "FALHOU"
    print(f"[{status}] {name}" + (f" — {detail}" if detail else ""))


def check_codigo() -> None:
    servico = (PROJECT / "src/app/services/persistence.service.ts").read_text(encoding="utf-8")
    html = (PROJECT / "src/app/app.html").read_text(encoding="utf-8")
    checks = {
        "escuta o evento storage": "addEventListener('storage'" in servico,
        "grava juntando com o disco": "juntar(estado.base, lido.valor, valor)" in servico,
        "guarda o que não soube ler": "guardarCopia(chave, bruto)" in servico,
        "botão Baixar cópia no aviso": 'data-testid="botao-baixar-copia-armazenamento"' in html,
    }
    record("gravação junta com o que as outras abas salvaram", all(checks.values()), str(checks))


def check_specs() -> None:
    texto = (PROJECT / "src/app/duas-abas.spec.ts").read_text(encoding="utf-8")
    casos = [
        "Duas abas — transações",
        "Duas abas — \"Apagar tudo\"",
        "Duas abas — desfazer",
        "Duas abas — regras, categorias, metas, orçamento",
        "Dado que esta versão não sabe ler",
        "Armazenamento cheio",
    ]
    faltando = [caso for caso in casos if caso not in texto]
    record("specs cobrem duas abas, versão futura e armazenamento cheio", not faltando, f"faltando={faltando}")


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
    print("\n--- saída do e2e-duas-abas.mjs ---")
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
