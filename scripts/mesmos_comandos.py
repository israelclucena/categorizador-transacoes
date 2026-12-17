#!/usr/bin/env python3
"""Confere que README.md e README.en.md citam o MESMO conjunto de comandos
`npm ...` -- parte da conferência final
(conferência final antes de exportar o Micro-SaaS). Um README que ganha um
comando novo (ex.: ao documentar uma feature) e o outro não acompanha vira
instrução que funciona só na metade dos leitores.

Uso: python3 scripts/mesmos_comandos.py <readme_pt> <readme_en>
Saída: [OK]/[FALHOU] + diff dos comandos que só aparecem de um lado.
Exit 0 se os conjuntos forem iguais, 1 caso contrário.
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

PADRAO = re.compile(r"npm\s+(?:run\s+)?([a-zA-Z][a-zA-Z0-9:_-]*)")
# "run" sozinho nunca é um comando real (nenhum script se chama "run") --
# aparece quando o markdown quebra a linha entre "npm run" e o nome do
# script, ou em frases tipo "qualquer `npm run <script>`" (placeholder).
RUIDO = {"run"}


def comandos(caminho: Path) -> set[str]:
    texto = caminho.read_text(encoding="utf-8")
    # colapsa quebras de linha -- markdown quebra `npm run\nevals` em duas
    # linhas e um grep por linha perderia o comando.
    texto_sem_quebras = re.sub(r"\s+", " ", texto)
    return {m for m in PADRAO.findall(texto_sem_quebras) if m not in RUIDO}


def main() -> int:
    if len(sys.argv) != 3:
        print("uso: mesmos_comandos.py <readme_pt> <readme_en>", file=sys.stderr)
        return 2

    pt, en = Path(sys.argv[1]), Path(sys.argv[2])
    cmds_pt, cmds_en = comandos(pt), comandos(en)

    so_pt = sorted(cmds_pt - cmds_en)
    so_en = sorted(cmds_en - cmds_pt)

    if not so_pt and not so_en:
        print(f"[OK] {pt.name} e {en.name} citam o mesmo conjunto de comandos ({len(cmds_pt)})")
        return 0

    print(f"[FALHOU] {pt.name} e {en.name} citam conjuntos de comandos diferentes")
    if so_pt:
        print(f"  só em {pt.name}: {', '.join(so_pt)}")
    if so_en:
        print(f"  só em {en.name}: {', '.join(so_en)}")
    return 1


if __name__ == "__main__":
    sys.exit(main())
