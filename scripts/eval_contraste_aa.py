#!/usr/bin/env python3
"""Eval: contraste WCAG AA dos tokens de cor reais usados em src/app/app.css,
calculado (não "achismo visual") a partir da luminância relativa dos hex
efetivamente declarados em `:host{...}` (tema claro) e
`:host(.tema-escuro){...}` (tema escuro).

Critérios (Protocolo Gerador-Avaliador, definidos antes de medir):
1. Extrair os valores hex reais das custom properties M3 em app.css
   (não hardcodar hex fora do que o arquivo realmente declara), para
   OS DOIS temas.
2. Para cada par texto/fundo realmente usado na UI (ver PARES abaixo,
   cada um aponta pro seletor CSS onde a combinação ocorre), calcular o
   contraste WCAG 2.1 (relative luminance) e exigir >=4.5:1 (texto normal)
   ou >=3:1 (texto grande, >=24px/>=18.66px bold -- nenhum par aqui se
   qualifica como grande, todos exigem 4.5:1). Checado nos DOIS temas.
3. Reprovar com o valor medido se algum par ficar abaixo do mínimo.

Uso: python3 scripts/eval_contraste_aa.py
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
APP_CSS = ROOT / "src/app/app.css"

MIN_AA_NORMAL = 4.5

# (nome do par, seletor/uso real em app.css, var do texto, var do fundo)
PARES = [
    ("subtitulo / surface", ".subtitulo", "--md-sys-color-on-surface-variant", "--md-sys-color-surface"),
    ("link-exemplo / surface", ".link-exemplo", "--md-sys-color-primary", "--md-sys-color-surface"),
    ("botao-apagar-tudo texto / surface", ".botao-apagar-tudo", "--md-sys-color-error", "--md-sys-color-surface"),
    ("botao-arquivo texto / primary", ".botao-arquivo", "--md-sys-color-on-primary", "--md-sys-color-primary"),
    ("confirmar-apagar-tudo texto / error", ".confirmacao-apagar-tudo button", "--md-sys-color-on-error", "--md-sys-color-error"),
    ("barra-rotulo / surface-container", ".barra-rotulo dentro de .barra-trilha", "--md-sys-color-on-surface-variant", "--md-sys-color-surface-container"),
    ("texto principal / surface", "corpo da página (:host)", "--md-sys-color-on-surface", "--md-sys-color-surface"),
    ("th tabela / surface-container", "th", "--md-sys-color-on-surface", "--md-sys-color-surface-container"),
    ("meta-estado perto / surface", ".meta-estado.perto (metas por categoria)", "--md-sys-color-tertiary", "--md-sys-color-surface"),
    ("comparativo 'subiu' / surface", ".comparativo-subiu (comparativo do resumo mensal com o mês anterior)", "--md-sys-color-sucesso", "--md-sys-color-surface"),
    ("comparativo 'caiu' / surface", ".comparativo-caiu (comparativo do resumo mensal com o mês anterior)", "--md-sys-color-error", "--md-sys-color-surface"),
    ("recorrentes-aviso / surface-container", ".recorrentes-aviso dentro de .recorrentes-item (bloco \"Todo mês\")", "--md-sys-color-error", "--md-sys-color-surface-container"),
    ("texto secundário / cartão", ".legenda-cartao, .resumo-frase", "--md-sys-color-on-surface-variant", "--md-sys-color-surface-container-lowest"),
    ("link e botão contornado / cartão", ".link-exemplo, .botao-arquivo.contornado", "--md-sys-color-primary", "--md-sys-color-surface-container-lowest"),
    ("entrada / cartão", "td.numero.entrada", "--md-sys-color-sucesso", "--md-sys-color-surface-container-lowest"),
    ("orçamento apertado / cartão", ".orcamento-estado.apertado", "--md-sys-color-tertiary", "--md-sys-color-surface-container-lowest"),
    ("erro / cartão", ".faixa-aviso, .meta-estado.acima", "--md-sys-color-error", "--md-sys-color-surface-container-lowest"),
    ("erro do lote / fundo do item", ".item-fila-status-erro", "--md-sys-color-error", "--md-sys-color-surface-container-high"),
]

resultados: list[tuple[str, bool, str]] = []


def record(nome: str, ok: bool, detalhe: str = "") -> None:
    resultados.append((nome, ok, detalhe))
    status = "OK" if ok else "FALHOU"
    print(f"[{status}] {nome}" + (f" — {detalhe}" if detalhe else ""))


def extrair_tokens(texto: str, seletor: str = ":host") -> dict[str, str]:
    bloco = re.search(re.escape(seletor) + r"\s*\{(.*?)\n\}", texto, re.DOTALL)
    if not bloco:
        raise RuntimeError(f"bloco {seletor}{{...}} não encontrado em app.css")
    tokens = {}
    for nome, valor in re.findall(r"(--md-sys-color-[a-z0-9-]+)\s*:\s*(#[0-9a-fA-F]{6})", bloco.group(1)):
        tokens[nome] = valor
    return tokens


def luminancia_relativa(hex_cor: str) -> float:
    hex_cor = hex_cor.lstrip("#")
    r, g, b = (int(hex_cor[i : i + 2], 16) / 255 for i in (0, 2, 4))

    def canal(c: float) -> float:
        return c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4

    r, g, b = canal(r), canal(g), canal(b)
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def contraste(hex_a: str, hex_b: str) -> float:
    la, lb = luminancia_relativa(hex_a), luminancia_relativa(hex_b)
    maior, menor = max(la, lb), min(la, lb)
    return (maior + 0.05) / (menor + 0.05)


TEMAS = [
    ("claro", ":host"),
    ("escuro", ":host(.tema-escuro)"),
]


def main() -> int:
    if not APP_CSS.is_file():
        record("app.css existe", False, str(APP_CSS))
        print("\nScore: 0/1")
        return 1

    texto = APP_CSS.read_text(encoding="utf-8")

    for tema, seletor in TEMAS:
        tokens = extrair_tokens(texto, seletor)
        record(
            f"[{tema}] tokens de cor M3 extraídos de {seletor}{{...}}",
            len(tokens) >= 6,
            f"{len(tokens)} tokens: {sorted(tokens)}",
        )

        for nome, uso, var_texto, var_fundo in PARES:
            if var_texto not in tokens or var_fundo not in tokens:
                record(f"[{tema}] contraste AA — {nome}", False, f"token ausente ({var_texto} ou {var_fundo}) em {uso}")
                continue
            hex_texto, hex_fundo = tokens[var_texto], tokens[var_fundo]
            razao = contraste(hex_texto, hex_fundo)
            ok = razao >= MIN_AA_NORMAL
            record(
                f"[{tema}] contraste AA — {nome}",
                ok,
                f"{uso}: {var_texto}({hex_texto}) sobre {var_fundo}({hex_fundo}) = {razao:.2f}:1 (mínimo {MIN_AA_NORMAL}:1)",
            )

    total = len(resultados)
    ok_count = sum(1 for _, ok, _ in resultados if ok)
    print(f"\nScore: {ok_count}/{total}")
    return 0 if ok_count == total else 1


if __name__ == "__main__":
    sys.exit(main())
