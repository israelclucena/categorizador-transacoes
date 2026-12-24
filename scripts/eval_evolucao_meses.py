#!/usr/bin/env python3
"""Eval: "Categorizador: ver a evolução dos últimos 6 meses por
categoria", na área de resumo (seção "Últimos meses", abaixo de "Por
categoria", na tela principal).

Critérios (definidos antes de rodar, Protocolo Gerador-Avaliador):
1. A UI expõe a seção (`evolucao-meses`) com o seletor de categoria
   (`select-categoria-evolucao`), o gráfico acessível (`evolucao-grafico`,
   role="img" + aria-label) e a tabela equivalente para leitor de tela
   (`evolucao-tabela`), num componente PRÓPRIO (`app-evolucao-meses`,
   src/app/evolucao-meses/), não espalhado em app.html/app.css.
2. Mês sem NENHUMA transação importada aparece como lacuna rotulada
   ("sem dados", testid `evolucao-lacuna-<mes>`), nunca como barra de
   valor zero -- distinto de um mês com dado mas zero na série escolhida.
3. O CSS do componente próprio fica dentro do orçamento de erro do
   Angular para estilo por componente (`anyComponentStyle` em
   angular.json, 16kB) -- não só confiado ao `ng build`: medido aqui
   também, nos bytes reais do arquivo.
4. Nenhuma biblioteca de gráfico nova é usada (sem dependência nova em
   package.json) -- o gráfico é CSS/divs, mesmo padrão das demais barras
   do projeto (`.barra-fill`/`.barra-trilha`).
5. `app.spec.ts` tem um bloco de testes dedicado com pelo menos 10
   `it(...)` cobrindo os 5 casos pedidos (1 mês só, meses com lacuna,
   mais de 6 meses, categoria que some, valores negativos).
6. `ng test` roda e passa (suite inteira, não só o bloco novo).
7. `ng build` (produção) roda e passa.
8. E2E dedicado (`scripts/e2e-evolucao-meses.mjs`): importa um CSV
   sintético com lacuna no meio, confere a barra real + a lacuna rotulada
   + a tabela, troca de categoria só por teclado (Tab + ArrowDown+Enter,
   sem mouse) e confere 360px sem overflow -- com a porta livre depois
   (zero-serving).
9. `eval_contraste_aa.py` (bateria própria de contraste) continua 100% --
   esta mudança não introduz nenhum par de cor novo fora dos tokens já
   medidos (primary/error/on-surface-variant sobre surface).
10. Nenhum dado real (não fictício) de finanças aparece nos arquivos
    versionados tocados por esta mudança (grep por padrões de segredo/
    e-mail real -- mesmo padrão dos demais evals do projeto).

Nota: roda o e2e desta funcionalidade e o eval vizinho de contraste
diretamente tocado -- não a bateria completa do projeto (isso é
`npm run evals`, chamado uma única vez ao fechar o card).

Uso: python3 scripts/eval_evolucao_meses.py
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
E2E_SCRIPT = ROOT / "scripts" / "e2e-evolucao-meses.mjs"
PORT = 4331
MINIMO_ASSERTS = 12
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


def check_componente_proprio() -> None:
    base = ROOT / "src/app/evolucao-meses"
    ts = base / "evolucao-meses.ts"
    html = base / "evolucao-meses.html"
    css = base / "evolucao-meses.css"
    checks = {
        "evolucao-meses.ts existe": ts.is_file(),
        "evolucao-meses.html existe": html.is_file(),
        "evolucao-meses.css existe": css.is_file(),
    }
    ok = all(checks.values())
    record("componente próprio app-evolucao-meses existe (ts/html/css)", ok, str(checks))
    if not ok:
        return

    texto_ts = ts.read_text(encoding="utf-8")
    texto_html = html.read_text(encoding="utf-8")
    checks_estrutura = {
        "selector app-evolucao-meses": "selector: 'app-evolucao-meses'" in texto_ts,
        "styleUrl próprio": "styleUrl: './evolucao-meses.css'" in texto_ts,
        "evolucao-meses (testid da seção)": 'data-testid="evolucao-meses"' in texto_html,
        "select-categoria-evolucao": 'data-testid="select-categoria-evolucao"' in texto_html,
        "evolucao-grafico com role=img + aria-label": 'role="img"' in texto_html and '[attr.aria-label]="descricaoAcessivel()"' in texto_html,
        "evolucao-tabela (equivalente leitor de tela)": 'data-testid="evolucao-tabela"' in texto_html,
        "lacuna rotulada, não zero": "evolucao-lacuna-" in texto_html and "t().evolucao.semDados" in texto_html
        and "semDados: 'sem dados'" in (ROOT / "src/app/idioma/textos.pt.ts").read_text(encoding="utf-8"),
    }
    ok_estrutura = all(checks_estrutura.values())
    record("app-evolucao-meses expõe a estrutura acessível (seletor, gráfico, tabela, lacuna)", ok_estrutura, str(checks_estrutura))

    tamanho = css.stat().st_size
    ok_css = tamanho <= LIMITE_CSS_BYTES
    record(
        f"CSS do componente próprio dentro do orçamento de 16kB (anyComponentStyle)",
        ok_css,
        f"{tamanho} bytes (limite {LIMITE_CSS_BYTES})",
    )


def check_sem_lib_grafico_nova() -> None:
    package_json = (ROOT / "package.json").read_text(encoding="utf-8")
    suspeitos = ["chart.js", "d3", "recharts", "echarts", "highcharts", "ngx-charts", "apexcharts", "victory"]
    achados = [nome for nome in suspeitos if nome in package_json.lower()]
    record("nenhuma biblioteca de gráfico nova em package.json", not achados, f"achados={achados}" if achados else "")


def check_wiring_app() -> None:
    app_ts = (ROOT / "src/app/app.ts").read_text(encoding="utf-8")
    app_html = (ROOT / "src/app/app.html").read_text(encoding="utf-8")
    painel_html = (ROOT / "src/app/painel-analises/painel-analises.html").read_text(encoding="utf-8")
    checks = {
        "app.ts expõe itensEvolucaoMeses": "itensEvolucaoMeses = computed" in app_ts,
        "app.ts expõe mesesJanelaEvolucao (até 6 meses)": "mesesJanelaEvolucao = computed" in app_ts,
        "app.ts expõe mediaEvolucaoMeses e mesMaisAltoEvolucaoMeses": "mediaEvolucaoMeses = computed" in app_ts and "mesMaisAltoEvolucaoMeses = computed" in app_ts,
        "app.html passa os inputs para app-painel-analises": "[itensEvolucaoMeses]=\"itensEvolucaoMeses()\"" in app_html,
        "painel-analises.html usa app-evolucao-meses": "<app-evolucao-meses" in painel_html,
    }
    ok = all(checks.values())
    record("app.ts/app.html/painel-analises.html ligam a evolução dos últimos meses de ponta a ponta", ok, str(checks))


def check_spec_coverage() -> None:
    path = ROOT / "src/app/app.spec.ts"
    texto = path.read_text(encoding="utf-8")
    marcador = 'App — evolução dos últimos meses por categoria (seção "Últimos meses")'
    if marcador not in texto:
        record("app.spec.ts: bloco da evolução dos últimos meses com >=10 specs", False, "bloco não encontrado")
        return
    bloco = texto.split(marcador, 1)[1]
    fim = bloco.find("\ndescribe(", 1)
    if fim != -1:
        bloco = bloco[:fim]
    num_casos = len(re.findall(r"\bit\(", bloco))
    casos_pedidos = {
        "1 mês só": "1 mês só" in bloco,
        "meses com lacuna": "lacuna" in bloco,
        "mais de 6 meses": "mais de 6 meses" in bloco,
        "categoria que some": '"some"' in bloco or "some (zero real)" in bloco or "é zero real, não lacuna" in bloco,
        "valores negativos": "valores negativos" in bloco,
    }
    ok = num_casos >= 10 and all(casos_pedidos.values())
    record(
        "app.spec.ts: bloco da evolução dos últimos meses com >=10 specs cobrindo os 5 casos do card",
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
        record("scripts/e2e-evolucao-meses.mjs existe", False, str(E2E_SCRIPT))
        return
    record("scripts/e2e-evolucao-meses.mjs existe", True)

    verde, ok, total, saida = rodar_script(E2E_SCRIPT, timeout=180)
    print("\n--- saída do e2e-evolucao-meses ---")
    print(saida)
    record(f"e2e verde ({ok}/{total})", verde, "" if verde else f"ok={ok} total={total}")
    record(f"pelo menos {MINIMO_ASSERTS} asserts no e2e da evolução dos últimos meses", total >= MINIMO_ASSERTS, f"total={total}")
    ok_porta = porta_livre(PORT)
    record("porta do e2e livre depois (zero-serving)", ok_porta)


def check_contraste_aa() -> None:
    script = ROOT / "scripts" / "eval_contraste_aa.py"
    try:
        proc = subprocess.run(["python3", str(script)], cwd=ROOT, capture_output=True, text=True, timeout=60)
        saida = proc.stdout + proc.stderr
        m = re.search(r"Score:\s*(\d+)/(\d+)", saida)
        ok_count, total = (int(m.group(1)), int(m.group(2))) if m else (0, 0)
        ok = proc.returncode == 0 and total > 0 and ok_count == total
        record(f"eval_contraste_aa.py continua 100% ({ok_count}/{total})", ok, "" if ok else saida[-1200:])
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
    check_componente_proprio()
    check_sem_lib_grafico_nova()
    check_wiring_app()
    check_spec_coverage()
    run_cmd("npm test -- --watch=false", ["npm", "test", "--", "--watch=false"], timeout=180)
    run_cmd("npx ng build", ["npx", "ng", "build"], timeout=180)
    check_e2e()
    check_contraste_aa()
    check_no_real_data()

    total = len(results)
    ok_count = sum(1 for _, ok, _ in results if ok)
    print(f"\nScore: {ok_count}/{total}")
    return 0 if ok_count == total else 1


if __name__ == "__main__":
    sys.exit(main())
