#!/usr/bin/env python3
"""Eval: importar vários arquivos (CSV e OFX misturados, até 12) de uma vez.

Critérios (definidos antes de implementar):
1. `ImportarLoteService` processa UM arquivo por vez contra o que já existia
   + o que arquivos ANTERIORES do mesmo lote já aceitaram -- duplicata entre
   arquivos do lote é descartada respeitando a ORDEM de processamento.
2. Spec unitário cobre: ordem de processamento, duplicata entre arquivos do
   mesmo lote, 1 arquivo inválido no meio (não trava os outros) e cancelar
   (durante o processamento e depois de concluído) sem emitir nada.
3. Erro num arquivo vira item com motivo, sem lançar -- processamento dos
   outros arquivos do lote continua.
4. `ImportarLoteComponent` é um componente próprio (CSS próprio, não cresce
   app.css) com fila/andamento, 1 confirmação só no fim com o total, e
   cancelar a qualquer momento não soma nada (nada é emitido antes de
   confirmar).
5. `App.confirmarLoteImportacao` soma o lote numa ÚNICA atualização
   (categoriza automaticamente, preserva identificador OFX, persiste).
6. O fluxo antigo de 1 arquivo por vez (input-csv, painel-conferencia)
   continua existindo e intacto -- o lote é um fluxo novo, lado a lado.
7. `node scripts/e2e-importar-lote.mjs` solta 3 arquivos sintéticos (1 CSV
   bom, 1 OFX bom, 1 CSV inválido) num Chromium real, confere teclado,
   aria-live, 360px sem overflow e sai 100% verde.
8. Zero-serving: a porta do e2e fica livre depois de rodar.
9. Limite de 16kB por arquivo de componente (CSS do componente novo).
10. Fixtures novas (fixtures/lote/) são sintéticas (sem dado real).
11. Sem termo de processo interno nem o identificador desta entrega em README, scripts e src
    (ver scripts/eval_readme_portfolio.py e scripts/sem_cards_internos.py, que já cobrem isso
    pra todo o projeto).

Uso: python3 scripts/eval_importar_lote.py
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

SCRIPT_E2E = PROJECT / "scripts" / "e2e-importar-lote.mjs"
FIXTURES_DIR = PROJECT / "fixtures" / "lote"
PORT = 4328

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


def check_servico_lote() -> None:
    path = PROJECT / "src/app/services/importar-lote.service.ts"
    if not path.exists():
        record("ImportarLoteService existe com processarArquivo()", False, "arquivo ausente")
        return
    texto = path.read_text(encoding="utf-8")
    checks = {
        "expõe processarArquivo(nomeArquivo, conteudo, existentes, acumuladoNoLote)": "processarArquivo(" in texto
        and "acumuladoNoLote" in texto,
        "limite de arquivos exportado": "LIMITE_ARQUIVOS_LOTE" in texto,
        "roteia CSV/OFX pelo conteúdo (pareceOfx)": "pareceOfx(conteudo)" in texto,
        "nunca lança -- arquivo inválido vira item com erro": "itemComErro" in texto and "catch" in texto,
        "usa DuplicatasService pra descartar repetidas (dentro e fora do lote)": "duplicatasService.classificar" in texto,
    }
    record("ImportarLoteService existe com processarArquivo()", all(checks.values()), str(checks))


def check_spec_unitario_servico() -> None:
    path = PROJECT / "src/app/services/importar-lote.service.spec.ts"
    if not path.exists():
        record("spec do serviço cobre ordem, duplicata entre arquivos do lote e arquivo inválido no meio", False, "arquivo ausente")
        return
    texto = path.read_text(encoding="utf-8").lower()
    checks = {
        "ordem de processamento": "ordem" in texto,
        "duplicata entre arquivos do mesmo lote": "mesmo lote" in texto,
        "1 arquivo inválido no meio não trava os outros": "inválido no meio" in texto or "invalido no meio" in texto,
    }
    record(
        "spec do serviço cobre ordem, duplicata entre arquivos do lote e arquivo inválido no meio",
        all(checks.values()),
        str(checks),
    )


def check_spec_componente_cancelar() -> None:
    path = PROJECT / "src/app/importar-lote/importar-lote.spec.ts"
    if not path.exists():
        record("spec do componente cobre cancelar (durante e depois do processamento) sem emitir nada", False, "arquivo ausente")
        return
    texto = path.read_text(encoding="utf-8").lower()
    checks = {
        "cancela durante o processamento": "durante o processamento" in texto or "durante" in texto,
        "cancela depois de concluído": "depois de concluído" in texto or "depois de concluido" in texto,
        "confirma que nada foi emitido": "emitiu" in texto and "tobe(false)" in texto,
    }
    record(
        "spec do componente cobre cancelar (durante e depois do processamento) sem emitir nada",
        all(checks.values()),
        str(checks),
    )


def check_componente_proprio() -> None:
    pasta = PROJECT / "src/app/importar-lote"
    arquivos = ["importar-lote.ts", "importar-lote.html", "importar-lote.css"]
    faltando = [nome for nome in arquivos if not (pasta / nome).exists()]
    record("componente próprio (ts/html/css dedicados, não misturado no App)", not faltando, str(faltando))

    css = pasta / "importar-lote.css"
    if css.exists():
        tamanho = css.stat().st_size
        record("CSS do componente abaixo do limite de 16kB", tamanho < 16 * 1024, f"{tamanho} bytes")

    app_css = PROJECT / "src/app/app.css"
    if app_css.exists():
        tamanho_app_css = app_css.stat().st_size
        record("app.css não cresceu pra caber o lote (fica abaixo de 20kB)", tamanho_app_css < 20 * 1024, f"{tamanho_app_css} bytes")


def check_app_wiring() -> None:
    app_ts = PROJECT / "src/app/app.ts"
    app_html = PROJECT / "src/app/app.html"
    if not app_ts.exists() or not app_html.exists():
        record("App liga o componente de lote e soma o resultado numa única atualização", False, "arquivo ausente")
        return
    texto_ts = app_ts.read_text(encoding="utf-8")
    texto_html = app_html.read_text(encoding="utf-8")
    checks = {
        "método confirmarLoteImportacao existe": "confirmarLoteImportacao(" in texto_ts,
        "template usa app-importar-lote": "app-importar-lote" in texto_html,
        "evento (confirmar) ligado ao método": "confirmarLoteImportacao($event)" in texto_html,
        "fluxo antigo (input-csv/painel-conferencia) continua intacto": "input-csv" in texto_html and "painel-conferencia" in texto_html,
    }
    record("App liga o componente de lote e soma o resultado numa única atualização", all(checks.values()), str(checks))


def check_sem_dados_reais() -> None:
    achados: list[str] = []
    if FIXTURES_DIR.exists():
        for arquivo in FIXTURES_DIR.glob("*"):
            if not arquivo.is_file():
                continue
            texto = arquivo.read_text(encoding="utf-8", errors="ignore")
            if SECRET_PATTERN.search(texto):
                achados.append(str(arquivo.relative_to(PROJECT)))
    record("nenhum dado real/segredo nas fixtures novas (fixtures/lote/)", not achados, str(achados))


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
        record("e2e-importar-lote.mjs existe", False, str(SCRIPT_E2E))
        return
    proc = subprocess.run(
        ["node", str(SCRIPT_E2E)],
        cwd=PROJECT,
        capture_output=True,
        text=True,
        timeout=180,
    )
    saida = proc.stdout + proc.stderr
    print("\n--- saída do e2e-importar-lote.mjs ---")
    print(saida)
    m = re.search(r"Score:\s*(\d+)/(\d+)", saida)
    ok_count, total = (int(m.group(1)), int(m.group(2))) if m else (0, 0)
    verde = proc.returncode == 0 and total > 0 and ok_count == total
    record(
        f"e2e importa 3 arquivos (CSV bom + OFX bom + CSV inválido) num lote só, 100% verde ({ok_count}/{total})",
        verde,
        saida[-800:] if not verde else "",
    )
    record("pelo menos 10 asserts no e2e (teclado, aria-live, erro, resumo, 360px)", total >= 10, f"total={total}")

    import os

    if os.environ.get("EVALS_SHARED_SERVER_PORT"):
        record("zero-serving (servidor compartilhado da bateria)", True, "porta provada no fim por run-evals.mjs")
    else:
        record("porta do e2e livre depois (zero-serving)", porta_livre(PORT), "")


def main() -> int:
    check_servico_lote()
    check_spec_unitario_servico()
    check_spec_componente_cancelar()
    check_componente_proprio()
    check_app_wiring()
    check_sem_dados_reais()
    rodar_e2e()

    total = len(results)
    ok_count = sum(1 for _, ok, _ in results if ok)
    print(f"\nScore: {ok_count}/{total}")
    return 0 if ok_count == total else 1


if __name__ == "__main__":
    sys.exit(main())
