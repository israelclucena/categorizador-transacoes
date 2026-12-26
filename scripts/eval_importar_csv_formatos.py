#!/usr/bin/env python3
"""Eval: importar CSV em formatos comuns de banco.

Critérios (definidos antes de implementar):
1. CsvParserService detecta separador (`,`/`;`), data (dd/mm/aaaa ou ISO),
   valor com vírgula decimal e colunas débito/crédito separadas, com
   detecção automática (detectarFormato / parse).
2. Pelo menos 12 specs novos cobrem os 3 formatos sintéticos, incluindo pelo
   menos um caso de arquivo inválido com mensagem clara (csv-parser.service
   + app.spec cobrindo a tela de conferência e o erro).
3. A UI tem uma tela de conferência de colunas (`painel-conferencia`) que
   aparece antes de efetivar a importação, com botão de confirmar e de
   cancelar.
4. `ng test` roda e passa 100% (suite inteira, não só os casos novos).
5. Existe screenshot 360px da tela de conferência em docs/screenshots.
6. Nenhum dado real de finanças (só fixtures sintéticas) nos arquivos
   versionados deste projeto.

Uso: python3 scripts/eval_importar_csv_formatos.py
"""
from __future__ import annotations

import re
import struct
import subprocess
import sys
from pathlib import Path
from codigo_da_tela import codigo_da_tela  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
SECRET_PATTERN = re.compile(
    r"senha\s*[:=]|password\s*[:=]|secret\s*[:=]|api[_-]?key\s*[:=]"
    r"|BEGIN (RSA|OPENSSH|PRIVATE) KEY|AKIA[0-9A-Z]{16}"
    r"|[A-Za-z0-9._%+-]+@gmail\.com|[0-9]{3}\.[0-9]{3}\.[0-9]{3}-[0-9]{2}",
    re.IGNORECASE,
)

results: list[tuple[str, bool, str]] = []


def record(name: str, ok: bool, detail: str = "") -> None:
    results.append((name, ok, detail))
    status = "OK" if ok else "FALHOU"
    print(f"[{status}] {name}" + (f" — {detail}" if detail else ""))


def check_parser_api() -> None:
    path = ROOT / "src/app/services/csv-parser.service.ts"
    if not path.exists():
        record("CsvParserService expõe detecção automática de formato", False, "arquivo ausente")
        return
    texto = path.read_text(encoding="utf-8")
    valores = (ROOT / "src/app/services/csv-valores.ts").read_text(encoding="utf-8")
    checks = {
        "detectarFormato (separador + colunas)": "detectarFormato" in texto,
        "separador , ou ;": "';'" in texto and "','" in texto,
        "normaliza data dd/mm/aaaa -> ISO": "lerData" in texto and "DATA_DIA_PRIMEIRO" in valores,
        "normaliza valor com vírgula decimal": "lerValor" in texto and "replace(',', '.')" in valores,
        "suporta débito/crédito separados": "'debito'" in texto and "'credito'" in texto,
    }
    record("CsvParserService expõe detecção automática de formato", all(checks.values()), str(checks))


def check_specs_novos() -> None:
    arquivos = [
        ROOT / "src/app/services/csv-parser.service.spec.ts",
        ROOT / "src/app/app.spec.ts",
    ]
    total_casos = 0
    tem_ponto_virgula = False
    tem_debito_credito = False
    tem_invalido = False
    for path in arquivos:
        if not path.exists():
            continue
        texto = path.read_text(encoding="utf-8")
        total_casos += len(re.findall(r"\bit\(", texto))
        if "separador ;" in texto or "';'" in texto:
            tem_ponto_virgula = True
        if "debito" in texto.lower() and "credito" in texto.lower():
            tem_debito_credito = True
        if "inválido" in texto.lower() or "invalido" in texto.lower() or "não reconhec" in texto.lower():
            tem_invalido = True
    ok = total_casos >= 12 and tem_ponto_virgula and tem_debito_credito and tem_invalido
    record(
        "specs cobrem os 3 formatos + arquivo inválido (>=12 casos novos no total dos 2 arquivos)",
        ok,
        f"total_it={total_casos} separador_ponto_virgula={tem_ponto_virgula} "
        f"debito_credito={tem_debito_credito} invalido={tem_invalido}",
    )


def check_tela_conferencia() -> None:
    html = ROOT / "src/app/app.html"
    ts = ROOT / "src/app/app.ts"
    if not html.exists() or not ts.exists():
        record("tela de conferência de colunas existe com confirmar/cancelar", False, "arquivo ausente")
        return
    texto_html = html.read_text(encoding="utf-8")
    texto_ts = codigo_da_tela(ROOT)
    checks = {
        "painel-conferencia no template": 'data-testid="painel-conferencia"' in texto_html,
        "tabela de mapeamento de colunas": 'data-testid="tabela-mapeamento-colunas"' in texto_html,
        "botao-confirmar-importacao": 'data-testid="botao-confirmar-importacao"' in texto_html,
        "botao-cancelar-importacao": 'data-testid="botao-cancelar-importacao"' in texto_html,
        "prepararImportacao não importa direto": "prepararImportacao" in texto_ts,
        "confirmarImportacao efetiva depois": "confirmarImportacao" in texto_ts,
        "mensagem de erro clara p/ CSV não reconhecido": (
            "t().importacao.colunasNaoReconhecidas(faltando)" in texto_ts
            and "Não foi possível reconhecer as colunas do CSV" in (ROOT / "src/app/idioma/textos.pt.ts").read_text(encoding="utf-8")
        ),
    }
    record("tela de conferência de colunas existe com confirmar/cancelar", all(checks.values()), str(checks))


def run_cmd(name: str, cmd: list[str], timeout: int) -> None:
    try:
        proc = subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True, timeout=timeout)
        saida = proc.stdout + proc.stderr
        print(f"\n--- saída de `{name}` ---")
        print(saida[-4000:])
        m = re.search(r"Tests\s+(\d+) passed \((\d+)\)", saida)
        if m:
            passados, total = int(m.group(1)), int(m.group(2))
            ok = proc.returncode == 0 and passados == total and total > 0
            record(f"comando `{name}` passa (ng test)", ok, f"{passados}/{total} testes")
        else:
            ok = proc.returncode == 0
            record(f"comando `{name}` passa", ok, "" if ok else saida[-500:])
    except subprocess.TimeoutExpired:
        record(f"comando `{name}` passa", False, "timeout")


def png_width(path: Path) -> int | None:
    dados = path.read_bytes()
    if dados[:8] != b"\x89PNG\r\n\x1a\n":
        return None
    largura = struct.unpack(">I", dados[16:20])[0]
    return largura


def check_screenshot_conferencia() -> None:
    path = ROOT / "docs/screenshots/mobile-360-conferencia.png"
    if not path.exists():
        record("screenshot 360px da conferência existe em docs/screenshots", False, "arquivo ausente")
        return
    largura = png_width(path)
    ok = largura == 360
    record(
        "screenshot 360px da conferência existe em docs/screenshots",
        ok,
        f"largura detectada={largura}",
    )


def check_sem_dados_reais() -> None:
    alvos = [
        ROOT / "src",
        ROOT / "scripts",
        ROOT / "public",
        ROOT / "docs",
    ]
    achados: list[str] = []
    for alvo in alvos:
        if not alvo.exists():
            continue
        for arquivo in alvo.rglob("*"):
            if not arquivo.is_file() or arquivo.suffix == ".png":
                continue
            try:
                texto = arquivo.read_text(encoding="utf-8")
            except (UnicodeDecodeError, OSError):
                continue
            if SECRET_PATTERN.search(texto):
                achados.append(str(arquivo.relative_to(ROOT)))
    record("nenhum dado real/segredo encontrado nos arquivos versionados", not achados, str(achados))


def main() -> int:
    check_parser_api()
    check_specs_novos()
    check_tela_conferencia()
    run_cmd("ng test", ["npx", "ng", "test", "--watch=false"], timeout=180)
    check_screenshot_conferencia()
    check_sem_dados_reais()

    total = len(results)
    ok_count = sum(1 for _, ok, _ in results if ok)
    print(f"\nScore: {ok_count}/{total}")
    return 0 if ok_count == total else 1


if __name__ == "__main__":
    sys.exit(main())
