#!/usr/bin/env python3
"""Eval: avisar quando o extrato importado repete transações que já estão na lista.

Critérios (definidos antes de implementar):
1. DuplicatasService existe e expõe `detectarRepetidas`, comparando data+valor+descrição
   normalizada (trim/minúsculas/espaços colapsados) só contra transações já existentes.
2. Spec unitário cobre sobreposição parcial, arquivo idêntico, duas compras legítimas iguais no
   MESMO arquivo (não viram repetição uma da outra) e descrição com espaços/maiúsculas diferentes.
3. App acumula transações entre importações (não substitui a lista inteira) e a prévia de
   importação mostra quantas linhas já estavam na lista, com escolha entre pular (padrão) e
   importar todas mesmo assim.
4. `node scripts/e2e-avisar-transacao-repetida.mjs` importa 2 arquivos sobrepostos, confere que o
   total do mês não dobra, prova a escolha via teclado e sai 100% verde num Chromium real.
5. Zero-serving: a porta do e2e fica livre depois de rodar.
6. Fixtures novas são sintéticas (sem dado real).

Uso: python3 scripts/eval_avisar_transacao_repetida.py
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

SCRIPT_E2E = PROJECT / "scripts" / "e2e-avisar-transacao-repetida.mjs"
FIXTURES_DIR = PROJECT / "fixtures" / "repetidas"
PORT = 4324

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


def check_servico_duplicatas() -> None:
    path = PROJECT / "src/app/services/duplicatas.service.ts"
    if not path.exists():
        record("DuplicatasService existe com detectarRepetidas (data+valor+descrição normalizada)", False, "arquivo ausente")
        return
    texto = path.read_text(encoding="utf-8")
    checks = {
        "expõe detectarRepetidas": "detectarRepetidas" in texto,
        "normaliza descrição (trim/lowercase/colapsa espaços)": "normalizarDescricao" in texto and ".trim()" in texto and ".toLowerCase()" in texto,
        "chave usa data+valor+descrição": "data" in texto and "valor" in texto,
    }
    record("DuplicatasService existe com detectarRepetidas (data+valor+descrição normalizada)", all(checks.values()), str(checks))


def check_spec_unitario() -> None:
    path = PROJECT / "src/app/services/duplicatas.service.spec.ts"
    if not path.exists():
        record("spec unitário cobre sobreposição parcial, arquivo idêntico, iguais no mesmo arquivo e espaços/maiúsculas", False, "arquivo ausente")
        return
    texto = path.read_text(encoding="utf-8").lower()
    checks = {
        "sobreposição parcial": "sobreposi" in texto and "parcial" in texto,
        "arquivo idêntico": "idêntico" in texto or "identico" in texto,
        "iguais legítimas no mesmo arquivo": "mesmo arquivo" in texto,
        "espaços/maiúsculas diferentes": "espaços" in texto or "espacos" in texto,
    }
    record(
        "spec unitário cobre sobreposição parcial, arquivo idêntico, iguais no mesmo arquivo e espaços/maiúsculas",
        all(checks.values()),
        str(checks),
    )


def check_app_acumula_e_avisa() -> None:
    path = PROJECT / "src/app/app.ts"
    if not path.exists():
        record("App acumula transações entre importações e avisa repetidas com escolha pular/todas", False, "arquivo ausente")
        return
    texto = path.read_text(encoding="utf-8")
    checks = {
        "importarCsv soma à lista existente (não substitui)": "...existentes" in texto and "...novas" in texto,
        "detecta repetidas via DuplicatasService": "duplicatasService.detectarRepetidas" in texto,
        "prévia expõe totalRepetidas": "totalRepetidas" in texto,
        "escolha pular (padrão) vs importar todas": "modoImportacaoRepetidas" in texto and "'pular'" in texto and "'todas'" in texto,
    }
    record(
        "App acumula transações entre importações e avisa repetidas com escolha pular/todas",
        all(checks.values()),
        str(checks),
    )


def check_html_acessivel() -> None:
    path = PROJECT / "src/app/app.html"
    if not path.exists():
        record("HTML usa <input type=radio> nativo (navegável por teclado) para a escolha", False, "arquivo ausente")
        return
    texto = path.read_text(encoding="utf-8")
    checks = {
        "aviso de repetidas tem data-testid": 'data-testid="aviso-transacoes-repetidas"' in texto,
        "radio nativo para pular": 'data-testid="opcao-pular-repetidas"' in texto and 'type="radio"' in texto,
        "radio nativo para importar todas": 'data-testid="opcao-importar-todas-repetidas"' in texto,
    }
    record("HTML usa <input type=radio> nativo (navegável por teclado) para a escolha", all(checks.values()), str(checks))


def check_sem_dados_reais() -> None:
    achados: list[str] = []
    if FIXTURES_DIR.exists():
        for arquivo in FIXTURES_DIR.glob("*"):
            if not arquivo.is_file():
                continue
            texto = arquivo.read_text(encoding="utf-8", errors="ignore")
            if SECRET_PATTERN.search(texto):
                achados.append(str(arquivo.relative_to(PROJECT)))
    record("nenhum dado real/segredo nas fixtures novas (fixtures/repetidas/)", not achados, str(achados))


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
        record("e2e-avisar-transacao-repetida.mjs existe", False, str(SCRIPT_E2E))
        return
    proc = subprocess.run(
        ["node", str(SCRIPT_E2E)],
        cwd=PROJECT,
        capture_output=True,
        text=True,
        timeout=180,
    )
    saida = proc.stdout + proc.stderr
    print("\n--- saída do e2e-avisar-transacao-repetida.mjs ---")
    print(saida)
    m = re.search(r"Score:\s*(\d+)/(\d+)", saida)
    ok_count, total = (int(m.group(1)), int(m.group(2))) if m else (0, 0)
    verde = proc.returncode == 0 and total > 0 and ok_count == total
    record(f"e2e importa 2 extratos sobrepostos e confere total do mês + escolha por teclado, 100% verde ({ok_count}/{total})", verde, saida[-800:] if not verde else "")
    record("pelo menos 10 asserts no e2e", total >= 10, f"total={total}")

    import os

    if os.environ.get("EVALS_SHARED_SERVER_PORT"):
        record("zero-serving (servidor compartilhado da bateria)", True, "porta provada no fim por run-evals.mjs")
    else:
        record("porta do e2e livre depois (zero-serving)", porta_livre(PORT), "")


def main() -> int:
    check_servico_duplicatas()
    check_spec_unitario()
    check_app_acumula_e_avisa()
    check_html_acessivel()
    check_sem_dados_reais()
    rodar_e2e()

    total = len(results)
    ok_count = sum(1 for _, ok, _ in results if ok)
    print(f"\nScore: {ok_count}/{total}")
    return 0 if ok_count == total else 1


if __name__ == "__main__":
    sys.exit(main())
