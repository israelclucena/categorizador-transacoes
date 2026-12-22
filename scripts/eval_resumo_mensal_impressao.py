#!/usr/bin/env python3
"""Eval: resumo mensal para impressão (total, por categoria,
maiores gastos), com folha de estilo de impressão limpa (uma página A4) e
botão imprimir.

Critérios (definidos antes de rodar, Protocolo Gerador-Avaliador):
1. A UI expõe a página de resumo (`data-testid="pagina-resumo-impressao"`),
   o botão que a abre (`botao-abrir-resumo-impressao`), a folha em si
   (`folha-resumo`), o botão de imprimir (`botao-imprimir-resumo`), as
   barras por categoria (`folha-resumo-barras`) e a seção de metas
   (`folha-resumo-metas`, condicional a existir meta definida).
2. `app.css` tem uma regra `@media print` que esconde as ações da tela
   (`.resumo-impressao-acoes`), define `@page` — a folha de estilo de
   impressão limpa — e evita cortar uma linha de tabela/barra/meta entre
   páginas (`break-inside: avoid`).
3. `app.spec.ts` tem um bloco de testes dedicado ao resumo mensal com pelo
   menos 6 `it(...)`.
4. `ng test` roda e passa (suite inteira).
5. `ng build` (produção) roda e passa.
6. E2E dedicado (`scripts/e2e-resumo-mensal.mjs`) gera um PDF de verdade via
   `page.pdf()` e confere que tem exatamente 1 página — roda verde em 2
   rodadas consecutivas (detecta flake), com a porta livre depois de cada
   rodada (zero-serving).
7. O PDF gerado pelo e2e (`docs/screenshots/resumo-mensal.pdf`) é
   conferido de novo aqui, lendo os bytes reais do arquivo (não só
   confiando no que o e2e disse de si mesmo).
8. Screenshot de portfólio da página de resumo
   (`docs/screenshots/desktop-resumo-mensal.png`) existe e foi regenerado
   nesta rodada (roda `npm run screenshots`).
9. Nenhum dado real (não fictício) de finanças aparece nos arquivos
   versionados deste projeto (grep por padrões de segredo/CPF/e-mail
   real).

Nota: "todos os evals do categorizador no máximo" é conferido rodando
`npm run evals` uma vez ao fechar a mudança — não é responsabilidade
deste script individual re-rodar os outros evals (isso
duplicaria screenshots/e2e/build de cada um deles a cada chamada e
inflaria `npm run evals` para O(N²); `scripts/run-evals.mjs` já cobre
isso, com a trava de reentrância existente).

Uso: python3 scripts/eval_resumo_mensal_impressao.py
"""
from __future__ import annotations

import os
import re
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

from ng_m3_root import exigir_playwright_ou_pular  # noqa: E402

# Sem Playwright este eval FALHA aqui (ou pula, só com EVALS_PERMITIR_PULO=1).
exigir_playwright_ou_pular(ROOT, __file__)
E2E_SCRIPT = ROOT / "scripts" / "e2e-resumo-mensal.mjs"
PORT = 4323
MINIMO_ASSERTS = 18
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


def _concat_app_sources(sufixo: str) -> str:
    """Concatena todos os arquivos `*{sufixo}` de `src/app` -- a área de resumo mensal vive em
    `app-resumo-impressao` (src/app/resumo-impressao/), não mais só em app.html/app.css."""
    return "\n".join(p.read_text(encoding="utf-8") for p in sorted((ROOT / "src/app").rglob(f"*{sufixo}")))


def check_ui_testids() -> None:
    texto = _concat_app_sources(".html")
    checks = {
        "pagina-resumo-impressao": 'data-testid="pagina-resumo-impressao"' in texto,
        "botao-abrir-resumo-impressao": 'data-testid="botao-abrir-resumo-impressao"' in texto,
        "folha-resumo": 'data-testid="folha-resumo"' in texto,
        "botao-imprimir-resumo": 'data-testid="botao-imprimir-resumo"' in texto,
        "folha-resumo-total": 'data-testid="folha-resumo-total"' in texto,
        "folha-resumo-categorias": 'data-testid="folha-resumo-categorias"' in texto,
        "folha-resumo-barras": 'data-testid="folha-resumo-barras"' in texto,
        "folha-resumo-metas": 'data-testid="folha-resumo-metas"' in texto,
        "folha-resumo-maiores-gastos": 'data-testid="folha-resumo-maiores-gastos"' in texto,
    }
    ok = all(checks.values())
    record("app.html expõe os testids da página de resumo mensal (inclui barras e metas)", ok, str(checks))


def check_css_print() -> None:
    texto = _concat_app_sources(".css")
    tem_media_print = "@media print" in texto
    tem_esconde_acoes = ".resumo-impressao-acoes" in texto and "display: none" in texto
    tem_page = "@page" in texto and "A4" in texto
    tem_break_inside = "break-inside: avoid" in texto
    ok = tem_media_print and tem_esconde_acoes and tem_page and tem_break_inside
    record(
        "app.css tem @media print com @page A4, esconde as ações da tela e evita cortar linha no page-break",
        ok,
        f"media_print={tem_media_print} esconde_acoes={tem_esconde_acoes} page_a4={tem_page} break_inside={tem_break_inside}",
    )


def check_spec_coverage() -> None:
    path = ROOT / "src/app/app.spec.ts"
    texto = path.read_text(encoding="utf-8")
    marcador = "App — resumo mensal para impressão"
    if marcador not in texto:
        record("app.spec.ts: bloco do resumo mensal com >=6 specs", False, "bloco não encontrado")
        return
    bloco = texto.split(marcador, 1)[1]
    # corta no próximo describe( de topo, pra não contar specs de outro bloco
    fim = bloco.find("\ndescribe(", 1)
    if fim != -1:
        bloco = bloco[:fim]
    num_casos = len(re.findall(r"\bit\(", bloco))
    ok = num_casos >= 6
    record("app.spec.ts: bloco do resumo mensal com >=6 specs", ok, f"casos={num_casos}")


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


def checar_zero_serving(porta: int) -> tuple[bool, str]:
    # Dentro da bateria
    # (run-evals.mjs), run-evals.mjs sobe UM `ng serve` compartilhado e o
    # mantém no ar entre rodadas/evals de propósito -- este e2e não é mais
    # quem sobe/derruba o servidor, então checar a porta aqui testaria o
    # servidor ERRADO. A prova de zero-serving nesse caso é o próprio
    # run-evals.mjs (ele confere a porta livre depois de derrubar no fim
    # da bateria). Isolado (sem a env var), o e2e ainda sobe/derruba
    # sozinho e esta checagem continua real.
    if os.environ.get("EVALS_SHARED_SERVER_PORT"):
        return True, "servidor compartilhado da bateria (zero-serving provado no fim por run-evals.mjs)"
    return porta_livre(porta), ""


def rodar_e2e(rodada: int) -> tuple[bool, int, int]:
    proc = subprocess.run(
        ["node", str(E2E_SCRIPT)],
        cwd=ROOT,
        capture_output=True,
        text=True,
        timeout=180,
    )
    saida = proc.stdout + proc.stderr
    print(f"\n--- rodada {rodada}: saída do e2e-resumo-mensal ---")
    print(saida)
    m = re.search(r"Score:\s*(\d+)/(\d+)", saida)
    ok_count, total = (int(m.group(1)), int(m.group(2))) if m else (0, 0)
    verde = proc.returncode == 0 and total > 0 and ok_count == total
    return verde, ok_count, total


def check_e2e_duas_rodadas() -> None:
    if not E2E_SCRIPT.exists():
        record("scripts/e2e-resumo-mensal.mjs existe", False, str(E2E_SCRIPT))
        return
    record("scripts/e2e-resumo-mensal.mjs existe", True)

    verde1, ok1, total1 = rodar_e2e(1)
    record(f"rodada 1 do e2e verde ({ok1}/{total1})", verde1, "" if verde1 else f"ok={ok1} total={total1}")
    ok_porta1, detalhe_porta1 = checar_zero_serving(PORT)
    record("rodada 1: porta do e2e livre depois (zero-serving)", ok_porta1, detalhe_porta1)

    verde2, ok2, total2 = rodar_e2e(2)
    record(f"rodada 2 do e2e verde ({ok2}/{total2})", verde2, "" if verde2 else f"ok={ok2} total={total2}")
    ok_porta2, detalhe_porta2 = checar_zero_serving(PORT)
    record("rodada 2: porta do e2e livre depois (zero-serving)", ok_porta2, detalhe_porta2)

    record(
        f"pelo menos {MINIMO_ASSERTS} asserts no e2e do resumo mensal",
        total1 >= MINIMO_ASSERTS and total2 >= MINIMO_ASSERTS,
        f"total1={total1} total2={total2}",
    )


def check_pdf_gerado_tem_uma_pagina() -> None:
    pdf_path = ROOT / "docs/screenshots/resumo-mensal.pdf"
    if not pdf_path.exists():
        record("PDF gerado pelo e2e existe e tem exatamente 1 página (conferido pelo eval)", False, "arquivo ausente")
        return
    conteudo = pdf_path.read_bytes().decode("latin1")
    por_objeto = len(re.findall(r"/Type\s*/Page\b", conteudo))
    m = re.search(r"/Type\s*/Pages\b[\s\S]{0,300}?/Count\s+(\d+)", conteudo)
    por_count = int(m.group(1)) if m else None
    ok = por_objeto == 1 and por_count == 1
    record(
        "PDF gerado pelo e2e existe e tem exatamente 1 página (conferido pelo eval)",
        ok,
        f"por_objeto={por_objeto} por_count={por_count} bytes={pdf_path.stat().st_size}",
    )


def check_screenshot_portfolio() -> None:
    limite = time.time() - 1
    detalhe_captura = ""
    try:
        proc = subprocess.run(["npm", "run", "screenshots"], cwd=ROOT, capture_output=True, text=True, timeout=240)
        if proc.returncode != 0:
            detalhe_captura = "npm run screenshots falhou: " + (proc.stdout[-400:] + proc.stderr[-400:])
    except subprocess.TimeoutExpired:
        detalhe_captura = "npm run screenshots: timeout"
    p = ROOT / "docs/screenshots/desktop-resumo-mensal.png"
    ok = p.exists() and p.stat().st_mtime >= limite and not detalhe_captura
    detail = "" if ok else f"existe={p.exists()} mtime_ok={p.exists() and p.stat().st_mtime >= limite} {detalhe_captura}".strip()
    record("screenshot desktop-resumo-mensal.png existe e foi regenerado nesta rodada", ok, detail)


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
    check_ui_testids()
    check_css_print()
    check_spec_coverage()
    run_cmd("npm test -- --watch=false", ["npm", "test", "--", "--watch=false"], timeout=180)
    run_cmd("npm run build", ["npm", "run", "build"], timeout=180)
    check_e2e_duas_rodadas()
    check_pdf_gerado_tem_uma_pagina()
    check_screenshot_portfolio()
    check_no_real_data()

    total = len(results)
    ok_count = sum(1 for _, ok, _ in results if ok)
    print(f"\nScore: {ok_count}/{total}")
    return 0 if ok_count == total else 1


if __name__ == "__main__":
    sys.exit(main())
