#!/usr/bin/env python3
"""Eval: persistência local (IndexedDB/localStorage) + "apagar tudo".

Critérios (definidos antes de implementar, Protocolo Gerador-Avaliador):
1. `PersistenceService` existe com carregar/salvar de transações e regras e
   `apagarTudo()`.
2. Pelo menos 12 casos de teste cobrem persistência (recarregar mantém dados,
   apagar limpa, armazenamento indisponível não quebra) somando
   `persistence.service.spec.ts` + os blocos de persistência em
   `rules.service.spec.ts` e `app.spec.ts`.
3. `ng test` roda e passa (suite inteira, não só os casos novos).
4. `ng build` (produção) roda e passa.
5. A UI expõe o botão "Apagar tudo" com confirmação
   (`data-testid="botao-apagar-tudo"` / `botao-confirmar-apagar-tudo"` /
   `botao-cancelar-apagar-tudo"`).
6. README (pt-BR e EN) tem aviso de privacidade dizendo que os dados não
   saem do navegador.
7. Nenhum dado real (não fictício) de finanças aparece nos arquivos
   versionados deste projeto (grep por padrões de segredo/CPF/e-mail real).

Uso: python3 scripts/eval_persistencia_local.py
"""
from __future__ import annotations

import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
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


def check_persistence_service() -> None:
    path = ROOT / "src/app/services/persistence.service.ts"
    if not path.exists():
        record("PersistenceService existe com API completa", False, "arquivo ausente")
        return
    texto = path.read_text(encoding="utf-8")
    checks = {
        "carregarTransacoes": "carregarTransacoes" in texto,
        "salvarTransacoes": "salvarTransacoes" in texto,
        "carregarRegras": "carregarRegras" in texto,
        "salvarRegras": "salvarRegras" in texto,
        "apagarTudo": "apagarTudo" in texto,
        "try/catch na escrita": "catch" in texto,
    }
    record("PersistenceService existe com API completa", all(checks.values()), str(checks))


def check_persistence_test_coverage() -> None:
    arquivos = [
        ROOT / "src/app/services/persistence.service.spec.ts",
        ROOT / "src/app/services/rules.service.spec.ts",
        ROOT / "src/app/app.spec.ts",
    ]
    total_casos = 0
    tem_recarregar = False
    tem_apagar = False
    tem_indisponivel = False
    for path in arquivos:
        if not path.exists():
            continue
        texto = path.read_text(encoding="utf-8")
        total_casos += len(re.findall(r"\bit\(", texto))
        if "recarreg" in texto.lower() or "reload" in texto.lower() or "nova instância" in texto.lower():
            tem_recarregar = True
        if "apagar" in texto.lower():
            tem_apagar = True
        if "indisponível" in texto.lower() or "indisponivel" in texto.lower():
            tem_indisponivel = True
    ok = total_casos >= 12 and tem_recarregar and tem_apagar and tem_indisponivel
    record(
        "cobertura de testes de persistência: >=12 casos incluindo recarregar/apagar/indisponível",
        ok,
        f"casos_it={total_casos} recarregar={tem_recarregar} apagar={tem_apagar} indisponivel={tem_indisponivel}",
    )


def run_cmd(name: str, cmd: list[str], timeout: int) -> None:
    try:
        proc = subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True, timeout=timeout)
        ok = proc.returncode == 0
        detail = "" if ok else (proc.stdout[-800:] + proc.stderr[-800:])
        record(f"comando `{name}` passa", ok, detail)
    except subprocess.TimeoutExpired:
        record(f"comando `{name}` passa", False, "timeout")


def check_ui_testids() -> None:
    path = ROOT / "src/app/app.html"
    texto = path.read_text(encoding="utf-8")
    checks = {
        "botao-apagar-tudo": 'data-testid="botao-apagar-tudo"' in texto,
        "botao-confirmar-apagar-tudo": 'data-testid="botao-confirmar-apagar-tudo"' in texto,
        "botao-cancelar-apagar-tudo": 'data-testid="botao-cancelar-apagar-tudo"' in texto,
    }
    ok = all(checks.values())
    record("app.html expõe o fluxo de confirmação do botão Apagar tudo", ok, str(checks))


def check_readme_privacidade(path: Path, label: str, termo: str) -> None:
    if not path.exists():
        record(f"{label}: aviso de privacidade", False, "arquivo ausente")
        return
    bruto = path.read_text(encoding="utf-8").lower()
    sem_blockquote = re.sub(r"^>\s?", "", bruto, flags=re.MULTILINE)
    texto = re.sub(r"\s+", " ", sem_blockquote)
    ok = termo.lower() in texto
    record(f"{label}: aviso de privacidade ('{termo}')", ok)


def _git_raiz_e_pathspec() -> tuple[Path, str]:
    """Raiz do git + caminho de ROOT relativo a ela -- nunca hardcoded
    "coding/categorizador-transacoes" (vira "." se este projeto for
    a raiz do próprio repositório)."""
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
    candidatos = [
        t for t in tracked
        if not t.endswith("package-lock.json") and not t.endswith(".png")
    ]
    achados = []
    for rel in candidatos:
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
    check_persistence_service()
    check_persistence_test_coverage()
    run_cmd("npm test -- --watch=false", ["npm", "test", "--", "--watch=false"], timeout=180)
    run_cmd("npm run build", ["npm", "run", "build"], timeout=180)
    check_ui_testids()
    check_readme_privacidade(ROOT / "README.md", "README.md", "não saem do navegador")
    check_readme_privacidade(ROOT / "README.en.md", "README.en.md", "never leaves the")
    check_no_real_data()

    total = len(results)
    ok_count = sum(1 for _, ok, _ in results if ok)
    print(f"\nScore: {ok_count}/{total}")
    return 0 if ok_count == total else 1


if __name__ == "__main__":
    sys.exit(main())
