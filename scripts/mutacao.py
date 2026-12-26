"""Prova que um teste pega um defeito: aplica o defeito numa CÓPIA do projeto
(pasta temporária, `node_modules` por atalho) e roda só aquele teste nela.

O código de verdade nunca é tocado, então isto roda junto com os outros evals
sem que o servidor deles recompile o app com defeito.

Só conta como "pegou" quando o teste rodou e reprovou ("Tests 1 failed"). Um
comando que nem chega a rodar o teste (erro de compilação, ambiente errado,
nome de teste que não existe) também sai com erro, e isso não prova nada.
"""
from __future__ import annotations

import re
import shutil
import subprocess
import tempfile
from pathlib import Path

COPIAR = ["src", "public", "package.json", "angular.json", "ngsw-config.json", "tsconfig.json", "tsconfig.app.json", "tsconfig.spec.json"]
ANSI = re.compile(r"\x1b\[[0-9;]*m")


def teste_pega_defeito(raiz: Path, arquivo: str, trecho: str, defeito: str, spec: str, nome_do_teste: str) -> tuple[bool, str]:
    original = (raiz / arquivo).read_text(encoding="utf-8")
    if original.count(trecho) != 1:
        return False, f"o trecho a estragar aparece {original.count(trecho)}x em {arquivo} -- o código mudou de forma?"
    with tempfile.TemporaryDirectory(prefix="eval-mutacao-") as tmp:
        copia = Path(tmp)
        for nome in COPIAR:
            origem = raiz / nome
            if origem.is_dir():
                shutil.copytree(origem, copia / nome)
            else:
                shutil.copy2(origem, copia / nome)
        (copia / "node_modules").symlink_to((raiz / "node_modules").resolve(), target_is_directory=True)
        (copia / arquivo).write_text(original.replace(trecho, defeito), encoding="utf-8")
        proc = subprocess.run(
            ["npx", "ng", "test", "--watch=false", f"--include={spec}", f"--filter={nome_do_teste}"],
            cwd=copia, capture_output=True, text=True, timeout=180,
        )
    saida = ANSI.sub("", proc.stdout + proc.stderr)
    reprovados = re.search(r"Tests\s+(\d+) failed", saida)
    if proc.returncode != 0 and reprovados:
        return True, f"o teste reprovou, como esperado ({reprovados.group(1)} reprovado)"
    return False, f"exit={proc.returncode}, nenhum teste reprovado: {saida[-800:]}"
