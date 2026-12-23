#!/usr/bin/env python3
"""Eval: meta mensal por categoria com progresso, no painel "Resumo por
categoria".

Critérios (definidos antes de rodar, Protocolo Gerador-Avaliador):
1. A UI expõe a seção de metas (`data-testid="metas-categoria"`), com um
   campo de meta opcional por categoria e, quando há meta definida, uma
   barra de progresso (role="img" + aria-label) e um estado com TEXTO e
   ÍCONE além da cor (classes dentro/perto/acima).
2. `calcularProgressoMeta` (função pura, metas.service.ts) classifica
   corretamente: sem meta -> "sem-meta"; 79% -> "dentro"; 80% (limiar) e
   100% -> "perto"; acima de 100% -> "acima"; meta zero ou negativa ->
   "sem-meta"; usa o valor absoluto do gasto (negativo ou positivo).
3. `app.spec.ts` tem um bloco de testes dedicado com pelo menos 10 `it(...)`.
4. `ng test` roda e passa (suite inteira, não só o bloco novo).
5. E2E dedicado (`scripts/e2e-meta-categoria.mjs`): define uma meta só com
   teclado, confere o estado "acima" (texto + ícone), reduz a meta pra
   "dentro", troca de mês (meta é por categoria, não por mês -- some da
   lista no mês sem a categoria e reaparece ao voltar), recarrega a página
   (persistência local) e apaga a meta (volta a "sem meta") -- com a porta
   livre depois (zero-serving) e 360px sem overflow.
6. Arquivo de "Salvar regras" sobe pra versão 2 (inclui metas) e um arquivo
   da versão 1 (sem metas) continua carregando -- coberto por
   rules-file.service.spec.ts e pelo e2e vizinho
   (e2e-regras-salvar-carregar.mjs, que usa um arquivo versão 1 no caso 2).
7. Contraste AA do novo token `--md-sys-color-tertiary` (estado "perto"),
   nos dois temas -- coberto por eval_contraste_aa.py.
8. Nenhum dado real (não fictício) de finanças aparece nos arquivos
   versionados tocados por esta mudança.

Uso: python3 scripts/eval_meta_categoria.py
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
E2E_SCRIPT = ROOT / "scripts" / "e2e-meta-categoria.mjs"
PORT = 4331
MINIMO_ASSERTS = 14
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
    # o HTML/CSS da área de resumo vive em componentes próprios (src/app/*/), não só no componente raiz
    texto = "\n".join(p.read_text(encoding="utf-8") for p in sorted((ROOT / "src/app").rglob("*.html")))
    checks = {
        "metas-categoria": 'data-testid="metas-categoria"' in texto,
        "meta-input dinâmico por categoria": "'meta-input-' + item.categoria" in texto,
        "meta-estado dinâmico por categoria": "'meta-estado-' + item.categoria" in texto,
        "role=img na barra de progresso + aria-label com descricaoProgressoMeta": (
            'role="img"' in texto and "descricaoProgressoMeta(item)" in texto
        ),
        "estado usa classes dentro/perto/acima (cor) além do texto/ícone": (
            "item.estadoMeta === 'dentro'" in texto
            and "item.estadoMeta === 'perto'" in texto
            and "item.estadoMeta === 'acima'" in texto
        ),
        "ícone com aria-hidden (decorativo, texto já carrega o significado)": 'aria-hidden="true" class="meta-icone"' in texto,
    }
    ok = all(checks.values())
    record("app.html expõe a seção de metas por categoria, acessível", ok, str(checks))


def check_pure_function() -> None:
    texto = (ROOT / "src/app/services/metas.service.ts").read_text(encoding="utf-8")
    checks = {
        "calcularProgressoMeta exportado (função pura, testável sem DI)": "export function calcularProgressoMeta" in texto,
        "limiar de 80% pra \"perto\"": "LIMIAR_PERTO = 80" in texto,
        "usa Math.abs do gasto (sinal não importa)": "Math.abs(emCentavos(gasto))" in texto,
        "meta <= 0 vira sem-meta": "metaCentavos <= 0" in texto,
    }
    ok = all(checks.values())
    record("metas.service.ts: função pura calcularProgressoMeta cobre os critérios de estado", ok, str(checks))


def check_spec_coverage() -> None:
    path = ROOT / "src/app/app.spec.ts"
    texto = path.read_text(encoding="utf-8")
    marcador = "App — meta mensal por categoria com progresso"
    if marcador not in texto:
        record("app.spec.ts: bloco da meta por categoria com >=10 specs", False, "bloco não encontrado")
        return
    bloco = texto.split(marcador, 1)[1]
    fim = bloco.find("\ndescribe(", 1)
    if fim != -1:
        bloco = bloco[:fim]
    num_casos = len(re.findall(r"\bit\(", bloco))
    ok = num_casos >= 10
    record("app.spec.ts: bloco da meta por categoria com >=10 specs", ok, f"casos={num_casos}")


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
        record("scripts/e2e-meta-categoria.mjs existe", False, str(E2E_SCRIPT))
        return
    record("scripts/e2e-meta-categoria.mjs existe", True)

    verde, ok, total, saida = rodar_e2e()
    print("\n--- saída do e2e-meta-categoria ---")
    print(saida)
    record(f"e2e verde ({ok}/{total})", verde, "" if verde else f"ok={ok} total={total}")
    record(f"pelo menos {MINIMO_ASSERTS} asserts no e2e da meta por categoria", total >= MINIMO_ASSERTS, f"total={total}")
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
    check_ui_testids()
    check_pure_function()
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
