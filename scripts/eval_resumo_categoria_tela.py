#!/usr/bin/env python3
"""Eval: resumo por categoria abaixo da tabela de transações, na tela
principal.

Critérios (definidos antes de rodar, Protocolo Gerador-Avaliador):
1. A UI expõe o painel (`data-testid="painel-resumo-mes-categoria"`) e a
   tabela de resumo (`tabela-resumo-mes-categoria`) com caption e
   cabeçalhos Categoria/Total/Quantidade/% do recorte -- tabela acessível.
2. `app.css` reaproveita a classe responsiva `.tabela-responsiva` na nova
   tabela (legibilidade garantida em 360px, mesmo mecanismo já provado
   pelas outras tabelas do projeto).
3. `app.spec.ts` tem um bloco de testes dedicado com pelo menos 6 `it(...)`.
4. `ng test` roda e passa (suite inteira, não só o bloco novo).
5. E2E dedicado (`scripts/e2e-resumo-categoria-tela.mjs`): importa o CSV de
   exemplo, corrige a categoria de 1 transação, confere que o resumo por
   categoria atualizou (quantidade e total migraram de categoria) e que
   desfazer (Ctrl+Z) devolve o resumo ao estado original -- com a porta
   livre depois (zero-serving).
6. Nenhum dado real (não fictício) de finanças aparece nos arquivos
   versionados tocados por esta mudança (grep por padrões de segredo/e-mail
   real -- mesmo padrão do eval_resumo_mensal_impressao.py).
7. O resumo também expõe barras horizontais por categoria do mês
   selecionado (valor + % do recorte), em HTML/CSS puro reaproveitando as
   classes `.barra-*` já provadas em contraste AA -- sem biblioteca nova
   --, com `role="img"` +
   texto alternativo (sinal não depende só da cor) e a tabela acessível
   como equivalente textual. O e2e dedicado também troca o filtro de mês
   e confere que as barras acompanham.

Nota: roda só o e2e desta funcionalidade (não a bateria completa do
projeto) -- `npm run evals` já cobre o agregado ao fechar a mudança.

Uso: python3 scripts/eval_resumo_categoria_tela.py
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
E2E_SCRIPT = ROOT / "scripts" / "e2e-resumo-categoria-tela.mjs"
PORT = 4327
MINIMO_ASSERTS = 10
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


def _concat_app_html() -> str:
    """Concatena todos os `*.html` de `src/app` -- o resumo por categoria do recorte vive em
    `app-resumo-mes-categoria` (src/app/resumo-mes-categoria/), não mais só em app.html."""
    return "\n".join(p.read_text(encoding="utf-8") for p in sorted((ROOT / "src/app").rglob("*.html")))


def check_ui_testids() -> None:
    texto = _concat_app_html()
    checks = {
        "painel-resumo-mes-categoria": 'data-testid="painel-resumo-mes-categoria"' in texto,
        "tabela-resumo-mes-categoria": 'data-testid="tabela-resumo-mes-categoria"' in texto,
        "resumo-mes-categoria-vazio": 'data-testid="resumo-mes-categoria-vazio"' in texto,
        "caption acessível": (
            "t().porCategoria.legenda" in texto
            and "Total, quantidade e percentual por categoria" in (ROOT / "src/app/idioma/textos.pt.ts").read_text(encoding="utf-8")
        ),
        "cabeçalhos scope=col": texto.count('<th scope="col">') >= 4,
        "tabela-responsiva (legibilidade 360px)": "tabela-resumo-mes-categoria tabela-responsiva" in texto,
    }
    ok = all(checks.values())
    record("app.html expõe os testids e a estrutura acessível do resumo por categoria", ok, str(checks))


def check_barras_mes() -> None:
    """Barras horizontais por categoria do mês selecionado: reaproveitam as
    classes .barra-* já provadas em contraste AA (eval_contraste_aa.py) --
    sem biblioteca nova -- e têm texto alternativo pra leitor de tela,
    acompanhadas pela tabela já acessível (equivalente textual)."""
    texto = _concat_app_html()
    checks = {
        "barras-resumo-mes-categoria": 'data-testid="barras-resumo-mes-categoria"' in texto,
        "role=img": 'role="img"' in texto and 'descricaoResumoCategoriasRecorte()' in texto,
        "barra por categoria com data-testid dinâmico": "'barra-resumo-mes-categoria-' + item.categoria" in texto,
        "reaproveita classes barra-linha/barra-trilha/barra-fill (sem CSS novo de cor)": (
            "barra-linha" in texto and "barra-trilha" in texto and "barra-fill" in texto
        ),
        "sinal não depende só da cor (classe negativo + valor numérico com sinal)": "[class.negativo]=\"item.valor < 0\"" in texto,
    }
    ok = all(checks.values())
    record("app.html tem as barras horizontais do mês selecionado, acessíveis e sem lib nova", ok, str(checks))


def check_spec_coverage() -> None:
    path = ROOT / "src/app/app.spec.ts"
    texto = path.read_text(encoding="utf-8")
    marcador = "App — resumo por categoria abaixo da tabela de transações"
    if marcador not in texto:
        record("app.spec.ts: bloco do resumo por categoria com >=6 specs", False, "bloco não encontrado")
        return
    bloco = texto.split(marcador, 1)[1]
    fim = bloco.find("\ndescribe(", 1)
    if fim != -1:
        bloco = bloco[:fim]
    num_casos = len(re.findall(r"\bit\(", bloco))
    ok = num_casos >= 6
    record("app.spec.ts: bloco do resumo por categoria com >=6 specs", ok, f"casos={num_casos}")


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
        record("scripts/e2e-resumo-categoria-tela.mjs existe", False, str(E2E_SCRIPT))
        return
    record("scripts/e2e-resumo-categoria-tela.mjs existe", True)

    verde, ok, total, saida = rodar_e2e()
    print("\n--- saída do e2e-resumo-categoria-tela ---")
    print(saida)
    record(f"e2e verde ({ok}/{total})", verde, "" if verde else f"ok={ok} total={total}")
    record(f"pelo menos {MINIMO_ASSERTS} asserts no e2e do resumo por categoria", total >= MINIMO_ASSERTS, f"total={total}")
    ok_porta = porta_livre(PORT)
    record("porta do e2e livre depois (zero-serving)", ok_porta)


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
    check_barras_mes()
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
