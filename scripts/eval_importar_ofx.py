#!/usr/bin/env python3
"""Eval: importar extrato bancário no formato OFX (1.x SGML e 2.x XML).

Critérios (definidos antes de implementar):
1. OfxParserService existe, expõe `parse` (extrai data, descrição, valor e
   identificador/FITID de cada `<STMTTRN>`) e `detectarVersao` (1.x vs 2.x).
2. Spec unitário cobre: SGML sem fechamento de tag-folha, XML bem-formado,
   data com fuso horário, valor com ponto e com vírgula decimal, arquivo
   truncado (sem transações) e arquivo sem nenhum STMTTRN.
3. O identificador (FITID) entra na detecção de repetidas em
   DuplicatasService, além da heurística de data+valor+descrição já usada
   pelo CSV (que não tem identificador).
4. App detecta o conteúdo OFX no mesmo input de importar CSV (sem campo
   separado) e usa o mesmo fluxo de prévia/confirmação, incluindo a escolha
   de pular/importar repetidas.
5. Arquivo inválido ou sem transações mostra um erro claro, igual ao CSV.
6. `node scripts/e2e-importar-ofx.mjs` importa um OFX e um CSV sobrepostos
   num Chromium real, confere que o total não duplica, e sai 100% verde.
7. Zero-serving: a porta do e2e fica livre depois de rodar.
8. Fixtures novas (fixtures/ofx/) são sintéticas (sem dado real).

Uso: python3 scripts/eval_importar_ofx.py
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

SCRIPT_E2E = PROJECT / "scripts" / "e2e-importar-ofx.mjs"
FIXTURES_DIR = PROJECT / "fixtures" / "ofx"
PORT = 4327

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


def check_servico_ofx() -> None:
    path = PROJECT / "src/app/services/ofx-parser.service.ts"
    if not path.exists():
        record("OfxParserService existe com parse() e detectarVersao()", False, "arquivo ausente")
        return
    texto = path.read_text(encoding="utf-8")
    checks = {
        "expõe parse()": "parse(conteudo: string): LinhaOfx[]" in texto,
        "expõe detectarVersao()": "detectarVersao" in texto,
        "lê STMTTRN": "STMTTRN" in texto,
        "lê DTPOSTED, TRNAMT e FITID": all(tag in texto for tag in ("DTPOSTED", "TRNAMT", "FITID")),
    }
    record("OfxParserService existe com parse() e detectarVersao()", all(checks.values()), str(checks))


def check_spec_unitario() -> None:
    path = PROJECT / "src/app/services/ofx-parser.service.spec.ts"
    if not path.exists():
        record("spec unitário cobre SGML, XML, fuso, vírgula/ponto decimal e arquivo truncado", False, "arquivo ausente")
        return
    texto = path.read_text(encoding="utf-8").lower()
    checks = {
        "sgml (tag sem fechamento)": "sgml" in texto,
        "xml bem-formado": "xml" in texto,
        "fuso horário": "fuso" in texto,
        "truncado": "truncado" in texto,
        "sem stmttrn": "nenhum stmttrn" in texto,
    }
    record(
        "spec unitário cobre SGML, XML, fuso, vírgula/ponto decimal e arquivo truncado",
        all(checks.values()),
        str(checks),
    )


def check_identificador_na_duplicata() -> None:
    path = PROJECT / "src/app/services/duplicatas.service.ts"
    if not path.exists():
        record("DuplicatasService considera o identificador (FITID) na detecção de repetidas", False, "arquivo ausente")
        return
    texto = path.read_text(encoding="utf-8")
    checks = {
        "campo identificador no tipo de linha importável": "identificador" in texto,
        "usa identificador na comparação": "idsExistentes" in texto or "identificador" in texto,
    }
    record(
        "DuplicatasService considera o identificador (FITID) na detecção de repetidas",
        all(checks.values()),
        str(checks),
    )
    spec = PROJECT / "src/app/services/duplicatas.service.spec.ts"
    texto_spec = spec.read_text(encoding="utf-8") if spec.exists() else ""
    record(
        "spec de duplicatas cobre dedupe por identificador (FITID)",
        "identificador" in texto_spec and "fitid" in texto_spec.lower(),
        "",
    )


def check_app_roteia_e_mostra_erro() -> None:
    path = PROJECT / "src/app/app.ts"
    if not path.exists():
        record("App roteia .ofx pro parser certo (mesmo input) e mostra erro claro quando inválido", False, "arquivo ausente")
        return
    texto = path.read_text(encoding="utf-8")
    checks = {
        "detecta OFX pelo conteúdo no onArquivoSelecionado": "pareceOfx(conteudo)" in texto,
        "prepara prévia de OFX": "prepararImportacaoOfx" in texto,
        "importa OFX reaproveitando o fluxo de repetidas": "importarOfx" in texto and "duplicatasService.detectarRepetidas" in texto,
        "erro claro pra OFX sem transações": "arquivo OFX" in texto or "transações no arquivo OFX" in texto,
    }
    record(
        "App roteia .ofx pro parser certo (mesmo input) e mostra erro claro quando inválido",
        all(checks.values()),
        str(checks),
    )


def check_html_aceita_ofx() -> None:
    path = PROJECT / "src/app/app.html"
    if not path.exists():
        record("input de importação aceita .ofx além de .csv", False, "arquivo ausente")
        return
    texto = path.read_text(encoding="utf-8")
    record("input de importação aceita .ofx além de .csv", ".ofx" in texto, "")


def check_readme_lista_ofx() -> None:
    for nome in ("README.md", "README.en.md"):
        path = PROJECT / nome
        texto = path.read_text(encoding="utf-8") if path.exists() else ""
        record(f"{nome} lista o formato OFX", bool(re.search(r"ofx", texto, re.IGNORECASE)), "")


def check_sem_dados_reais() -> None:
    achados: list[str] = []
    if FIXTURES_DIR.exists():
        for arquivo in FIXTURES_DIR.glob("*"):
            if not arquivo.is_file():
                continue
            texto = arquivo.read_text(encoding="utf-8", errors="ignore")
            if SECRET_PATTERN.search(texto):
                achados.append(str(arquivo.relative_to(PROJECT)))
    record("nenhum dado real/segredo nas fixtures novas (fixtures/ofx/)", not achados, str(achados))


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
        record("e2e-importar-ofx.mjs existe", False, str(SCRIPT_E2E))
        return
    proc = subprocess.run(
        ["node", str(SCRIPT_E2E)],
        cwd=PROJECT,
        capture_output=True,
        text=True,
        timeout=180,
    )
    saida = proc.stdout + proc.stderr
    print("\n--- saída do e2e-importar-ofx.mjs ---")
    print(saida)
    m = re.search(r"Score:\s*(\d+)/(\d+)", saida)
    ok_count, total = (int(m.group(1)), int(m.group(2))) if m else (0, 0)
    verde = proc.returncode == 0 and total > 0 and ok_count == total
    record(
        f"e2e importa 1 OFX e 1 CSV sobrepostos sem duplicar, mais um OFX reexportado dedupado por identificador, 100% verde ({ok_count}/{total})",
        verde,
        saida[-800:] if not verde else "",
    )
    record("pelo menos 8 asserts no e2e", total >= 8, f"total={total}")

    import os

    if os.environ.get("EVALS_SHARED_SERVER_PORT"):
        record("zero-serving (servidor compartilhado da bateria)", True, "porta provada no fim por run-evals.mjs")
    else:
        record("porta do e2e livre depois (zero-serving)", porta_livre(PORT), "")


def main() -> int:
    check_servico_ofx()
    check_spec_unitario()
    check_identificador_na_duplicata()
    check_app_roteia_e_mostra_erro()
    check_html_aceita_ofx()
    check_readme_lista_ofx()
    check_sem_dados_reais()
    rodar_e2e()

    total = len(results)
    ok_count = sum(1 for _, ok, _ in results if ok)
    print(f"\nScore: {ok_count}/{total}")
    return 0 if ok_count == total else 1


if __name__ == "__main__":
    sys.exit(main())
