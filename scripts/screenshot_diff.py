#!/usr/bin/env python3
"""Compara dois PNGs POR CONTEÚDO (pixels decodificados), não por data de
commit nem por bytes crus do arquivo.

Por quê: o critério antigo de "screenshot atual" olhava só se git log de
src/ é mais recente que git log de docs/screenshots/ -- um commit que só
muda um comentário (sem efeito visual nenhum) já marcava todo screenshot
como desatualizado (falso vermelho). Regenerar o PNG também não dá bytes
idênticos entre duas rodadas (anti-aliasing/rasterização de fonte varia
alguns pixels na borda do texto mesmo sem nenhuma mudança real), então
comparar os BYTES do arquivo também dá falso vermelho. Este script decodifica
os pixels (zlib + defiltro de PNG puro stdlib, sem Pillow) e tolera essa
variação de rasterização: só acusa "diferente" quando uma fração real da
imagem mudou.

Uso:
  python3 scripts/screenshot_diff.py antes.png depois.png
  -> exit 0 e "EQUIVALENTE" se o conteúdo é o mesmo (dentro da tolerância)
  -> exit 1 e "DIFERENTE" se há mudança real de conteúdo

Variáveis de ambiente (só pra eval isolar/testar sabotagem):
  SCREENSHOT_DIFF_PIXEL_THRESHOLD  diferença mínima por canal (0-255) pra
                                    contar um pixel como "mudou" (default 24)
  SCREENSHOT_DIFF_FRACTION_LIMIT   fração de pixels "mudados" tolerada antes
                                    de virar DIFERENTE (default 0.02 = 2%)
"""
from __future__ import annotations

import os
import struct
import sys
import zlib
from pathlib import Path

PNG_SIG = b"\x89PNG\r\n\x1a\n"

CHANNELS_POR_TIPO_COR = {0: 1, 2: 3, 3: 1, 4: 2, 6: 4}


class PngInvalido(Exception):
    pass


def _ler_chunks(dados: bytes):
    if dados[:8] != PNG_SIG:
        raise PngInvalido("assinatura PNG ausente")
    pos = 8
    chunks = []
    while pos < len(dados):
        (tam,) = struct.unpack(">I", dados[pos : pos + 4])
        tipo = dados[pos + 4 : pos + 8].decode("ascii", errors="replace")
        corpo = dados[pos + 8 : pos + 8 + tam]
        chunks.append((tipo, corpo))
        pos += 8 + tam + 4  # pula CRC
    return chunks


def _paeth(a: int, b: int, c: int) -> int:
    p = a + b - c
    pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
    if pa <= pb and pa <= pc:
        return a
    if pb <= pc:
        return b
    return c


def ler_cabecalho(caminho: Path, chunks) -> tuple[int, int, int]:
    """Retorna (largura, altura, canais), ou acusa um PNG que este script não sabe ler."""
    ihdr = next((c for t, c in chunks if t == "IHDR"), None)
    if ihdr is None:
        raise PngInvalido(f"{caminho}: sem IHDR")
    largura, altura, bit_depth, tipo_cor, metodo_filtro, entrelacado = struct.unpack(
        ">IIBBBBB", ihdr[:13]
    )[0:6]
    if bit_depth != 8:
        raise PngInvalido(f"{caminho}: bit depth {bit_depth} não suportado (só 8)")
    if entrelacado != 0:
        raise PngInvalido(f"{caminho}: PNG entrelaçado não suportado")
    if tipo_cor not in CHANNELS_POR_TIPO_COR or tipo_cor == 3:
        raise PngInvalido(f"{caminho}: tipo de cor {tipo_cor} não suportado (sem paleta)")

    canais = CHANNELS_POR_TIPO_COR[tipo_cor]
    return largura, altura, canais


def decodificar_png(caminho: Path):
    """Retorna (largura, altura, canais, bytes_rgba_por_linha)."""
    dados = caminho.read_bytes()
    chunks = _ler_chunks(dados)

    largura, altura, canais = ler_cabecalho(caminho, chunks)

    idat = b"".join(corpo for tipo, corpo in chunks if tipo == "IDAT")
    bruto = zlib.decompress(idat)

    bpp = canais  # bytes por pixel (8 bits/canal)
    stride = largura * canais
    linhas: list[bytes] = []
    anterior = bytes(stride)
    pos = 0
    for _ in range(altura):
        filtro = bruto[pos]
        pos += 1
        linha = bytearray(bruto[pos : pos + stride])
        pos += stride
        if filtro == 0:
            pass
        elif filtro == 1:  # Sub
            for i in range(stride):
                esquerda = linha[i - bpp] if i >= bpp else 0
                linha[i] = (linha[i] + esquerda) & 0xFF
        elif filtro == 2:  # Up
            for i in range(stride):
                linha[i] = (linha[i] + anterior[i]) & 0xFF
        elif filtro == 3:  # Average
            for i in range(stride):
                esquerda = linha[i - bpp] if i >= bpp else 0
                linha[i] = (linha[i] + (esquerda + anterior[i]) // 2) & 0xFF
        elif filtro == 4:  # Paeth
            for i in range(stride):
                esquerda = linha[i - bpp] if i >= bpp else 0
                cima_esquerda = anterior[i - bpp] if i >= bpp else 0
                linha[i] = (linha[i] + _paeth(esquerda, anterior[i], cima_esquerda)) & 0xFF
        else:
            raise PngInvalido(f"{caminho}: filtro de linha {filtro} desconhecido")
        linhas.append(bytes(linha))
        anterior = linha

    return largura, altura, canais, linhas


def comparar(caminho_a: Path, caminho_b: Path, limiar_pixel: int, limite_fracao: float):
    # Tamanho e arquivo idêntico se resolvem sem decodificar os pixels, que é a parte lenta.
    dados_a, dados_b = caminho_a.read_bytes(), caminho_b.read_bytes()
    la, ha, _ = ler_cabecalho(caminho_a, _ler_chunks(dados_a))
    lb, hb, _ = ler_cabecalho(caminho_b, _ler_chunks(dados_b))
    if (la, ha) != (lb, hb):
        return False, f"dimensões diferentes: {la}x{ha} vs {lb}x{hb}"
    if dados_a == dados_b:
        return True, "arquivos idênticos"

    la, ha, ca, linhas_a = decodificar_png(caminho_a)
    lb, hb, cb, linhas_b = decodificar_png(caminho_b)

    canais = min(ca, cb)
    total_pixels = la * ha
    mudados = 0
    for linha_a, linha_b in zip(linhas_a, linhas_b):
        if ca == cb and linha_a == linha_b:
            continue
        for x in range(la):
            base = x * ca
            baseb = x * cb
            maior_delta = 0
            for c in range(canais):
                delta = abs(linha_a[base + c] - linha_b[baseb + c])
                if delta > maior_delta:
                    maior_delta = delta
            if maior_delta > limiar_pixel:
                mudados += 1

    fracao = mudados / total_pixels if total_pixels else 0.0
    equivalente = fracao <= limite_fracao
    detalhe = f"{mudados}/{total_pixels} pixels mudaram ({fracao:.4%}), limite {limite_fracao:.2%}"
    return equivalente, detalhe


def main() -> int:
    if len(sys.argv) != 3:
        print("uso: screenshot_diff.py antes.png depois.png", file=sys.stderr)
        return 2

    caminho_a, caminho_b = Path(sys.argv[1]), Path(sys.argv[2])
    limiar_pixel = int(os.environ.get("SCREENSHOT_DIFF_PIXEL_THRESHOLD", "24"))
    limite_fracao = float(os.environ.get("SCREENSHOT_DIFF_FRACTION_LIMIT", "0.02"))

    try:
        equivalente, detalhe = comparar(caminho_a, caminho_b, limiar_pixel, limite_fracao)
    except (PngInvalido, OSError, zlib.error) as exc:
        print(f"ERRO: {exc}")
        return 1

    if equivalente:
        print(f"EQUIVALENTE -- {detalhe}")
        return 0
    print(f"DIFERENTE -- {detalhe}")
    return 1


if __name__ == "__main__":
    sys.exit(main())
