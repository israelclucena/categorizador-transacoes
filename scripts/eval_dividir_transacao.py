#!/usr/bin/env python3
"""Eval: dividir uma transação em 2 a 5 categorias (card: compra de mercado
com comida e farmácia na mesma nota).

Critérios (Protocolo Gerador-Avaliador, definidos antes de rodar):
1. `DivisaoService` (services/divisao.service.ts) expõe `validar` (2-5
   partes, categoria obrigatória, valor != 0 do mesmo sinal do total, soma
   em CENTAVOS batendo exatamente com o total) e `expandir` (uma linha por
   parte pra cálculos agregados).
2. `divisao.service.spec.ts` cobre soma fechando, centavos (0.1+0.2) e
   expansão -- pelo menos 12 `it(...)`.
3. Componente próprio `dividir-transacao/` com CSS isolado, dentro do
   limite de 16 kB (budget do angular.json), sem crescer `app.css` além do
   necessário pra coluna "Ações" (poucas linhas, reaproveitando classes já
   existentes de `.categoria-acoes`/`.regra-acoes`).
4. `app.ts`: os cálculos agregados (total por categoria, resumo abaixo da
   tabela, resumo mensal pra download, evolução dos últimos meses,
   exportação CSV) passam pela expansão de partes -- e `confirmarDivisao`
   NUNCA chama `rulesService.aprender` (regra aprendida não nasce de
   transação dividida).
5. `app.spec.ts` tem um bloco dedicado com pelo menos 10 `it(...)`.
6. `ng test` roda e passa (suite inteira).
7. `npx ng build` sai com exit 0 (sem erro -- warning de budget total não conta).
8. E2E dedicado (`scripts/e2e-dividir-transacao.mjs`): abre o painel só com
   teclado, confirma que o resto é calculado automaticamente, valida
   erro (role="alert") com entrada inválida, confere o resumo contando
   cada parte, desfaz pelo botão da linha, recarrega a página (persistência)
   e 360px sem overflow -- 100% verde, com a porta livre depois (zero-serving).
9. Nenhum dado real (não fictício) nos arquivos tocados.

Uso: python3 scripts/eval_dividir_transacao.py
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
E2E_SCRIPT = ROOT / "scripts" / "e2e-dividir-transacao.mjs"
PORT = 4333
MINIMO_ASSERTS_E2E = 15
MINIMO_SPECS_SERVICO = 12
MINIMO_SPECS_APP = 10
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


def check_divisao_service() -> None:
    path = ROOT / "src/app/services/divisao.service.ts"
    if not path.exists():
        record("DivisaoService existe com validar + expandir", False, "arquivo ausente")
        return
    texto = path.read_text(encoding="utf-8")
    checks = {
        "expõe validar(valorTotal, partes)": "validar(valorTotal: number" in texto,
        "expõe expandir(transacoes)": "expandir(transacoes:" in texto,
        "limite 2-5 partes": "MIN_PARTES = 2" in texto and "MAX_PARTES = 5" in texto,
        "soma em centavos inteiros (emCentavos)": "soma + emCentavos(parte.valor)" in texto,
        "exige mesmo sinal do total": "Math.sign(parte.valor) !== sinalTotal" in texto,
    }
    ok = all(checks.values())
    record("DivisaoService: validar + expandir cobrem os critérios do card", ok, str(checks))


def check_spec_servico() -> None:
    path = ROOT / "src/app/services/divisao.service.spec.ts"
    if not path.exists():
        record(f"divisao.service.spec.ts com >={MINIMO_SPECS_SERVICO} specs", False, "arquivo ausente")
        return
    texto = path.read_text(encoding="utf-8")
    num_casos = len(re.findall(r"\bit\(", texto))
    checks_centavos = "0.1 + 0.2" in texto or "0.1, valor: 0.1" in texto
    ok = num_casos >= MINIMO_SPECS_SERVICO and checks_centavos
    record(
        f"divisao.service.spec.ts: >={MINIMO_SPECS_SERVICO} specs incluindo caso de centavos (0.1+0.2)",
        ok,
        f"casos={num_casos} caso_centavos={checks_centavos}",
    )


def check_componente() -> None:
    comp_dir = ROOT / "src/app/dividir-transacao"
    ts = comp_dir / "dividir-transacao.ts"
    css = comp_dir / "dividir-transacao.css"
    html = comp_dir / "dividir-transacao.html"
    if not (ts.exists() and css.exists() and html.exists()):
        record("componente dividir-transacao/ (ts+html+css) existe", False, str(comp_dir))
        return
    record("componente dividir-transacao/ (ts+html+css) existe", True)

    tamanho = css.stat().st_size
    record(f"CSS do componente dentro do limite ({LIMITE_CSS_BYTES} bytes)", tamanho <= LIMITE_CSS_BYTES, f"{tamanho} bytes")


def check_sem_regra_aprendida() -> None:
    path = ROOT / "src/app/app.ts"
    texto = path.read_text(encoding="utf-8")
    marcador = "confirmarDivisao(id: string, partes: ParteTransacao[]): void {"
    if marcador not in texto:
        record("confirmarDivisao existe em app.ts", False, "método não encontrado")
        return
    bloco = texto.split(marcador, 1)[1]
    fim = bloco.find("\n  }\n")
    bloco = bloco[: fim if fim != -1 else 1200]
    ok = "rulesService.aprender" not in bloco
    record("confirmarDivisao NÃO chama rulesService.aprender (sem regra a partir de divisão)", ok, "" if ok else "chamada encontrada no método")


def check_agregacoes_expandidas() -> None:
    path = ROOT / "src/app/app.ts"
    texto = path.read_text(encoding="utf-8")
    checks = {
        "metasCategorias usa transacoesExpandidas": "this.filtroMes() === 'todos' ? this.transacoesExpandidas()" in texto,
        "resumoCategoriasRecorte usa transacoesFiltradasExpandidas": "this.agruparPorCategoria(this.transacoesFiltradasExpandidas())" in texto,
        "resumoMensalPorCategoria usa transacoesFiltradasExpandidas": "for (const transacao of this.transacoesFiltradasExpandidas())" in texto,
        "evolução dos últimos meses usa transacoesExpandidas": "for (const transacao of this.transacoesExpandidas())" in texto,
        "exportarCsv expande as partes": "gerarCsv(this.transacoesFiltradasExpandidas())" in texto,
    }
    ok = all(checks.values())
    record("app.ts: total/resumo/resumo-mensal/evolução/exportação contam cada parte (DivisaoService.expandir)", ok, str(checks))


def check_spec_app() -> None:
    path = ROOT / "src/app/app.spec.ts"
    texto = path.read_text(encoding="utf-8")
    marcador = "App — dividir uma transação em 2 a 5 categorias"
    if marcador not in texto:
        record(f"app.spec.ts: bloco da divisão com >={MINIMO_SPECS_APP} specs", False, "bloco não encontrado")
        return
    bloco = texto.split(marcador, 1)[1]
    fim = bloco.find("\ndescribe(", 1)
    if fim != -1:
        bloco = bloco[:fim]
    num_casos = len(re.findall(r"\bit\(", bloco))
    ok = num_casos >= MINIMO_SPECS_APP
    record(f"app.spec.ts: bloco da divisão com >={MINIMO_SPECS_APP} specs", ok, f"casos={num_casos}")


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
        record("scripts/e2e-dividir-transacao.mjs existe", False, str(E2E_SCRIPT))
        return
    record("scripts/e2e-dividir-transacao.mjs existe", True)

    verde, ok, total, saida = rodar_e2e()
    print("\n--- saída do e2e-dividir-transacao ---")
    print(saida)
    record(f"e2e verde ({ok}/{total})", verde, "" if verde else f"ok={ok} total={total}")
    record(f"pelo menos {MINIMO_ASSERTS_E2E} asserts no e2e da divisão", total >= MINIMO_ASSERTS_E2E, f"total={total}")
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
    candidatos = [
        t for t in tracked if not t.endswith("package-lock.json") and not t.endswith(".png") and not t.endswith(".gif")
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
    check_divisao_service()
    check_spec_servico()
    check_componente()
    check_sem_regra_aprendida()
    check_agregacoes_expandidas()
    check_spec_app()
    run_cmd("npm test -- --watch=false", ["npm", "test", "--", "--watch=false"], timeout=180)
    run_cmd("npx ng build", ["npx", "ng", "build"], timeout=180)
    check_e2e()
    check_no_real_data()

    total = len(results)
    ok_count = sum(1 for _, ok, _ in results if ok)
    print(f"\nScore: {ok_count}/{total}")
    return 0 if ok_count == total else 1


if __name__ == "__main__":
    sys.exit(main())
