#!/usr/bin/env python3
"""Eval: aceitar os formatos comuns de extrato sem a pessoa ajustar o arquivo.

Este eval cobre o que o eval_importar_csv_formatos.py (eval anterior) ainda
não cobria: cabeçalho com linhas extras antes da tabela, codificação
Latin-1, mensagem de erro nomeando a coluna específica que faltou, e
fixtures sintéticas versionadas (1 por variação + 1 arquivo ilegível).

Critérios (definidos antes de implementar, Protocolo Gerador-Avaliador):
1. fixtures/extratos/ tem pelo menos 6 arquivos de variação de formato +
   1 arquivo ilegível (7 no total), todos sintéticos (sem dado real).
2. CsvParserService expõe `indiceCabecalho` (preâmbulo antes da tabela),
   `diagnosticarColunasFaltando` (nomeia a coluna que faltou) e
   `decodificarConteudo` (fallback UTF-8 -> Latin-1).
3. App usa `arrayBuffer()` + `decodificarConteudo` na leitura do arquivo
   (não mais `.text()`, que trava em Latin-1) e a mensagem de erro inclui
   o diagnóstico de coluna faltante.
4. `node scripts/e2e-importar-formatos-extrato.mjs` importa 2 formatos
   diferentes (débito/crédito e separador ;) + 1 arquivo ilegível num
   Chromium real e sai 100% verde.
5. Zero-serving: a porta do e2e fica livre depois de rodar.
6. Nenhum dado real/segredo nas fixtures novas.

Uso: python3 scripts/eval_importar_formatos_extrato.py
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

FIXTURES_DIR = PROJECT / "fixtures" / "extratos"
SCRIPT_E2E = PROJECT / "scripts" / "e2e-importar-formatos-extrato.mjs"
PORT = 4323
VARIACOES_ESPERADAS = {
    "separador-ponto-e-virgula.csv",
    "data-formato-br.csv",
    "valor-virgula-decimal.csv",
    "debito-credito-separados.csv",
    "cabecalho-com-linhas-extras.csv",
    "codificacao-latin1.csv",
}
ARQUIVO_ILEGIVEL = "ilegivel.csv"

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


def check_fixtures() -> None:
    if not FIXTURES_DIR.exists():
        record("fixtures/extratos/ existe com >=6 variações + 1 ilegível", False, "diretório ausente")
        return
    presentes = {p.name for p in FIXTURES_DIR.glob("*.csv")}
    faltando_variacao = VARIACOES_ESPERADAS - presentes
    tem_ilegivel = ARQUIVO_ILEGIVEL in presentes
    ok = not faltando_variacao and tem_ilegivel and len(presentes) >= 7
    record(
        "fixtures/extratos/ tem >=6 variações + 1 ilegível (sintéticas)",
        ok,
        f"presentes={sorted(presentes)} faltando={sorted(faltando_variacao)} ilegivel={tem_ilegivel}",
    )


def check_parser_novo_api() -> None:
    path = PROJECT / "src/app/services/csv-parser.service.ts"
    if not path.exists():
        record("CsvParserService expõe preâmbulo/diagnóstico/Latin-1", False, "arquivo ausente")
        return
    texto = path.read_text(encoding="utf-8")
    checks = {
        "indiceCabecalho (preâmbulo antes da tabela)": "indiceCabecalho" in texto,
        "diagnosticarColunasFaltando (nomeia coluna que faltou)": "diagnosticarColunasFaltando" in texto,
        "decodificarConteudo (fallback Latin-1)": "decodificarConteudo" in texto and "iso-8859-1" in texto,
    }
    record("CsvParserService expõe preâmbulo/diagnóstico/Latin-1", all(checks.values()), str(checks))


def check_app_usa_decodificacao() -> None:
    path = PROJECT / "src/app/app.ts"
    if not path.exists():
        record("App lê arquivo via arrayBuffer+decodificarConteudo e nomeia coluna faltante no erro", False, "arquivo ausente")
        return
    texto = path.read_text(encoding="utf-8")
    checks = {
        "usa arrayBuffer() (não .text(), que trava em Latin-1)": "arquivo.arrayBuffer()" in texto,
        "usa decodificarConteudo": "decodificarConteudo(buffer)" in texto,
        "mensagem de erro inclui diagnosticarColunasFaltando": "diagnosticarColunasFaltando(conteudo)" in texto,
    }
    record(
        "App lê arquivo via arrayBuffer+decodificarConteudo e nomeia coluna faltante no erro",
        all(checks.values()),
        str(checks),
    )


def check_sem_dados_reais() -> None:
    achados: list[str] = []
    for arquivo in FIXTURES_DIR.glob("*"):
        if not arquivo.is_file():
            continue
        try:
            texto = arquivo.read_bytes().decode("latin-1")
        except (UnicodeDecodeError, OSError):
            continue
        if SECRET_PATTERN.search(texto):
            achados.append(str(arquivo.relative_to(PROJECT)))
    record("nenhum dado real/segredo nas fixtures novas", not achados, str(achados))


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
        record("e2e-importar-formatos-extrato.mjs existe", False, str(SCRIPT_E2E))
        return
    proc = subprocess.run(
        ["node", str(SCRIPT_E2E)],
        cwd=PROJECT,
        capture_output=True,
        text=True,
        timeout=180,
    )
    saida = proc.stdout + proc.stderr
    print("\n--- saída do e2e-importar-formatos-extrato.mjs ---")
    print(saida)
    m = re.search(r"Score:\s*(\d+)/(\d+)", saida)
    ok_count, total = (int(m.group(1)), int(m.group(2))) if m else (0, 0)
    verde = proc.returncode == 0 and total > 0 and ok_count == total
    record(f"e2e importa 2 formatos diferentes + ilegível, 100% verde ({ok_count}/{total})", verde, saida[-500:] if not verde else "")
    record("pelo menos 8 asserts no e2e (2 formatos + ilegível)", total >= 8, f"total={total}")

    import os

    if os.environ.get("EVALS_SHARED_SERVER_PORT"):
        record("zero-serving (servidor compartilhado da bateria)", True, "porta provada no fim por run-evals.mjs")
    else:
        record("porta do e2e livre depois (zero-serving)", porta_livre(PORT), "")


def main() -> int:
    check_fixtures()
    check_parser_novo_api()
    check_app_usa_decodificacao()
    check_sem_dados_reais()
    rodar_e2e()

    total = len(results)
    ok_count = sum(1 for _, ok, _ in results if ok)
    print(f"\nScore: {ok_count}/{total}")
    return 0 if ok_count == total else 1


if __name__ == "__main__":
    sys.exit(main())
