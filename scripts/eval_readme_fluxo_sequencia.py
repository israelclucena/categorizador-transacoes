#!/usr/bin/env python3
"""Eval: sequência rápida de 3 imagens (importar -> corrigir -> resumo) na
documentação em português e em inglês -- o "fluxo em 10 segundos".

Critérios (definidos antes de rodar):
1. docs/funcionalidades.md e docs/features.en.md embutem, nessa ordem, 3 imagens markdown
   (`![alt](caminho)`) referenciando fluxo-completo-1-importar.png,
   fluxo-completo-3-corrigir.png e fluxo-completo-5-resumo.png, cada uma
   com texto alternativo não vazio e específico do passo (menciona
   "importar"/"import", "corrigi"/"correct" e "resumo"/"summary" conforme
   o idioma do arquivo).
2. Os 3 arquivos PNG existem em docs/screenshots/ e não estão vazios.
3. Recência por conteúdo: regenerar os 3 quadros num diretório temporário
   via `npm run screenshots:fluxo` (mesmo script citado no README) e
   comparar pixel a pixel (scripts/screenshot_diff.py, tolera jitter de
   rasterização) contra os arquivos committados -- prova que a imagem
   reflete o código ATUAL da tela, não ficou desatualizada em silêncio.
4. Sem dado real: (a) o script de captura só referencia
   `public/dados-exemplo.csv` (ou `sample-data.csv`, em inglês) como fonte de dados (nenhum outro caminho de
   CSV/arquivo de entrada); (b) esse CSV fixture não contém e-mail, CPF,
   IBAN nem padrão de segredo (mesmos padrões do eval_readme_portfolio.py).

5. Cada quadro dos dois GIFs, lido por dois decodificadores, é igual à captura de
   que saiu; a checagem reprova um GIF montado com a paleta genérica.

Uso: python3 scripts/eval_readme_fluxo_sequencia.py
"""
from __future__ import annotations

import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image, ImageChops, ImageSequence
from documentacao import documentacao  # noqa: E402

PROJ = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(PROJ / "scripts"))


FRAMES_ORDEM = [
    "fluxo-completo-1-importar.png",
    "fluxo-completo-3-corrigir.png",
    "fluxo-completo-5-resumo.png",
]

PALAVRAS_POR_QUADRO = {
    "docs/funcionalidades.md": [
        ("fluxo-completo-1-importar.png", ["importar", "import"]),
        ("fluxo-completo-3-corrigir.png", ["corrig"]),
        ("fluxo-completo-5-resumo.png", ["resumo"]),
    ],
    "docs/features.en.md": [
        ("fluxo-completo-1-importar.png", ["import"]),
        ("fluxo-completo-3-corrigir.png", ["correct"]),
        ("fluxo-completo-5-resumo.png", ["summary"]),
    ],
}

SECRET_PATTERN = re.compile(
    r"senha\s*[:=]|password\s*[:=]|secret\s*[:=]|api[_-]?key\s*[:=]"
    r"|BEGIN (RSA|OPENSSH|PRIVATE) KEY|AKIA[0-9A-Z]{16}"
    r"|[A-Za-z0-9._%+-]+@gmail\.com|[0-9]{3}\.[0-9]{3}\.[0-9]{3}-[0-9]{2}"
    r"|\b[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}\b",
    re.IGNORECASE,
)

IMG_RE = re.compile(r"!\[([^\]]*)\]\(([^)]+)\)")

results: list[tuple[str, bool, str]] = []


def record(name: str, ok: bool, detail: str = "") -> None:
    results.append((name, ok, detail))
    status = "OK" if ok else "FALHOU"
    print(f"[{status}] {name}" + (f" — {detail}" if detail else ""))


def checar_sequencia_no_readme(nome_arquivo: str) -> None:
    texto = documentacao(PROJ, "en" if ".en." in nome_arquivo else "pt")
    imagens = IMG_RE.findall(texto)

    encontrados = [
        (alt, src) for alt, src in imagens
        if any(src.endswith(f) for f in FRAMES_ORDEM)
    ]
    ordem_encontrada = [
        next(f for f in FRAMES_ORDEM if src.endswith(f)) for _, src in encontrados
    ]

    if ordem_encontrada != FRAMES_ORDEM:
        record(
            f"{nome_arquivo}: 3 quadros na ordem importar->corrigir->resumo",
            False,
            f"encontrado={ordem_encontrada or 'nenhum'}",
        )
        return
    record(f"{nome_arquivo}: 3 quadros na ordem importar->corrigir->resumo", True)

    esperado = PALAVRAS_POR_QUADRO[nome_arquivo]
    faltando = []
    for (alt, _src), (arquivo, palavras) in zip(encontrados, esperado):
        alt_norm = alt.strip().lower()
        if not alt_norm or not any(p in alt_norm for p in palavras):
            faltando.append(f"{arquivo} (alt={alt!r})")
    record(
        f"{nome_arquivo}: texto alternativo específico em cada quadro",
        not faltando,
        "; ".join(faltando),
    )


def checar_arquivos_existem() -> None:
    faltando = []
    vazios = []
    for f in FRAMES_ORDEM:
        p = PROJ / "docs" / "screenshots" / f
        if not p.exists():
            faltando.append(f)
        elif p.stat().st_size == 0:
            vazios.append(f)
    ok = not faltando and not vazios
    detalhe = ""
    if faltando:
        detalhe += f"faltando={faltando} "
    if vazios:
        detalhe += f"vazios={vazios}"
    record("os 3 PNGs existem em docs/screenshots/ e não estão vazios", ok, detalhe.strip())


EXEMPLOS = ("dados-exemplo.csv", "sample-data.csv")


FRAMES_DO_GIF = [
    "fluxo-completo-1-importar.png", "fluxo-completo-2-categorizar.png", "fluxo-completo-3-corrigir.png", "fluxo-completo-4-exportar.png",
]
# Fração de pixels que pode se afastar da captura. A paleta de 256 cores fica abaixo de 0,1%; manchas e letras
# apagadas passavam de 3%.
LIMITE_FORA_DO_LUGAR = 0.005


def quadros_do_gif(gif: Path, decodificador: str) -> list[Image.Image]:
    """Os quadros já compostos, como aparecem na tela, por dois decodificadores independentes."""
    if decodificador == "pillow":
        with Image.open(gif) as imagem:
            return [quadro.convert("RGB") for quadro in ImageSequence.Iterator(imagem)]
    with tempfile.TemporaryDirectory(prefix="eval-gif-") as tmp:
        ffmpeg = os.environ.get("FFMPEG_PATH", "ffmpeg")
        subprocess.run([ffmpeg, "-loglevel", "error", "-i", str(gif), "-fps_mode", "passthrough", f"{tmp}/%02d.png"], check=True, timeout=60)
        return [Image.open(arquivo).convert("RGB") for arquivo in sorted(Path(tmp).glob("*.png"))]


def fracao_diferente(quadro: Image.Image, captura: Image.Image) -> float:
    if quadro.size != captura.size:
        return 1.0
    canais = ImageChops.difference(quadro, captura).split()
    maior = ImageChops.lighter(ImageChops.lighter(canais[0], canais[1]), canais[2])
    return sum(maior.histogram()[41:]) / (quadro.width * quadro.height)


def defeitos_do_gif(gif: Path, pasta: Path) -> list[str]:
    capturas = [Image.open(pasta / nome).convert("RGB") for nome in FRAMES_DO_GIF]
    defeitos = []
    for decodificador in ("pillow", "ffmpeg"):
        quadros = quadros_do_gif(gif, decodificador)
        if len(quadros) != len(capturas):
            defeitos.append(f"{decodificador}: {len(quadros)} quadros, eram para ser {len(capturas)}")
            continue
        for numero, (quadro, captura) in enumerate(zip(quadros, capturas), 1):
            fracao = fracao_diferente(quadro, captura)
            if fracao > LIMITE_FORA_DO_LUGAR:
                defeitos.append(f"{decodificador}, quadro {numero}: {fracao:.2%} dos pixels longe da captura")
    return defeitos


def checar_gif_igual_as_capturas() -> None:
    for pasta in (PROJ / "docs/screenshots", PROJ / "docs/screenshots/en"):
        defeitos = defeitos_do_gif(pasta / "fluxo-completo.gif", pasta)
        record(f"{pasta.relative_to(PROJ)}: cada quadro do GIF é igual à captura dele", not defeitos, "; ".join(defeitos))
    # A checagem acusa mesmo? O GIF montado do jeito antigo (paleta genérica, quadros aproveitados) tem de reprovar.
    pasta = PROJ / "docs/screenshots"
    with tempfile.TemporaryDirectory(prefix="eval-gif-ruim-") as tmp:
        lista = Path(tmp) / "lista.txt"
        lista.write_text("".join(f"file '{pasta / nome}'\nduration 1.4\n" for nome in FRAMES_DO_GIF), encoding="utf-8")
        ruim = Path(tmp) / "ruim.gif"
        comando = [os.environ.get("FFMPEG_PATH", "ffmpeg"), "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", str(lista), str(ruim)]
        subprocess.run(comando, check=True, timeout=60)
        record("a checagem acusa um GIF com manchas", any("longe da captura" in d for d in defeitos_do_gif(ruim, pasta)))


def checar_fonte_so_fixture() -> None:
    script = (PROJ / "scripts" / "capture-fluxo-completo.mjs").read_text(encoding="utf-8")
    # Único caminho de arquivo de dados citado no script tem de ser o
    # fixture fictício -- nenhuma outra referência a .csv/.ofx/.json como
    # fonte de transações.
    caminhos_dados = re.findall(r"['\"]([^'\"]*\.(?:csv|ofx|json))['\"]", script)
    inesperados = [c for c in caminhos_dados if Path(c).name not in EXEMPLOS]
    record(
        "script de captura só usa os CSVs de exemplo de public/ como fonte de dados",
        not inesperados,
        f"caminhos inesperados={inesperados}" if inesperados else "",
    )


def checar_fixture_sem_dado_real() -> None:
    texto = "\n".join((PROJ / "public" / nome).read_text(encoding="utf-8") for nome in EXEMPLOS)
    achado = SECRET_PATTERN.search(texto)
    record(
        "CSVs de exemplo de public/ sem e-mail/CPF/IBAN/segredo",
        achado is None,
        f"achado={achado.group(0)!r}" if achado else "",
    )


def checar_recencia_por_conteudo() -> None:
    with tempfile.TemporaryDirectory(prefix="eval-fluxo-sequencia-") as tmp:
        tmp_path = Path(tmp)
        proc = subprocess.run(
            ["npm", "run", "screenshots:fluxo"],
            cwd=PROJ,
            env={**__import__("os").environ, "SCREENSHOTS_OUT_DIR": str(tmp_path)},
            capture_output=True,
            text=True,
            timeout=150,
        )
        if proc.returncode != 0:
            record(
                "quadros regenerados a partir do código atual (npm run screenshots:fluxo)",
                False,
                (proc.stdout + proc.stderr)[-500:],
            )
            return

        diferentes = []
        for f in FRAMES_ORDEM:
            commitado = PROJ / "docs" / "screenshots" / f
            regenerado = tmp_path / f
            if not regenerado.exists():
                diferentes.append(f"{f}(não regenerado)")
                continue
            diff = subprocess.run(
                [sys.executable, str(PROJ / "scripts" / "screenshot_diff.py"), str(commitado), str(regenerado)],
                capture_output=True,
                text=True,
                timeout=30,
            )
            if diff.returncode != 0:
                diferentes.append(f)
        record(
            "quadros committados batem (por conteúdo) com o código atual -- recentes",
            not diferentes,
            f"diferentes={diferentes}" if diferentes else "",
        )


def main() -> int:
    checar_sequencia_no_readme("docs/funcionalidades.md")
    checar_sequencia_no_readme("docs/features.en.md")
    checar_arquivos_existem()
    checar_gif_igual_as_capturas()
    checar_fonte_so_fixture()
    checar_fixture_sem_dado_real()
    checar_recencia_por_conteudo()

    total = len(results)
    passou = sum(1 for _, ok, _ in results if ok)
    print(f"\nSCORE: {passou}/{total}")
    return 0 if passou == total else 1


if __name__ == "__main__":
    sys.exit(main())
