#!/usr/bin/env python3
"""Eval: orçamento mensal total com "quanto ainda posso gastar no mês", no
topo do resumo da tela principal (e, só leitura, no resumo de impressão).

Critérios (definidos antes de rodar, Protocolo Gerador-Avaliador):
1. A UI expõe o bloco (`data-testid="orcamento-mes"`) com um campo de
   orçamento mensal total opcional, e quando há orçamento definido: gasto
   até agora, quanto falta (ou "Estourou em"), quanto dá por dia até o fim
   do mês (só no mês corrente) e uma barra de progresso (role="img" +
   aria-label) com estado em TEXTO e ÍCONE além da cor (classes
   dentro/apertado/estourado). Sem orçamento definido, mostra um convite
   em vez de inventar número.
2. `calcularProgressoOrcamento` (função pura, orcamento.service.ts)
   classifica corretamente: sem orçamento -> "sem-orcamento"; usa o valor
   absoluto do gasto; estourado acima de 100%; "apertado" só quando
   percentual >= 85% E ainda falta mês (antes do dia 25); mês diferente do
   corrente nunca mostra "por dia" nem "dias restantes".
3. `orcamento.service.spec.ts` cobre os casos de aceite: cálculo por dia,
   mês de 28 a 31 dias (28/29/30/31), estourado, sem orçamento e mês
   passado sem "por dia".
4. `ng test` roda e passa (suite inteira, não só os specs novos).
5. E2E dedicado (`scripts/e2e-orcamento-mes.mjs`): define o orçamento só
   com teclado, confere os estados (dentro/apertado-ou-dentro conforme o
   dia real/estourado) com texto + ícone, confere que o gasto do bloco é
   só do mês corrente (não soma outros meses), persiste no reload, o
   resumo de impressão de um mês passado não mostra "por dia", e apagar o
   campo remove o orçamento -- com a porta livre depois (zero-serving) e
   360px sem overflow.
6. O orçamento entra no backup completo (preferencias.orcamentoMensal) e
   um arquivo de backup salvo antes dessa chave existir continua
   carregando (coberto por backup.service.spec.ts).
7. Nenhum dado real (não fictício) de finanças aparece nos arquivos
   versionados tocados por esta mudança.
8. CSS dos componentes próprios (orcamento-mes) dentro do orçamento de
   16kB (anyComponentStyle do angular.json) -- medido aqui, não só
   confiado ao `ng build`.

Uso: python3 scripts/eval_orcamento_mes.py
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
E2E_SCRIPT = ROOT / "scripts" / "e2e-orcamento-mes.mjs"
PORT = 4333
MINIMO_ASSERTS = 18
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


def check_ui_testids() -> None:
    texto = "\n".join(p.read_text(encoding="utf-8") for p in sorted((ROOT / "src/app").rglob("*.html")))
    checks = {
        "orcamento-mes": 'data-testid="orcamento-mes"' in texto,
        "orcamento-convite (sem orçamento, sem número inventado)": 'data-testid="orcamento-convite"' in texto,
        "orcamento-gasto / orcamento-restante / orcamento-por-dia": (
            'data-testid="orcamento-gasto"' in texto
            and 'data-testid="orcamento-restante"' in texto
            and 'data-testid="orcamento-por-dia"' in texto
        ),
        "por-dia só aparece quando porDia !== null (mês corrente)": "progresso().porDia !== null" in texto,
        "role=img na barra de progresso + aria-label com descricaoBarra": (
            'role="img"' in texto and "descricaoBarra()" in texto
        ),
        "estado usa classes dentro/apertado/estourado (cor) além do texto/ícone": (
            "progresso().estado === 'dentro'" in texto
            and "progresso().estado === 'apertado'" in texto
            and "progresso().estado === 'estourado'" in texto
        ),
        "ícone com aria-hidden (decorativo, texto já carrega o significado)": 'aria-hidden="true" class="orcamento-icone"' in texto,
        "componente usado na tela principal (editável)": '[editavel]="true"' in texto,
        "componente usado no resumo de impressão (só leitura)": '[editavel]="false"' in texto,
    }
    ok = all(checks.values())
    record("app.html expõe o bloco de orçamento mensal, acessível, nos dois lugares", ok, str(checks))


def check_pure_function() -> None:
    texto = (ROOT / "src/app/services/orcamento.service.ts").read_text(encoding="utf-8")
    checks = {
        "calcularProgressoOrcamento exportado (função pura, testável sem DI)": "export function calcularProgressoOrcamento" in texto,
        "limiar de 85% pra \"apertado\"": "LIMIAR_APERTADO_PERCENTUAL = 85" in texto,
        "limiar do dia 25 (antes dele, 85%+ é alerta; depois, é esperado)": "DIA_LIMIAR_APERTADO = 25" in texto,
        "usa Math.abs do gasto (sinal não importa)": "Math.abs(emCentavos(gastoMes))" in texto,
        "orçamento <= 0 vira sem-orcamento": "orcamentoCentavos <= 0" in texto,
        "mês diferente do corrente nunca calcula \"por dia\"": "ehMesAtual && diasRestantes" in texto,
    }
    ok = all(checks.values())
    record("orcamento.service.ts: função pura calcularProgressoOrcamento cobre os critérios de estado", ok, str(checks))


def check_spec_coverage() -> None:
    path = ROOT / "src/app/services/orcamento.service.spec.ts"
    if not path.exists():
        record("orcamento.service.spec.ts existe com os casos de aceite", False, "arquivo não encontrado")
        return
    texto = path.read_text(encoding="utf-8")
    casos = {
        "cálculo de \"por dia\"": "por dia" in texto,
        "mês de 28 dias": "28 dias" in texto,
        "mês de 31 dias": "31 dias" in texto,
        "estourado": "estourado" in texto,
        "sem orçamento": "sem-orcamento" in texto or "sem orçamento" in texto,
        "mês passado sem \"por dia\"": "mês passado" in texto,
    }
    num_casos = len(re.findall(r"\bit\(", texto))
    ok = all(casos.values()) and num_casos >= 15
    record("orcamento.service.spec.ts cobre os casos de aceite (por dia, 28-31 dias, estourado, sem orçamento, mês passado)", ok, f"{casos}, casos={num_casos}")


def check_css_budget() -> None:
    css = ROOT / "src/app/orcamento-mes/orcamento-mes.css"
    if not css.exists():
        record("orcamento-mes.css existe dentro do orçamento de 16kB", False, "arquivo não encontrado")
        return
    tamanho = css.stat().st_size
    ok = tamanho <= LIMITE_CSS_BYTES
    record(f"CSS do componente orcamento-mes dentro do orçamento de 16kB (anyComponentStyle)", ok, f"{tamanho} bytes")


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
        record("scripts/e2e-orcamento-mes.mjs existe", False, str(E2E_SCRIPT))
        return
    record("scripts/e2e-orcamento-mes.mjs existe", True)

    verde, ok, total, saida = rodar_e2e()
    print("\n--- saída do e2e-orcamento-mes ---")
    print(saida)
    record(f"e2e verde ({ok}/{total})", verde, "" if verde else f"ok={ok} total={total}")
    record(f"pelo menos {MINIMO_ASSERTS} asserts no e2e do orçamento mensal", total >= MINIMO_ASSERTS, f"total={total}")
    ok_porta = porta_livre(PORT)
    record("porta do e2e livre depois (zero-serving)", ok_porta)


def check_backup_compat() -> None:
    texto = (ROOT / "src/app/services/backup.service.ts").read_text(encoding="utf-8")
    checks = {
        "PreferenciasBackup inclui orcamentoMensal": "orcamentoMensal: number | null" in texto,
        "arquivo sem a chave (undefined) continua válido (compat com backup antigo)": "orcamentoMensal === undefined" in texto,
    }
    ok = all(checks.values())
    record("backup.service.ts: orçamento entra no backup, compatível com arquivo salvo antes dele existir", ok, str(checks))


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
    check_ui_testids()
    check_pure_function()
    check_spec_coverage()
    check_css_budget()
    check_backup_compat()
    run_cmd("npm test -- --watch=false", ["npm", "test", "--", "--watch=false"], timeout=180)
    check_e2e()
    check_no_real_data()

    total = len(results)
    ok_count = sum(1 for _, ok, _ in results if ok)
    print(f"\nScore: {ok_count}/{total}")
    return 0 if ok_count == total else 1


if __name__ == "__main__":
    sys.exit(main())
