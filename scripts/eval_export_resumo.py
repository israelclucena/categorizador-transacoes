#!/usr/bin/env python3
"""Eval: resumo por categoria (número gigante) + exportação CSV.

Critérios (definidos antes de implementar, Protocolo Gerador-Avaliador):
1. `ExportService` existe com `gerarCsv` (RFC4180-ish) e `baixarCsv` (download
   via Blob).
2. `export.service.spec.ts` cobre >= 12 casos, incluindo explicitamente
   acentuação, vírgula dentro de um campo e categoria vazia.
3. `ng test` roda e passa (suite inteira, não só os casos novos).
4. `ng build` (produção) roda e passa.
5. A UI expõe o resumo com um número principal grande
   (`data-testid="resumo-numero-total"`) dentro de `data-testid="painel-resumo"`,
   e o botão de exportação (`data-testid="botao-exportar-csv"`).
6. Os screenshots de portfólio (360px e desktop) existem e foram gerados
   nesta rodada: o eval roda `npm run screenshots` e confere o mtime.
7. README (pt-BR e EN) descreve a exportação/resumo na seção de Demo e não
   lista mais "exportar CSV" como pendência em Próximos passos/Next steps.
8. Nenhum dado real (não fictício) de finanças aparece nos arquivos
   versionados deste projeto (grep por padrões de segredo/CPF/e-mail real).

Uso: python3 scripts/eval_export_resumo.py
"""
from __future__ import annotations

import re
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

from ng_m3_root import exigir_playwright_ou_pular  # noqa: E402

# Sem Playwright este eval FALHA aqui (ou pula, só com EVALS_PERMITIR_PULO=1).
exigir_playwright_ou_pular(ROOT, __file__)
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


def check_export_service() -> None:
    path = ROOT / "src/app/services/export.service.ts"
    if not path.exists():
        record("ExportService existe", False, "arquivo ausente")
        return
    texto = path.read_text(encoding="utf-8")
    tem_gerar = "gerarCsv" in texto
    tem_baixar = "baixarCsv" in texto
    tem_header = "data;descricao;valor;categoria" in texto
    record(
        "ExportService: gerarCsv + baixarCsv + cabeçalho correto",
        tem_gerar and tem_baixar and tem_header,
        f"gerarCsv={tem_gerar} baixarCsv={tem_baixar} header={tem_header}",
    )


def check_export_spec_coverage() -> None:
    path = ROOT / "src/app/services/export.service.spec.ts"
    if not path.exists():
        record("export.service.spec.ts: >=12 casos cobrindo acento/vírgula/categoria vazia", False, "arquivo ausente")
        return
    texto = path.read_text(encoding="utf-8")
    num_casos = len(re.findall(r"\bit\(", texto))
    tem_acento = "acent" in texto.lower()
    tem_virgula = "vírgula" in texto.lower() or "virgula" in texto.lower()
    tem_categoria_vazia = "categoria vazia" in texto.lower()
    ok = num_casos >= 12 and tem_acento and tem_virgula and tem_categoria_vazia
    record(
        "export.service.spec.ts: >=12 casos cobrindo acento/vírgula/categoria vazia",
        ok,
        f"casos={num_casos} acento={tem_acento} virgula={tem_virgula} categoria_vazia={tem_categoria_vazia}",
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
    # o HTML/CSS da área de resumo vive em componentes próprios (src/app/*/), não só no componente raiz
    texto = "\n".join(p.read_text(encoding="utf-8") for p in sorted((ROOT / "src/app").rglob("*.html")))
    checks = {
        "painel-resumo": 'data-testid="painel-resumo"' in texto,
        "resumo-numero-total": 'data-testid="resumo-numero-total"' in texto,
        "botao-exportar-csv": 'data-testid="botao-exportar-csv"' in texto,
    }
    ok = all(checks.values())
    record("app.html expõe testids do resumo e do botão de exportar", ok, str(checks))


def check_screenshots() -> None:
    # O critério é "regenerados NESTA rodada". Antes o eval só olhava o mtime
    # (<10min) e dependia de alguém ter rodado `npm run screenshots` à mão logo
    # antes -- rodado sozinho (bateria `for s in scripts/eval_*.py`), falhava
    # sempre, mesmo com o app correto. Agora o próprio eval regenera (o que
    # também prova que o script de captura ainda funciona na UI atual) e
    # exige mtime posterior ao início desta regeneração.
    limite = time.time() - 1
    detalhe_captura = ""
    try:
        proc = subprocess.run(
            ["npm", "run", "screenshots"], cwd=ROOT, capture_output=True, text=True, timeout=240
        )
        if proc.returncode != 0:
            detalhe_captura = "npm run screenshots falhou: " + (proc.stdout[-400:] + proc.stderr[-400:])
    except subprocess.TimeoutExpired:
        detalhe_captura = "npm run screenshots: timeout"
    arquivos = ["mobile-360-importado.png", "mobile-360-regras.png", "desktop-corrigido.png"]
    faltando = []
    antigos = []
    for nome in arquivos:
        p = ROOT / "docs/screenshots" / nome
        if not p.exists():
            faltando.append(nome)
            continue
        if p.stat().st_mtime < limite:
            antigos.append(nome)
    ok = not faltando and not antigos and not detalhe_captura
    detail = f"faltando={faltando} desatualizados={antigos} {detalhe_captura}".strip() if not ok else ""
    record("screenshots 360px/desktop existem e foram regenerados nesta rodada", ok, detail)


def check_readme(path: Path, label: str, demo_termo: str, proximos_header: str, termo_pendente: str) -> None:
    texto = path.read_text(encoding="utf-8")
    secao_demo = texto.split("## Demo", 1)[-1].split("##", 1)[0]
    tem_demo = demo_termo.lower() in secao_demo.lower()
    secao_proximos = texto.split(proximos_header, 1)[-1].split("##", 1)[0] if proximos_header in texto else ""
    sem_pendencia = termo_pendente.lower() not in secao_proximos.lower()
    ok = tem_demo and sem_pendencia
    record(f"{label}: Demo menciona exportação e Próximos-passos não lista mais isso como pendente", ok, f"demo={tem_demo} sem_pendencia={sem_pendencia}")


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
    novos_e_existentes = [
        t for t in tracked
        if not t.endswith("package-lock.json") and not t.endswith(".png")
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
    check_export_service()
    check_export_spec_coverage()
    run_cmd("npm test -- --watch=false", ["npm", "test", "--", "--watch=false"], timeout=180)
    run_cmd("npm run build", ["npm", "run", "build"], timeout=180)
    check_ui_testids()
    check_screenshots()
    check_readme(ROOT / "README.md", "README.md", "exportar csv", "## Próximos passos", "exportar o extrato categorizado")
    check_readme(ROOT / "README.en.md", "README.en.md", "exportar csv", "## Next steps", "export the categorized statement")
    check_no_real_data()

    total = len(results)
    ok_count = sum(1 for _, ok, _ in results if ok)
    print(f"\nScore: {ok_count}/{total}")
    return 0 if ok_count == total else 1


if __name__ == "__main__":
    sys.exit(main())
