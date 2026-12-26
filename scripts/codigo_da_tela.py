"""O código da tela principal: app.ts e os serviços que nascem e somem com ela (`providers` do App)."""
from __future__ import annotations

import re
from pathlib import Path


def codigo_da_tela(raiz: Path) -> str:
    app = (raiz / "src/app/app.ts").read_text(encoding="utf-8")
    provedores = re.search(r"\n  providers: \[(.*?)\]", app, re.S)
    nomes = re.findall(r"\w+Service", provedores.group(1)) if provedores else []
    partes = [app]
    for nome in nomes:
        origem = re.search(rf"import \{{[^}}]*\b{nome}\b[^}}]*\}} from '\./(services/[\w.-]+)'", app)
        if origem:
            partes.append((raiz / "src/app" / f"{origem.group(1)}.ts").read_text(encoding="utf-8"))
    return "\n".join(partes)
