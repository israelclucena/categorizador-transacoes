#!/usr/bin/env python3
"""Eval: bloco "Todo mês" (cobranças recorrentes/assinaturas) no resumo.

Critérios (Protocolo Gerador-Avaliador, definidos antes de medir):
1. RecorrenciaService existe e expõe `detectarRecorrentes` (agrupa por descrição
   normalizada sem dígitos, exige meses de calendário consecutivos e valor
   parecido dentro de tolerância) e `normalizarDescricaoRecorrente`.
2. Spec unitário cobre normalização, tolerância, mês faltando no meio, valor
   que sobe (aviso) e item dispensado.
3. Componente próprio (`recorrentes/`) com CSS próprio, dentro do limite de
   16 kB (budget do angular.json), sem crescer `app.css`.
4. "Não é recorrente" persiste a escolha via PersistenceService (localStorage),
   mesmo padrão do MetasService.
5. `node scripts/e2e-recorrentes.mjs` importa 3 meses sintéticos, confere
   detecção/total/aviso/dispensa por teclado/persistência e sai 100% verde
   num Chromium real.
6. Zero-serving: a porta do e2e fica livre depois de rodar.
7. Fixture nova (`fixtures/recorrentes/`) é sintética (sem dado real).

Uso: python3 scripts/eval_recorrentes.py
"""
from __future__ import annotations

import re
import subprocess
import sys
import time
from pathlib import Path

PROJECT = Path(__file__).resolve().parent.parent

from ng_m3_root import exigir_playwright_ou_pular  # noqa: E402

exigir_playwright_ou_pular(PROJECT, __file__)

SCRIPT_E2E = PROJECT / "scripts" / "e2e-recorrentes.mjs"
FIXTURES_DIR = PROJECT / "fixtures" / "recorrentes"
PORT = 4332
LIMITE_CSS_BYTES = 16 * 1024

SECRET_PATTERN = re.compile(
    r"senha\s*[:=]|password\s*[:=]|secret\s*[:=]|api[_-]?key\s*[:=]"
    r"|BEGIN (RSA|OPENSSH|PRIVATE) KEY|AKIA[0-9A-Z]{16}"
    r"|[A-Za-z0-9._%+-]+@gmail\.com|[0-9]{3}\.[0-9]{3}\.[0-9]{3}-[0-9]{2}",
    re.IGNORECASE,
)

results: list[tuple[str, bool, str]] = []


def record(name: str, ok: bool, detail: str = "") -> None:
    results.append((name, ok, detail))
    status = "OK" if ok else "FALHOU"
    print(f"[{status}] {name}" + (f" — {detail}" if detail else ""))


def check_servico() -> None:
    path = PROJECT / "src/app/services/recorrencia.service.ts"
    if not path.exists():
        record("RecorrenciaService existe com detectarRecorrentes + normalizarDescricaoRecorrente", False, "arquivo ausente")
        return
    texto = path.read_text(encoding="utf-8")
    checks = {
        "expõe detectarRecorrentes": "export function detectarRecorrentes" in texto,
        "expõe normalizarDescricaoRecorrente": "export function normalizarDescricaoRecorrente" in texto,
        "exige meses consecutivos (cadeia de calendário)": "proximoMes" in texto,
        "tolerância de valor": "TOLERANCIA_VALOR" in texto,
        "persiste dispensados via PersistenceService": "persistence.salvarRecorrentesDispensadas" in texto,
    }
    record("RecorrenciaService existe com detectarRecorrentes + normalizarDescricaoRecorrente", all(checks.values()), str(checks))


def check_spec_unitario() -> None:
    path = PROJECT / "src/app/services/recorrencia.service.spec.ts"
    if not path.exists():
        record("spec unitário cobre normalização, tolerância, mês faltando, valor que sobe e dispensado", False, "arquivo ausente")
        return
    texto = path.read_text(encoding="utf-8").lower()
    checks = {
        "normalização": "normalizardescricaorecorrente" in texto,
        "tolerância": "tolerância" in texto or "tolerancia" in texto,
        "mês faltando no meio": "faltando" in texto,
        "valor que sobe": "sobe" in texto and "subiumaisde10" in texto,
        "item dispensado": "dispensad" in texto,
    }
    record("spec unitário cobre normalização, tolerância, mês faltando, valor que sobe e dispensado", all(checks.values()), str(checks))


def check_componente_proprio() -> None:
    base = PROJECT / "src/app/recorrentes"
    arquivos = ["recorrentes.ts", "recorrentes.html", "recorrentes.css"]
    existem = {nome: (base / nome).exists() for nome in arquivos}
    if not all(existem.values()):
        record("componente recorrentes/ existe (ts+html+css próprios)", False, str(existem))
        return
    record("componente recorrentes/ existe (ts+html+css próprios)", True)

    tamanho_total = sum((base / nome).stat().st_size for nome in arquivos)
    record(
        f"componente dentro do limite de {LIMITE_CSS_BYTES} bytes (budget anyComponentStyle)",
        tamanho_total < LIMITE_CSS_BYTES,
        f"{tamanho_total} bytes",
    )

    app_css = PROJECT / "src/app/app.css"
    tamanho_app_css = app_css.stat().st_size if app_css.exists() else 0
    record("app.css não cresceu demais (abaixo de 25 kB)", tamanho_app_css < 25 * 1024, f"{tamanho_app_css} bytes")


def check_integracao_painel() -> None:
    path = PROJECT / "src/app/painel-analises/painel-analises.html"
    if not path.exists():
        record("painel-analises integra <app-recorrentes>", False, "arquivo ausente")
        return
    texto = path.read_text(encoding="utf-8")
    record("painel-analises integra <app-recorrentes>", "<app-recorrentes" in texto, "")


def check_sem_dados_reais() -> None:
    achados: list[str] = []
    if FIXTURES_DIR.exists():
        for arquivo in FIXTURES_DIR.glob("*"):
            if not arquivo.is_file():
                continue
            texto = arquivo.read_text(encoding="utf-8", errors="ignore")
            if SECRET_PATTERN.search(texto):
                achados.append(str(arquivo.relative_to(PROJECT)))
    record("nenhum dado real/segredo na fixture nova (fixtures/recorrentes/)", not achados, str(achados))


def porta_livre(porta: int) -> bool:
    for tentativa in range(10):
        proc = subprocess.run(["ss", "-ltn"], capture_output=True, text=True)
        livre = not re.search(rf":{porta}\b", proc.stdout)
        if livre:
            return True
        if tentativa < 9:
            time.sleep(0.2)
    return False


def rodar_e2e() -> None:
    if not SCRIPT_E2E.exists():
        record("e2e-recorrentes.mjs existe", False, str(SCRIPT_E2E))
        return
    proc = subprocess.run(
        ["node", str(SCRIPT_E2E)],
        cwd=PROJECT,
        capture_output=True,
        text=True,
        timeout=180,
    )
    saida = proc.stdout + proc.stderr
    print("\n--- saída do e2e-recorrentes.mjs ---")
    print(saida)
    m = re.search(r"Score:\s*(\d+)/(\d+)", saida)
    ok_count, total = (int(m.group(1)), int(m.group(2))) if m else (0, 0)
    verde = proc.returncode == 0 and total > 0 and ok_count == total
    record(
        f"e2e importa 3 meses sintéticos e confere detecção/total/aviso/dispensa/persistência, 100% verde ({ok_count}/{total})",
        verde,
        saida[-800:] if not verde else "",
    )
    record("pelo menos 10 asserts no e2e", total >= 10, f"total={total}")

    import os

    if os.environ.get("EVALS_SHARED_SERVER_PORT"):
        record("zero-serving (servidor compartilhado da bateria)", True, "porta provada no fim por run-evals.mjs")
    else:
        record("porta do e2e livre depois (zero-serving)", porta_livre(PORT), "")


def main() -> int:
    check_servico()
    check_spec_unitario()
    check_componente_proprio()
    check_integracao_painel()
    check_sem_dados_reais()
    rodar_e2e()

    total = len(results)
    ok_count = sum(1 for _, ok, _ in results if ok)
    print(f"\nScore: {ok_count}/{total}")
    return 0 if ok_count == total else 1


if __name__ == "__main__":
    sys.exit(main())
