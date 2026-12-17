"""Equivalente Python de scripts/ng-m3-root.mjs -- UMA regra para achar o
checkout do ng-m3 (de onde os e2e emprestam o Playwright), nunca um caminho
absoluto fixo desta ou de outra máquina.

Ordem: NG_M3_ROOT (env; se definida tem de existir) > padrão relativo
<raiz do projeto>/../repo/ng-m3 > FALHA. Só com EVALS_PERMITIR_PULO=1 a
ausência vira pulo, e o pulo é sempre impresso como "PULADO" (o placar de
scripts/run-evals.mjs conta) -- nunca um verde silencioso.
"""
from __future__ import annotations

import os
import sys
from pathlib import Path


def resolver_ng_m3_root(root: Path) -> Path | None:
    """Caminho do ng-m3; None = ausente mas pulo permitido; RuntimeError =
    ausente (o chamador deve reprovar)."""
    via_env = os.environ.get("NG_M3_ROOT")
    if via_env:
        caminho = Path(via_env)
        if not caminho.is_dir():
            raise RuntimeError(f'NG_M3_ROOT="{via_env}" não existe')
        return caminho

    padrao = (root / ".." / "repo" / "ng-m3").resolve()
    if padrao.is_dir():
        return padrao

    if os.environ.get("EVALS_PERMITIR_PULO") == "1":
        return None

    raise RuntimeError(
        f'ng-m3 não encontrado em "{padrao}" nem via NG_M3_ROOT -- defina '
        "NG_M3_ROOT=<caminho do checkout do ng-m3> ou rode com "
        "EVALS_PERMITIR_PULO=1 para pular (clone sem o ng-m3 ao lado)."
    )


def exigir_playwright_ou_pular(root: Path, eval_file: str) -> None:
    """Chamado no topo de todo eval que depende de navegador real. Sem
    Playwright: encerra com exit 1 e mensagem clara; com
    EVALS_PERMITIR_PULO=1, encerra com exit 0 imprimindo PULADO (o eval
    inteiro é pulado, inclusive os critérios estáticos dele). PW_PLAYWRIGHT
    (caminho direto do módulo) dispensa o ng-m3, como no .mjs."""
    if os.environ.get("PW_PLAYWRIGHT"):
        return
    nome = Path(eval_file).name
    try:
        ng_m3 = resolver_ng_m3_root(root)
    except RuntimeError as exc:
        print(f"[FALHOU] {nome}: {exc}")
        sys.exit(1)
    if ng_m3 is None:
        print(
            f"PULADO: {nome} depende de navegador real (Playwright do ng-m3), "
            "ng-m3 não encontrado e EVALS_PERMITIR_PULO=1 -- nada foi verificado."
        )
        sys.exit(0)
