#!/usr/bin/env python3
"""Eval: "Categorizador: ver o que subiu e o que caiu em relação ao mês
anterior", na área de resumo do mês selecionado (página de resumo de
impressão).

Critérios (definidos antes de rodar, Protocolo Gerador-Avaliador):
1. A UI expõe a seção comparativa (`folha-resumo-comparativo`) com a tabela
   acessível (`tabela-comparativo-categorias`, cabeçalhos Categoria/Atual/
   Anterior/Diferença/Sinal) e os destaques de maiores altas/quedas.
2. Mês sem transação no mês anterior mostra uma explicação em vez de
   números (`comparativo-sem-anterior`), e a tabela comparativa não aparece.
3. Sinal da comparação é indicado por TEXTO ("subiu"/"caiu"/"estável"),
   não só cor/seta -- a seta é decorativa (aria-hidden).
4. `app.css` reaproveita a classe responsiva `.tabela-responsiva` na nova
   tabela (legibilidade garantida em 360px, mesmo mecanismo já provado
   pelas outras tabelas do projeto) e define o token de cor "sucesso" (subiu)
   medido em `eval_contraste_aa.py`.
5. `app.spec.ts` tem um bloco de testes dedicado com pelo menos 8 `it(...)`
   cobrindo os 5 casos pedidos (sem mês anterior, categoria nova, categoria
   que sumiu, valores iguais, mês anterior zerado na categoria).
6. `ng test` roda e passa (suite inteira, não só o bloco novo).
7. E2E dedicado (`scripts/e2e-comparativo-mes-anterior.mjs`): importa um CSV
   sintético com 2 meses, troca de mês no seletor da página de resumo e
   confere a tabela comparativa, os destaques, a troca pro mês sem anterior
   e 360px sem overflow -- com a porta livre depois (zero-serving).
8. `eval_contraste_aa.py` (bateria própria de contraste) continua 100% --
   cobre os pares 'subiu'/'caiu' contra a superfície, nos dois temas.
9. `eval_resumo_mensal_impressao.py` (vizinho que já cobria esta mesma
   página -- PDF de 1 página) continua verde: esta mudança não pode
   quebrá-lo.
10. Nenhum dado real (não fictício) de finanças aparece nos arquivos
    versionados tocados por esta mudança (grep por padrões de segredo/
    e-mail real -- mesmo padrão dos demais evals do projeto).

Nota: roda o e2e desta funcionalidade e os dois evals vizinhos diretamente
tocados (contraste e resumo mensal) -- não a bateria completa do projeto
(isso é `npm run evals`, chamado uma única vez ao fechar o card).

Uso: python3 scripts/eval_comparativo_mes_anterior.py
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
E2E_SCRIPT = ROOT / "scripts" / "e2e-comparativo-mes-anterior.mjs"
PORT = 4329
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


def check_ui_estrutura() -> None:
    # o HTML/CSS da área de resumo vive em componentes próprios (src/app/*/), não só no componente raiz
    texto = "\n".join(p.read_text(encoding="utf-8") for p in sorted((ROOT / "src/app").rglob("*.html")))
    checks = {
        "folha-resumo-comparativo": 'data-testid="folha-resumo-comparativo"' in texto,
        "tabela-comparativo-categorias": 'data-testid="tabela-comparativo-categorias"' in texto,
        "comparativo-sem-anterior": 'data-testid="comparativo-sem-anterior"' in texto,
        "comparativo-maiores-altas": 'data-testid="comparativo-maiores-altas"' in texto,
        "comparativo-maiores-quedas": 'data-testid="comparativo-maiores-quedas"' in texto,
        "cabeçalhos scope=col na tabela comparativa": (
            re.search(r'<th scope="col">\{\{ t\(\).comum.categoria \}\}</th>\s*<th scope="col" class="numero">\{\{ t\(\).impressao.atual \}\}</th>', texto) is not None
        ),
        "tabela-responsiva (legibilidade 360px)": 'table class="tabela-responsiva" data-testid="tabela-comparativo-categorias"' in texto,
        "sinal em texto, não só cor/seta": "t().impressao.sinais[item.sinal]" in texto
        and "sinais: { subiu: 'subiu', caiu: 'caiu', estavel: 'estável' }" in (ROOT / "src/app/idioma/textos-impressao.ts").read_text(encoding="utf-8")
        and 'aria-hidden="true"' in texto,
        "nova (sem % infinito)": "item.nova" in texto and "nova" in texto,
    }
    ok = all(checks.values())
    record("app.html expõe a estrutura acessível do comparativo com o mês anterior", ok, str(checks))


def check_token_cor() -> None:
    # o HTML/CSS da área de resumo vive em componentes próprios (src/app/*/), não só no componente raiz
    texto = "\n".join(p.read_text(encoding="utf-8") for p in [ROOT / "src/styles.css", *sorted((ROOT / "src/app").rglob("*.css"))])
    checks = {
        "--md-sys-color-sucesso definido no tema claro": "--md-sys-color-sucesso: #146c2e;" in texto,
        "--md-sys-color-sucesso definido no tema escuro": "--md-sys-color-sucesso: #8fdb9a;" in texto,
        "--md-sys-color-sucesso forçado no CSS de impressão": texto.count("--md-sys-color-sucesso:") >= 3,
        ".comparativo-subiu usa o token sucesso": ".comparativo-subiu {\n  color: var(--md-sys-color-sucesso);" in texto,
        ".comparativo-caiu usa o token error (já provado em contraste AA)": ".comparativo-caiu {\n  color: var(--md-sys-color-error);" in texto,
    }
    ok = all(checks.values())
    record("app.css define e usa o token de cor do comparativo nos 2 temas + impressão", ok, str(checks))


def check_spec_coverage() -> None:
    path = ROOT / "src/app/app.spec.ts"
    texto = path.read_text(encoding="utf-8")
    marcador = "App — comparação do resumo mensal com o mês anterior"
    if marcador not in texto:
        record("app.spec.ts: bloco do comparativo com >=8 specs", False, "bloco não encontrado")
        return
    bloco = texto.split(marcador, 1)[1]
    fim = bloco.find("\ndescribe(", 1)
    if fim != -1:
        bloco = bloco[:fim]
    num_casos = len(re.findall(r"\bit\(", bloco))
    casos_pedidos = {
        "sem mês anterior": "mês sem transação no mês anterior" in bloco,
        "categoria nova": 'categoria nova (sem transação no mês anterior)' in bloco,
        "categoria que sumiu": "categoria que sumiu no mês atual" in bloco,
        "valores iguais": "valores iguais ao mês anterior" in bloco,
        "mês anterior zerado": "mês anterior zerado na categoria" in bloco,
    }
    ok = num_casos >= 8 and all(casos_pedidos.values())
    record(
        "app.spec.ts: bloco do comparativo com >=8 specs cobrindo os 5 casos do card",
        ok,
        f"casos={num_casos} casos_pedidos={casos_pedidos}",
    )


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


def rodar_script(script: Path, timeout: int) -> tuple[bool, int, int, str]:
    proc = subprocess.run(["node", str(script)], cwd=ROOT, capture_output=True, text=True, timeout=timeout)
    saida = proc.stdout + proc.stderr
    m = re.search(r"Score:\s*(\d+)/(\d+)", saida)
    ok_count, total = (int(m.group(1)), int(m.group(2))) if m else (0, 0)
    verde = proc.returncode == 0 and total > 0 and ok_count == total
    return verde, ok_count, total, saida


def check_e2e() -> None:
    if not E2E_SCRIPT.exists():
        record("scripts/e2e-comparativo-mes-anterior.mjs existe", False, str(E2E_SCRIPT))
        return
    record("scripts/e2e-comparativo-mes-anterior.mjs existe", True)

    verde, ok, total, saida = rodar_script(E2E_SCRIPT, timeout=180)
    print("\n--- saída do e2e-comparativo-mes-anterior ---")
    print(saida)
    record(f"e2e verde ({ok}/{total})", verde, "" if verde else f"ok={ok} total={total}")
    record(f"pelo menos {MINIMO_ASSERTS} asserts no e2e do comparativo", total >= MINIMO_ASSERTS, f"total={total}")
    ok_porta = porta_livre(PORT)
    record("porta do e2e livre depois (zero-serving)", ok_porta)


def check_vizinhos_nao_quebraram() -> None:
    """Esta mudança tocou a tabela 'Maiores gastos' (fix de overflow a
    360px, pré-existente) e CSS compartilhado -- confere que o eval que já
    cobria esta mesma página de resumo (PDF de 1 página) continua verde."""
    script = ROOT / "scripts" / "eval_resumo_mensal_impressao.py"
    if not script.exists():
        record("eval vizinho eval_resumo_mensal_impressao.py existe", False, str(script))
        return
    if os.environ.get("EVALS_RUNNING_GUARD") == "1":
        # A bateria roda todo scripts/eval_*.py, este incluído, e reprova se ele cair: rodar aqui seria a 2ª vez.
        record("eval vizinho eval_resumo_mensal_impressao.py é conferido pela própria bateria", True)
        return
    try:
        proc = subprocess.run(
            ["python3", str(script)], cwd=ROOT, capture_output=True, text=True, timeout=180
        )
        saida = proc.stdout + proc.stderr
        m = re.search(r"Score:\s*(\d+)/(\d+)", saida)
        ok_count, total = (int(m.group(1)), int(m.group(2))) if m else (0, 0)
        ok = proc.returncode == 0 and total > 0 and ok_count == total
        record(f"eval vizinho eval_resumo_mensal_impressao.py continua verde ({ok_count}/{total})", ok, "" if ok else saida[-1200:])
    except subprocess.TimeoutExpired:
        record("eval vizinho eval_resumo_mensal_impressao.py continua verde", False, "timeout")


def check_contraste_aa() -> None:
    script = ROOT / "scripts" / "eval_contraste_aa.py"
    try:
        proc = subprocess.run(["python3", str(script)], cwd=ROOT, capture_output=True, text=True, timeout=60)
        saida = proc.stdout + proc.stderr
        m = re.search(r"Score:\s*(\d+)/(\d+)", saida)
        ok_count, total = (int(m.group(1)), int(m.group(2))) if m else (0, 0)
        ok = proc.returncode == 0 and total > 0 and ok_count == total
        record(f"eval_contraste_aa.py continua 100% ({ok_count}/{total}), incluindo subiu/caiu", ok, "" if ok else saida[-1200:])
    except subprocess.TimeoutExpired:
        record("eval_contraste_aa.py continua 100%", False, "timeout")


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
    check_ui_estrutura()
    check_token_cor()
    check_spec_coverage()
    run_cmd("npm test -- --watch=false", ["npm", "test", "--", "--watch=false"], timeout=180)
    check_e2e()
    check_contraste_aa()
    check_vizinhos_nao_quebraram()
    check_no_real_data()

    total = len(results)
    ok_count = sum(1 for _, ok, _ in results if ok)
    print(f"\nScore: {ok_count}/{total}")
    return 0 if ok_count == total else 1


if __name__ == "__main__":
    sys.exit(main())
