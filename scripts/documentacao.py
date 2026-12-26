"""O que está escrito para quem chega: o README de uma tela e os documentos de docs/ que ele aponta, num texto só
por idioma. As imagens saem com o caminho a partir da raiz, seja qual for o arquivo que as cita."""
from __future__ import annotations

from pathlib import Path

ARQUIVOS = {
    "pt": ("README.md", "docs/funcionalidades.md", "docs/desenvolvimento.md"),
    "en": ("README.en.md", "docs/features.en.md", "docs/development.en.md"),
}


def documentacao(raiz: Path, idioma: str) -> str:
    textos = [(raiz / arquivo).read_text(encoding="utf-8") for arquivo in ARQUIVOS[idioma]]
    return "\n".join(texto.replace("](screenshots/", "](docs/screenshots/") for texto in textos)
