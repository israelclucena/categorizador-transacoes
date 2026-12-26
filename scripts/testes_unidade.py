"""Roda os testes de unidade de alguns arquivos e diz se passaram.

Sozinho, um eval roda só os arquivos que lhe interessam. Dentro da bateria
(run-evals.mjs) a suíte inteira já roda uma vez sobre o mesmo código, então o
eval pede ela -- que volta na hora -- e confere que os arquivos dele existem,
têm testes e estavam entre os que rodaram.
"""
from __future__ import annotations

import os
import re
import subprocess
from pathlib import Path

ANSI = re.compile(r"\x1b\[[0-9;]*m")


def testes_passam(raiz: Path, *padroes: str) -> tuple[bool, str]:
    """`padroes` são caminhos de *.spec.ts a partir da raiz (aceitam `*`)."""
    casos = 0
    for padrao in padroes:
        achados = sum(len(re.findall(r"\bit(?:\.each)?\(", p.read_text(encoding="utf-8"))) for p in raiz.glob(padrao))
        if not achados:
            return False, f"nenhum teste em {padrao}"
        casos += achados

    na_bateria = os.environ.get("EVALS_RUNNING_GUARD") == "1"
    filtro = [] if na_bateria else [f"--include={p}" for p in padroes]
    try:
        proc = subprocess.run(
            ["npx", "ng", "test", *filtro, "--watch=false"], cwd=raiz, capture_output=True, text=True, timeout=400
        )
    except subprocess.TimeoutExpired:
        return False, "os testes não terminaram a tempo"
    saida = ANSI.sub("", proc.stdout + proc.stderr)
    # Teste pulado muda o texto para "N passed | M skipped (T)" e não casa: conta como reprovação.
    testes = re.search(r"Tests\s+(\d+) passed \((\d+)\)", saida)
    arquivos = re.search(r"Test Files\s+(\d+) passed \((\d+)\)", saida)
    if proc.returncode != 0 or not testes or not arquivos:
        return False, saida[-1500:]
    esperados = sum(1 for _ in (raiz / "src").rglob("*.spec.ts")) if na_bateria else len({p for x in padroes for p in raiz.glob(x)})
    if int(arquivos.group(1)) != esperados:
        return False, f"rodaram {arquivos.group(1)} arquivos de teste, eram para ser {esperados}"
    return True, f"{testes.group(1)} testes em {arquivos.group(1)} arquivos"
