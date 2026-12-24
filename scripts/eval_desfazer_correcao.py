#!/usr/bin/env python3
"""Eval: desfazer correção de categoria e edição de regra.

Critérios (definidos antes de avaliar, Protocolo Gerador-Avaliador):
1. UndoService existe: pilha em memória (signal), com limite de ações
   (LIMITE_PILHA_DESFAZER) e sem qualquer persistência (localStorage/etc).
2. corrigirCategoria e as edições de regra (padrão/categoria) empilham um
   snapshot restaurável ANTES de mutar, via UndoService.empilhar.
3. Existe atalho de teclado Ctrl/Cmd+Z e botão "Desfazer" na UI, e o atalho
   é ignorado quando o foco está num campo editável (input/textarea/select).
4. Ao desfazer, a UI anuncia "desfeito" na região aria-live lida pelo leitor
   de tela.
5. specs cobrem: desfazer correção (incluindo a regra aprendida por ela),
   desfazer edição de regra e o limite da pilha.
6. `ng test` roda e passa 100% (suite inteira).
7. Mutação: remover a chamada a reverterRegras dentro do
   restaurar() da correção faz o spec de mutação (linha com "mutação" no
   nome) falhar — provado ao vivo, não só assumido.

Uso: python3 scripts/eval_desfazer_correcao.py
"""
from __future__ import annotations

import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ANSI_PATTERN = re.compile(r"\x1b\[[0-9;]*m")

results: list[tuple[str, bool, str]] = []


def sem_ansi(texto: str) -> str:
    return ANSI_PATTERN.sub("", texto)


def record(name: str, ok: bool, detail: str = "") -> None:
    results.append((name, ok, detail))
    status = "OK" if ok else "FALHOU"
    print(f"[{status}] {name}" + (f" — {detail}" if detail else ""))


def check_undo_service() -> None:
    path = ROOT / "src/app/services/undo.service.ts"
    if not path.exists():
        record("UndoService: pilha em memória com limite, sem persistência", False, "arquivo ausente")
        return
    texto = path.read_text(encoding="utf-8")
    checks = {
        "pilha é signal (em memória)": "signal<AcaoDesfazer[]>" in texto,
        "exporta limite da pilha": "LIMITE_PILHA_DESFAZER" in texto,
        "empilhar descarta acima do limite": "slice(nova.length - LIMITE_PILHA_DESFAZER)" in texto,
        "desfazer() executa restaurar()": "ultima.restaurar()" in texto,
        "sem persistência (localStorage/sessionStorage)": "localStorage" not in texto and "sessionStorage" not in texto,
    }
    record("UndoService: pilha em memória com limite, sem persistência", all(checks.values()), str(checks))


def check_empilhamento_antes_de_mutar() -> None:
    path = ROOT / "src/app/app.ts"
    if not path.exists():
        record("corrigirCategoria e edição de regra empilham snapshot restaurável", False, "arquivo ausente")
        return
    texto = path.read_text(encoding="utf-8")
    checks = {
        "corrigirCategoria empilha via undoService": bool(
            re.search(r"corrigirCategoria[\s\S]{0,900}this\.undoService\.empilhar", texto)
        ),
        "restaurar da correção reverte categoria E regra": bool(
            re.search(r"restaurar:\s*\(\)\s*=>\s*\{\s*this\.reverterTransacoes\(reverter\);\s*reverterRegras\(\);", texto)
        ),
        "edição de regra empilha via empilharEdicaoDeRegra": "empilharEdicaoDeRegra" in texto
        and "this.undoService.empilhar" in texto,
        "edição inválida (sem mudança) não empilha": "regras() === regrasAntes" in texto,
    }
    record(
        "corrigirCategoria e edição de regra empilham snapshot restaurável antes de mutar",
        all(checks.values()),
        str(checks),
    )


def check_ui_desfazer() -> None:
    html = ROOT / "src/app/app.html"
    ts = ROOT / "src/app/app.ts"
    if not html.exists() or not ts.exists():
        record("botão Desfazer + atalho Ctrl/Cmd+Z + anúncio 'desfeito'", False, "arquivo ausente")
        return
    texto_html = html.read_text(encoding="utf-8")
    texto_ts = ts.read_text(encoding="utf-8")
    checks = {
        "botao-desfazer no template, ligado a desfazerUltimaAcao": 'data-testid="botao-desfazer"' in texto_html
        and "desfazerUltimaAcao()" in texto_html,
        "botão desabilitado sem ações (podeDesfazer)": "!podeDesfazer()" in texto_html,
        "atalho via HostListener de teclado": "@HostListener('document:keydown'" in texto_ts,
        "atalho reconhece Ctrl ou Cmd + z": "ctrlKey || event.metaKey" in texto_ts and "'z'" in texto_ts,
        "atalho ignorado em campo editável": "INPUT" in texto_ts and "TEXTAREA" in texto_ts and "SELECT" in texto_ts,
        "anuncia '<descrição> desfeito' na região aria-live": (
            "t().desfazer.feito(acao.descricao)" in texto_ts
            and "`${acao} desfeito.`" in (ROOT / "src/app/idioma/textos.pt.ts").read_text(encoding="utf-8")
        )
        and 'aria-live="polite"' in texto_html,
    }
    record(
        "botão Desfazer + atalho Ctrl/Cmd+Z (ignorado em campo editável) + anúncio 'desfeito'",
        all(checks.values()),
        str(checks),
    )


def check_specs_cobertura() -> None:
    path = ROOT / "src/app/app.spec.ts"
    if not path.exists():
        record("specs cobrem desfazer correção, desfazer regra e limite da pilha", False, "arquivo ausente")
        return
    texto = path.read_text(encoding="utf-8")
    checks = {
        "spec de desfazer correção (restaura categoria)": "restaura a categoria anterior" in texto,
        "spec de desfazer correção também desfaz a regra (mutação)": "mutação" in texto.lower()
        and "regra aprendida por ela" in texto,
        "spec de desfazer edição de regra (padrão e categoria)": "restaura o texto anterior" in texto
        and "restaura a categoria anterior da regra" in texto,
        "spec do limite da pilha": "limite da pilha de desfazer" in texto,
        "spec do atalho de teclado (Ctrl/Cmd+Z + campo editável)": "atalho Ctrl+Z" in texto
        and "não interfere" in texto,
    }
    record(
        "specs cobrem desfazer correção, desfazer regra e limite da pilha",
        all(checks.values()),
        str(checks),
    )


def run_ng_test() -> None:
    try:
        proc = subprocess.run(
            ["npx", "ng", "test", "--watch=false"], cwd=ROOT, capture_output=True, text=True, timeout=180
        )
        saida = sem_ansi(proc.stdout + proc.stderr)
        print("\n--- saída de `ng test` ---")
        print(saida[-3000:])
        m = re.search(r"Tests\s+(\d+) passed \((\d+)\)", saida)
        if m:
            passados, total = int(m.group(1)), int(m.group(2))
            ok = proc.returncode == 0 and passados == total and total > 0
            record("ng test passa 100%", ok, f"{passados}/{total} testes")
        else:
            record("ng test passa 100%", False, saida[-500:])
    except subprocess.TimeoutExpired:
        record("ng test passa 100%", False, "timeout")


def check_mutacao_restaurar_regras() -> None:
    """Remove ao vivo a chamada a reverterRegras() do restaurar() da correção,
    roda só o spec de mutação, confirma que fica vermelho, e devolve o arquivo
    ao estado original (sucesso ou falha)."""
    path = ROOT / "src/app/app.ts"
    original = path.read_text(encoding="utf-8")
    alvo = "        this.reverterTransacoes(reverter);\n        reverterRegras();\n      },"
    if alvo not in original:
        record("mutação (remover reverterRegras) deixa o spec vermelho", False, "trecho alvo não encontrado — código mudou de forma?")
        return
    mutado = original.replace(
        alvo,
        "        this.reverterTransacoes(reverter);\n        // MUTATION-EVAL\n      },",
        1,
    )
    try:
        path.write_text(mutado, encoding="utf-8")
        proc = subprocess.run(
            ["npx", "vitest", "run", "-t", "mutação", "src/app/app.spec.ts"],
            cwd=ROOT,
            capture_output=True,
            text=True,
            timeout=120,
        )
        saida = sem_ansi(proc.stdout + proc.stderr)
        ok = proc.returncode != 0 and ("1 failed" in saida or "FAIL" in saida)
        record("mutação (remover reverterRegras) deixa o spec de mutação vermelho", ok, saida[-800:] if not ok else "confirmado: falhou como esperado")
    finally:
        path.write_text(original, encoding="utf-8")


def main() -> int:
    check_undo_service()
    check_empilhamento_antes_de_mutar()
    check_ui_desfazer()
    check_specs_cobertura()
    run_ng_test()
    check_mutacao_restaurar_regras()

    total = len(results)
    ok_count = sum(1 for _, ok, _ in results if ok)
    print(f"\nScore: {ok_count}/{total}")
    return 0 if ok_count == total else 1


if __name__ == "__main__":
    sys.exit(main())
