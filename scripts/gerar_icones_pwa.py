#!/usr/bin/env python3
"""Gera os ícones do manifesto PWA a partir do ícone já existente do
projeto (`public/favicon.ico`) -- sem baixar nem usar imagem de terceiros.

Produz em `public/icons/`:
  - icon-192.png / icon-512.png: ícone normal (fundo transparente), pros
    tamanhos exigidos pelo manifesto.
  - icon-maskable-192.png / icon-maskable-512.png: versão "maskable"
    (Android recorta o ícone numa forma variável -- círculo, squircle etc.
    -- então o conteúdo precisa caber na "safe zone" central; aqui o
    ícone ocupa só 60% do canvas, centralizado, sobre fundo sólido na cor
    de superfície do tema claro).
  - apple-touch-icon.png: 180x180 com fundo sólido (iOS não aplica
    máscara nem preenche transparência de forma previsível).

Uso: python3 scripts/gerar_icones_pwa.py
"""
from __future__ import annotations

from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
FAVICON = ROOT / "public" / "favicon.ico"
ICONS_DIR = ROOT / "public" / "icons"
COR_SUPERFICIE_CLARA = (253, 248, 255, 255)  # --md-sys-color-surface do tema claro (src/app/app.css)

TAMANHOS_NORMAIS = (192, 512)
TAMANHOS_MASKABLE = (192, 512)
FRACAO_SAFE_ZONE = 0.6  # ícone ocupa 60% do canvas maskable, centralizado


def carregar_icone_fonte() -> Image.Image:
    im = Image.open(FAVICON)
    im.seek(0)  # maior frame do .ico (48x48, ver scripts/gerar_icones_pwa.py)
    return im.convert("RGBA")


def gerar_normal(fonte: Image.Image, tamanho: int) -> Image.Image:
    return fonte.resize((tamanho, tamanho), Image.LANCZOS)


def gerar_maskable(fonte: Image.Image, tamanho: int) -> Image.Image:
    canvas = Image.new("RGBA", (tamanho, tamanho), COR_SUPERFICIE_CLARA)
    lado_icone = round(tamanho * FRACAO_SAFE_ZONE)
    icone = fonte.resize((lado_icone, lado_icone), Image.LANCZOS)
    offset = (tamanho - lado_icone) // 2
    canvas.paste(icone, (offset, offset), icone)
    return canvas


def gerar_apple_touch_icon(fonte: Image.Image, tamanho: int = 180) -> Image.Image:
    canvas = Image.new("RGBA", (tamanho, tamanho), COR_SUPERFICIE_CLARA)
    icone = fonte.resize((tamanho, tamanho), Image.LANCZOS)
    canvas.paste(icone, (0, 0), icone)
    return canvas.convert("RGB")


def main() -> None:
    ICONS_DIR.mkdir(parents=True, exist_ok=True)
    fonte = carregar_icone_fonte()

    for tamanho in TAMANHOS_NORMAIS:
        destino = ICONS_DIR / f"icon-{tamanho}.png"
        gerar_normal(fonte, tamanho).save(destino)
        print(f"gerado {destino.relative_to(ROOT)}")

    for tamanho in TAMANHOS_MASKABLE:
        destino = ICONS_DIR / f"icon-maskable-{tamanho}.png"
        gerar_maskable(fonte, tamanho).save(destino)
        print(f"gerado {destino.relative_to(ROOT)}")

    destino_apple = ROOT / "public" / "apple-touch-icon.png"
    gerar_apple_touch_icon(fonte).save(destino_apple)
    print(f"gerado {destino_apple.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
