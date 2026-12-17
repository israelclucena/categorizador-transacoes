#!/usr/bin/env python3
"""Confere que não sobrou menção a card/nome interno (`card saas-...` ou
`saas-<slug>`, o id do backlog do motor Ralph) em arquivo nenhum do
projeto -- jargão que só faz sentido pra quem roda o motor, não pra quem
clona o repo do GitHub. Parte do card
saas-readme-limpo-para-publico-conferencia-final.

Padrão: `\bsaas-[a-z0-9]+(?:-[a-z0-9]+)*\b` (case-insensitive) -- pega
"card saas-1u", "saas-pronto-para-repo-sem-caminho-interno" etc. Não pega
"Micro-SaaS"/"micro-saas" (não começam com "saas-").

Uso: python3 scripts/sem_cards_internos.py [raiz]
Varre README*, scripts/ e src/ sob [raiz] (default: raiz do projeto).
Exceções: este próprio arquivo (descreve o padrão), arquivos binários e
__pycache__/ (bytecode gerado, não é fonte e não é commitado).
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

PADRAO = re.compile(r"\bsaas-[a-z0-9]+(?:-[a-z0-9]+)*\b", re.IGNORECASE)


def alvos(raiz: Path) -> list[Path]:
    arquivos = []
    for nome in ("README.md", "README.en.md"):
        p = raiz / nome
        if p.is_file():
            arquivos.append(p)
    for base in ("scripts", "src"):
        d = raiz / base
        if d.is_dir():
            arquivos += [
                p
                for p in sorted(d.rglob("*"))
                if p.is_file() and "__pycache__" not in p.parts
            ]
    return arquivos


def main() -> int:
    raiz = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).resolve().parent.parent
    self_path = Path(__file__).resolve()

    achados: list[str] = []
    for p in alvos(raiz):
        if p.resolve() == self_path:
            continue
        try:
            texto = p.read_text(encoding="utf-8", errors="ignore")
        except Exception:
            continue
        for i, linha in enumerate(texto.splitlines(), 1):
            m = PADRAO.search(linha)
            if m:
                achados.append(f"{p.relative_to(raiz)}:{i}: {m.group(0)}")

    if not achados:
        print("[OK] nenhuma menção a card/nome interno (saas-<slug>) em README*/scripts/src")
        return 0

    print(f"[FALHOU] {len(achados)} menção(ões) a card/nome interno encontrada(s)")
    for a in achados[:20]:
        print(f"  {a}")
    if len(achados) > 20:
        print(f"  ... e mais {len(achados) - 20}")
    return 1


if __name__ == "__main__":
    sys.exit(main())
