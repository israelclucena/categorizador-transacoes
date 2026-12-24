#!/usr/bin/env python3
"""Eval: etiquetas livres e nota curta por transação.

Critérios (Protocolo Gerador-Avaliador, definidos antes de rodar):
1. `Transacao` ganha `etiquetas?: string[]` e `nota?: string` -- campos
   opcionais (dado salvo antes deles existirem continua válido).
2. UI expõe, na própria linha: editor de etiquetas (componente próprio,
   `app-editor-etiquetas`) e campo de nota (`data-testid="nota-<id>"`).
3. Filtro por etiqueta (checkboxes, união entre elas) e bloco recolhido
   "Por etiqueta" no resumo, com total/quantidade e ações de renomear e
   remover a etiqueta em TODAS as transações de uma vez.
4. Exportação de CSV e backup completo (`Transacao[]`) carregam as duas
   colunas/campos novos.
5. Componentes novos ficam cada um sob o limite de 16kB de CSS (budget
   `anyComponentStyle` do angular.json).
6. `app.spec.ts` tem um bloco de testes dedicado com várias specs
   (adicionar, remover, renomear em todas, remover em todas, filtro,
   total, persistência, export).
7. `ng test` roda e passa (suite inteira).
8. E2E dedicado (`scripts/e2e-etiquetas-nota.mjs`) verde, com a porta
   livre no fim (zero-serving).
9. Nenhum dado real (não fictício) de finanças nos arquivos tocados.

Uso: python3 scripts/eval_etiquetas_nota.py
"""
from __future__ import annotations

import re
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

from ng_m3_root import exigir_playwright_ou_pular  # noqa: E402

exigir_playwright_ou_pular(ROOT, __file__)
E2E_SCRIPT = ROOT / "scripts" / "e2e-etiquetas-nota.mjs"
PORT = 4333
MINIMO_ASSERTS = 14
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


def check_model() -> None:
    texto = (ROOT / "src/app/models/transaction.ts").read_text(encoding="utf-8")
    checks = {
        "etiquetas?: string[] opcional": "etiquetas?: string[]" in texto,
        "nota?: string opcional": "nota?: string" in texto,
    }
    record("models/transaction.ts: etiquetas e nota opcionais (aditivo)", all(checks.values()), str(checks))


def check_persistence_validation() -> None:
    texto = (ROOT / "src/app/services/persistence.service.ts").read_text(encoding="utf-8")
    checks = {
        "ehTransacaoValida aceita etiquetas ausente ou array de string": re.search(r"\[etiquetas\b[^\]]*\]\.every\(\(lista\) => lista === undefined \|\| \(Array\.isArray\(lista\)", texto) is not None,
        "ehTransacaoValida aceita nota ausente ou string": "nota === undefined" in texto,
    }
    record("persistence.service.ts: validação cobre os campos novos (dado antigo continua válido)", all(checks.values()), str(checks))


def check_ui_testids() -> None:
    texto = "\n".join(p.read_text(encoding="utf-8") for p in sorted((ROOT / "src/app").rglob("*.html")))
    checks = {
        "editor de etiquetas (componente próprio) na linha": "<app-editor-etiquetas" in texto,
        "campo de nota por transação": "'nota-' + transacao.id" in texto,
        "filtro por etiqueta na barra de filtros": "filtro-etiqueta-" in texto and "etiquetaToggle" in texto,
        "bloco recolhido 'Por etiqueta' no resumo": "<app-total-por-etiqueta" in texto and "painel-total-por-etiqueta" in texto,
        "renomear etiqueta em todas as transações": "renomear-etiqueta-" in texto,
        "remover etiqueta em todas as transações": "remover-etiqueta-" in texto,
    }
    record("app.html/componentes expõem a UI de etiquetas/nota", all(checks.values()), str(checks))


def check_export_e_backup() -> None:
    export_txt = (ROOT / "src/app/services/export.service.ts").read_text(encoding="utf-8")
    backup_txt = (ROOT / "src/app/services/backup.service.ts").read_text(encoding="utf-8")
    checks = {
        "cabeçalho do CSV inclui etiquetas;nota": "etiquetas;nota" in export_txt,
        "gerarCsv usa transacao.etiquetas e transacao.nota": "transacao.etiquetas" in export_txt and "transacao.nota" in export_txt,
        "backup carrega Transacao[] completo (etiquetas/nota incluídos por serem parte do tipo)": "transacoes: Transacao[]" in backup_txt,
    }
    record("exportação e cópia de segurança carregam etiquetas e nota", all(checks.values()), str(checks))


def check_css_budget() -> None:
    arquivos = [
        ROOT / "src/app/editor-etiquetas/editor-etiquetas.css",
        ROOT / "src/app/total-por-etiqueta/total-por-etiqueta.css",
    ]
    estourou = {str(p.relative_to(ROOT)): p.stat().st_size for p in arquivos if p.stat().st_size > LIMITE_CSS_BYTES}
    record("componentes novos sob o limite de 16kB de CSS", not estourou, str(estourou) if estourou else "")


def check_spec_coverage() -> None:
    path = ROOT / "src/app/app.spec.ts"
    texto = path.read_text(encoding="utf-8")
    marcador = "App — etiquetas e nota por transação"
    if marcador not in texto:
        record("app.spec.ts: bloco de etiquetas/nota com >=15 specs", False, "bloco não encontrado")
        return
    bloco = texto.split(marcador, 1)[1]
    fim = bloco.find("\ndescribe(", 1)
    if fim != -1:
        bloco = bloco[:fim]
    num_casos = len(re.findall(r"\bit\(", bloco))
    ok = num_casos >= 15
    record("app.spec.ts: bloco de etiquetas/nota com >=15 specs", ok, f"casos={num_casos}")


def run_cmd(name: str, cmd: list[str], timeout: int) -> None:
    try:
        proc = subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True, timeout=timeout)
        ok = proc.returncode == 0
        detail = "" if ok else (proc.stdout[-800:] + proc.stderr[-800:])
        record(f"comando `{name}` passa", ok, detail)
    except subprocess.TimeoutExpired:
        record(f"comando `{name}` passa", False, "timeout")


def porta_livre(porta: int) -> bool:
    for tentativa in range(10):
        proc = subprocess.run(["ss", "-ltn"], capture_output=True, text=True)
        livre = not re.search(rf":{porta}\b", proc.stdout)
        if livre:
            return True
        if tentativa < 9:
            time.sleep(0.2)
    return False


def rodar_e2e() -> tuple[bool, int, int, str]:
    proc = subprocess.run(
        ["node", str(E2E_SCRIPT)],
        cwd=ROOT,
        capture_output=True,
        text=True,
        timeout=180,
    )
    saida = proc.stdout + proc.stderr
    m = re.search(r"Score:\s*(\d+)/(\d+)", saida)
    ok_count, total = (int(m.group(1)), int(m.group(2))) if m else (0, 0)
    verde = proc.returncode == 0 and total > 0 and ok_count == total
    return verde, ok_count, total, saida


def check_e2e() -> None:
    if not E2E_SCRIPT.exists():
        record("scripts/e2e-etiquetas-nota.mjs existe", False, str(E2E_SCRIPT))
        return
    record("scripts/e2e-etiquetas-nota.mjs existe", True)

    verde, ok, total, saida = rodar_e2e()
    print("\n--- saída do e2e-etiquetas-nota ---")
    print(saida)
    record(f"e2e verde ({ok}/{total})", verde, "" if verde else f"ok={ok} total={total}")
    record(f"pelo menos {MINIMO_ASSERTS} asserts no e2e de etiquetas/nota", total >= MINIMO_ASSERTS, f"total={total}")
    ok_porta = porta_livre(PORT)
    record("porta do e2e livre depois (zero-serving)", ok_porta)


def _git_raiz_e_pathspec() -> tuple[Path, str]:
    raiz = Path(
        subprocess.run(
            ["git", "rev-parse", "--show-toplevel"], cwd=ROOT, capture_output=True, text=True, check=True
        ).stdout.strip()
    )
    return raiz, ROOT.relative_to(raiz).as_posix()


def check_no_real_data() -> None:
    raiz, pathspec = _git_raiz_e_pathspec()
    tracked = subprocess.run(
        ["git", "ls-files", pathspec],
        cwd=raiz,
        capture_output=True,
        text=True,
        check=True,
    ).stdout.splitlines()
    novos_e_existentes = [
        t for t in tracked if not t.endswith("package-lock.json") and not t.endswith(".png") and not t.endswith(".pdf")
    ]
    achados = []
    for rel in novos_e_existentes:
        p = raiz / rel
        if not p.is_file():
            continue
        try:
            conteudo = p.read_text(encoding="utf-8", errors="ignore")
        except Exception:
            continue
        if SECRET_PATTERN.search(conteudo):
            achados.append(rel)
    record("grep segredo/dado real == 0 ocorrências", not achados, f"achados={achados}" if achados else "")


def main() -> int:
    check_model()
    check_persistence_validation()
    check_ui_testids()
    check_export_e_backup()
    check_css_budget()
    check_spec_coverage()
    run_cmd("npm test -- --watch=false", ["npm", "test", "--", "--watch=false"], timeout=180)
    check_e2e()
    check_no_real_data()

    total = len(results)
    ok_count = sum(1 for _, ok, _ in results if ok)
    print(f"\nScore: {ok_count}/{total}")
    return 0 if ok_count == total else 1


if __name__ == "__main__":
    sys.exit(main())
