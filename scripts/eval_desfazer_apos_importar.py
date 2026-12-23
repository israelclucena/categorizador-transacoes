#!/usr/bin/env python3
"""Eval: desfazer não apaga o que foi importado depois da ação.

Critérios (definidos antes de medir):
1. Nenhum desfazer em `app.ts` devolve a lista inteira de transações de antes
   da ação; "Apagar tudo" e restaurar cópia limpam a pilha de desfazer.
2. `app.spec.ts` cobre cada tipo de ação (correção, regra, categoria, divisão,
   etiqueta, nota) com uma importação entre agir e desfazer.
3. `node scripts/e2e-desfazer-apos-importar.mjs` sai 100% verde num Chromium
   real: etiquetar, importar mais 2, Ctrl+Z, recarregar.
4. Zero-serving: a porta do e2e fica livre depois de rodar.

Uso: python3 scripts/eval_desfazer_apos_importar.py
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

SCRIPT_E2E = PROJECT / "scripts" / "e2e-desfazer-apos-importar.mjs"
PORT = 4334
MINIMO_ASSERTS = 12

results: list[tuple[str, bool, str]] = []


def record(name: str, ok: bool, detail: str = "") -> None:
    results.append((name, ok, detail))
    status = "OK" if ok else "FALHOU"
    print(f"[{status}] {name}" + (f" — {detail}" if detail else ""))


def corpo_do_metodo(texto: str, assinatura: str) -> str:
    inicio = texto.find(assinatura)
    return "" if inicio == -1 else texto[inicio : texto.find("\n  }\n", inicio)]


def check_codigo() -> None:
    texto = (PROJECT / "src/app/app.ts").read_text(encoding="utf-8")
    checks = {
        "nenhum desfazer devolve a lista antiga": "transacoes.set(transacoesAntes)" not in texto
        and "salvarTransacoes(transacoesAntes)" not in texto,
        "apagarTudo limpa a pilha": "undoService.limpar()" in corpo_do_metodo(texto, "\n  apagarTudo("),
        "restaurarBackup limpa a pilha": "undoService.limpar()" in corpo_do_metodo(texto, "\n  restaurarBackup("),
    }
    record("desfazer reverte só o que a ação mudou", all(checks.values()), str(checks))


def check_specs() -> None:
    texto = (PROJECT / "src/app/app.spec.ts").read_text(encoding="utf-8")
    bloco = texto.partition("App — desfazer preserva o que mudou depois da ação")[2].split("\ndescribe(", 1)[0]
    casos = ["correção de categoria:", "regra (", "renomear categoria:", "arquivar categoria:", "dividir", "etiqueta (", "nota:"]
    faltando = [caso for caso in casos if caso not in bloco]
    record("specs cobrem cada tipo de ação com importação no meio", not faltando, f"faltando={faltando}")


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
    print("\n--- saída do e2e-desfazer-apos-importar.mjs ---")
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
