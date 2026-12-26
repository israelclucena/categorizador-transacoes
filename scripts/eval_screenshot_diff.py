#!/usr/bin/env python3
"""Eval: scripts/screenshot_diff.py compara screenshots POR CONTEÚDO
(pixels decodificados), não por data de commit nem por bytes crus do
arquivo -- o critério antigo de pre-publicacao.sh comparava git log de
src/ vs docs/screenshots/ e dava falso vermelho num commit só-comentário,
sem efeito visual nenhum.

Critérios (Protocolo Gerador-Avaliador, definidos antes de rodar):
1. Dois PNGs com pixels idênticos -> EQUIVALENTE, exit 0.
2. Dois PNGs com jitter mínimo de poucos pixels (ex.: anti-aliasing de
   fonte, a diferença real observada ao regenerar screenshots sem nenhuma
   mudança de UI) -> ainda EQUIVALENTE, exit 0 -- prova que o critério
   tolera rasterização sem virar falso vermelho.
3. Dois PNGs com uma mudança de conteúdo grande o bastante pra ser uma
   mudança de UI de verdade (ex.: metade da imagem com outra cor) ->
   DIFERENTE, exit 1 -- prova que o critério pega mudança real, não vira
   verde fabricado que nunca falha.
4. Dois PNGs com dimensões diferentes -> DIFERENTE, exit 1 (citando as
   dimensões).

Uso: python3 scripts/eval_screenshot_diff.py
"""
from __future__ import annotations

import struct
import subprocess
import sys
import tempfile
import zlib
from pathlib import Path

PROJ = Path(__file__).resolve().parent.parent
SCRIPT = PROJ / "scripts" / "screenshot_diff.py"

results: list[tuple[str, bool, str]] = []


def check(name: str, ok: bool, detail: str = "") -> None:
    results.append((name, ok, detail))
    status = "OK" if ok else "FALHOU"
    print(f"[{status}] {name}" + (f" -- {detail}" if detail else ""))


def _write_png(caminho: Path, largura: int, altura: int, pintar) -> None:
    """PNG RGB de 8 bits, sem filtro de linha (tipo 0), só stdlib."""
    sig = b"\x89PNG\r\n\x1a\n"

    def chunk(tipo: bytes, dados: bytes) -> bytes:
        return struct.pack(">I", len(dados)) + tipo + dados + struct.pack(">I", zlib.crc32(tipo + dados))

    ihdr = struct.pack(">IIBBBBB", largura, altura, 8, 2, 0, 0, 0)
    bruto = bytearray()
    for y in range(altura):
        bruto.append(0)  # filtro None
        for x in range(largura):
            bruto.extend(pintar(x, y))
    idat = zlib.compress(bytes(bruto))
    caminho.write_bytes(sig + chunk(b"IHDR", ihdr) + chunk(b"IDAT", idat) + chunk(b"IEND", b""))


def _rodar(a: Path, b: Path) -> subprocess.CompletedProcess:
    return subprocess.run(
        [sys.executable, str(SCRIPT), str(a), str(b)],
        capture_output=True,
        text=True,
        timeout=30,
    )


def main() -> int:
    with tempfile.TemporaryDirectory(prefix="eval-screenshot-diff-") as tmp:
        tmp_path = Path(tmp)
        largura, altura = 120, 80

        # 1. pixels idênticos.
        azul = tmp_path / "azul-a.png"
        azul_igual = tmp_path / "azul-b.png"
        _write_png(azul, largura, altura, lambda x, y: (30, 60, 200))
        _write_png(azul_igual, largura, altura, lambda x, y: (30, 60, 200))
        proc = _rodar(azul, azul_igual)
        ok = proc.returncode == 0 and "EQUIVALENTE" in proc.stdout
        check("pixels idênticos -> EQUIVALENTE (exit 0)", ok, proc.stdout + proc.stderr)

        # 1b. mesmos pixels em arquivos com bytes diferentes (um comentário a
        # mais): continua equivalente, agora comparando pixel a pixel.
        texto = b"tEXtComment\x00outro arquivo"
        extra = struct.pack(">I", len(texto) - 4) + texto + struct.pack(">I", zlib.crc32(texto))
        comentado = tmp_path / "azul-comentado.png"
        comentado.write_bytes(azul.read_bytes()[:33] + extra + azul.read_bytes()[33:])
        proc = _rodar(azul, comentado)
        ok = proc.returncode == 0 and "0/9600 pixels mudaram" in proc.stdout
        check("mesmos pixels com bytes diferentes -> EQUIVALENTE por pixel", ok, proc.stdout + proc.stderr)

        # 2. jitter mínimo -- menos de 1% dos pixels com uma faixa vertical
        # fina alterada (simula anti-aliasing de borda de texto).
        jitter = tmp_path / "azul-jitter.png"

        def pintar_jitter(x: int, y: int):
            if 0 <= x < 2 and 0 <= y < 2:
                return (34, 64, 204)  # delta pequeno, só no canto
            return (30, 60, 200)

        _write_png(jitter, largura, altura, pintar_jitter)
        proc = _rodar(azul, jitter)
        ok = proc.returncode == 0 and "EQUIVALENTE" in proc.stdout
        check("jitter mínimo (poucos pixels, delta pequeno) -> ainda EQUIVALENTE", ok, proc.stdout + proc.stderr)

        # 3. mudança real: metade da imagem virou outra cor (chapada).
        mudou = tmp_path / "azul-mudou.png"

        def pintar_mudanca(x: int, y: int):
            if x < largura // 2:
                return (220, 20, 20)
            return (30, 60, 200)

        _write_png(mudou, largura, altura, pintar_mudanca)
        proc = _rodar(azul, mudou)
        ok = proc.returncode == 1 and "DIFERENTE" in proc.stdout
        check("metade da imagem mudou de cor -> DIFERENTE (exit 1)", ok, proc.stdout + proc.stderr)

        # 4. dimensões diferentes.
        outro_tamanho = tmp_path / "azul-outro-tamanho.png"
        _write_png(outro_tamanho, largura // 2, altura // 2, lambda x, y: (30, 60, 200))
        proc = _rodar(azul, outro_tamanho)
        ok = proc.returncode == 1 and "dimensões diferentes" in proc.stdout
        check("dimensões diferentes -> DIFERENTE citando as dimensões", ok, proc.stdout + proc.stderr)

    total = len(results)
    passed = sum(1 for _, ok, _ in results if ok)
    print(f"\nSCORE: {passed}/{total}")
    return 0 if passed == total else 1


if __name__ == "__main__":
    sys.exit(main())
