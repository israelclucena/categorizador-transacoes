#!/usr/bin/env python3
"""Eval: tema claro/escuro e tokens M3.

Critérios (Protocolo Gerador-Avaliador, definidos antes de implementar):
1. Zero cores hex soltas no CSS fora dos blocos de tokens M3 (:host e
   :host(.tema-escuro)) — todo o resto do arquivo usa var(--md-sys-color-*).
2. Existem dois blocos de tokens (claro em :host{...} e escuro em
   :host(.tema-escuro){...}) redefinindo o MESMO conjunto de variáveis.
3. TemaService existe, tem modo 'segue o sistema' por padrão (sem
   preferência salva) e um método para alternar/persistir a escolha.
4. app.html referencia o serviço de tema (botão de alternância ligado a
   tema()/alternarTema()).
5. `ng test` (suíte inteira, incluindo tema.service.spec.ts) passa.

Uso: python3 scripts/eval_tema_claro_escuro.py
"""
from __future__ import annotations

import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
APP_CSS = ROOT / "src/app/app.css"
APP_HTML = ROOT / "src/app/app.html"
APP_TS = ROOT / "src/app/app.ts"
TEMA_SERVICE = ROOT / "src/app/services/tema.service.ts"

HEX_PATTERN = re.compile(r"#[0-9a-fA-F]{3,8}\b")
TOKEN_LINE_PATTERN = re.compile(r"^\s*--md-sys-color-[a-z0-9-]+\s*:\s*#[0-9a-fA-F]{3,8};\s*$")

results: list[tuple[str, bool, str]] = []


def record(name: str, ok: bool, detail: str = "") -> None:
    results.append((name, ok, detail))
    status = "OK" if ok else "FALHOU"
    print(f"[{status}] {name}" + (f" — {detail}" if detail else ""))


def check_zero_hex_fora_dos_tokens() -> None:
    # Varre TODOS os .css de src/app (não só app.css) -- um componente novo
    # (painel-resumo/, resumo-impressao/, resumo-mes-categoria/ etc.) pode
    # introduzir hex solto fora dos tokens M3 sem que este eval percebesse,
    # se ficasse olhando só pro CSS do componente raiz.
    soltas = []
    for caminho in sorted((ROOT / "src/app").rglob("*.css")):
        linhas = caminho.read_text(encoding="utf-8").splitlines()
        for numero, linha in enumerate(linhas, start=1):
            if not HEX_PATTERN.search(linha):
                continue
            if TOKEN_LINE_PATTERN.match(linha):
                continue
            soltas.append(f"{caminho.relative_to(ROOT)}:{numero}: {linha.strip()}")
    record("zero hex solto fora dos blocos de tokens M3 (todo src/app, não só app.css)", len(soltas) == 0, "; ".join(soltas))


def extrair_bloco(texto: str, seletor: str) -> dict[str, str]:
    padrao = re.escape(seletor) + r"\s*\{(.*?)\n\}"
    bloco = re.search(padrao, texto, re.DOTALL)
    if not bloco:
        return {}
    return dict(re.findall(r"(--md-sys-color-[a-z0-9-]+)\s*:\s*(#[0-9a-fA-F]{3,8});", bloco.group(1)))


def check_dois_blocos_mesmo_conjunto() -> None:
    texto = APP_CSS.read_text(encoding="utf-8")
    claro = extrair_bloco(texto, ":host")
    escuro = extrair_bloco(texto, ":host(.tema-escuro)")
    mesmo_conjunto = bool(claro) and bool(escuro) and set(claro) == set(escuro)
    record(
        "tokens claro/escuro cobrem o mesmo conjunto de variáveis",
        mesmo_conjunto,
        f"claro={sorted(claro)} escuro={sorted(escuro)}",
    )
    valores_iguais = {k for k in claro if claro.get(k) == escuro.get(k)}
    record(
        "tema escuro redefine valores (não é cópia do claro)",
        bool(escuro) and len(valores_iguais) == 0,
        f"tokens iguais nos dois temas: {sorted(valores_iguais)}" if valores_iguais else "todos os valores diferem",
    )


def check_tema_service() -> None:
    if not TEMA_SERVICE.is_file():
        record("TemaService existe", False, str(TEMA_SERVICE))
        return
    codigo = TEMA_SERVICE.read_text(encoding="utf-8")
    record("TemaService existe", True)
    record(
        "sem preferência salva, segue prefers-color-scheme do sistema",
        "prefers-color-scheme" in codigo,
        "",
    )
    record(
        "tem método para alternar o tema",
        bool(re.search(r"\balternar\s*\(", codigo)),
        "",
    )
    record(
        "persiste a preferência explícita (localStorage)",
        "localStorage" in codigo,
        "",
    )


def check_ligacao_no_app() -> None:
    html = APP_HTML.read_text(encoding="utf-8")
    ts = APP_TS.read_text(encoding="utf-8")
    botao_ligado = 'data-testid="botao-tema"' in html and "alternarTema()" in html
    record("botão de alternância de tema no app.html, ligado a alternarTema()", botao_ligado, "")
    classe_no_host = "tema-escuro" in ts and ".tema-escuro" in APP_CSS.read_text(encoding="utf-8")
    record("app.ts aplica a classe .tema-escuro no host conforme TemaService", classe_no_host, "")


ANSI_PATTERN = re.compile(r"\x1b\[[0-9;]*m")


def check_ng_test() -> None:
    proc = subprocess.run(["npx", "ng", "test", "--watch=false"], cwd=ROOT, capture_output=True, text=True, timeout=180)
    saida = ANSI_PATTERN.sub("", proc.stdout + proc.stderr)
    m = re.search(r"Tests\s+(\d+) passed \((\d+)\)", saida)
    resumo = m.group(0) if m else saida[-400:]
    record("`ng test` passa (suíte inteira, incluindo tema.service.spec.ts)", proc.returncode == 0, resumo)


def main() -> int:
    check_zero_hex_fora_dos_tokens()
    check_dois_blocos_mesmo_conjunto()
    check_tema_service()
    check_ligacao_no_app()
    check_ng_test()

    total = len(results)
    ok = sum(1 for _, passou, _ in results if passou)
    print(f"\nScore: {ok}/{total}")
    return 0 if ok == total else 1


if __name__ == "__main__":
    sys.exit(main())
