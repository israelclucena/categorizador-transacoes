#!/usr/bin/env python3
"""Eval: README de portfólio do categorizador-transacoes.

Critérios (definidos antes de rodar, Protocolo Gerador-Avaliador):
1. README.md (pt-BR) e README.en.md existem e cobrem as seções exigidas
   (Problema/Problem, Demo, Stack, Como rodar/How to run, Decisões de
   arquitetura/Architecture decisions, Próximos passos/Next steps, Licença/
   License).
2. Todos os links/imagens relativos do README resolvem para arquivos que
   existem num checkout limpo (git archive, sem node_modules/dist locais).
3. Os comandos documentados no README (`npm install`, `npm test`,
   `npm run build`) rodam com sucesso nesse checkout limpo.
4. grep por padrões de segredo/dado real nos arquivos versionados == 0
   ocorrências (fora do falso-positivo conhecido do nome de pacote
   "@inquirer/password" no package-lock.json, que é excluído da busca).
5. Cada README referencia o `fluxo-completo.gif` do seu idioma (o inglês fica
   em docs/screenshots/en/) e os
   4 arquivos de quadros do fluxo (`fluxo-completo-1-importar.png` ..
   `-4-exportar.png`) existem em disco (gerados por `npm run
   screenshots:fluxo`).
6. Nenhum README, script em `scripts/` ou arquivo em `src/` cita
   identificador de item de backlog interno, jargão do processo de
   desenvolvimento usado pra gerar este código, nem referência a "esta
   máquina" como ambiente fixo, nem contagem fixa de testes -- quem chega
   pelo GitHub não precisa desse contexto. Ver `_sem_jargao_interno` abaixo.

Uso: python3 scripts/eval_readme_portfolio.py
"""
from __future__ import annotations

import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
REQUIRED_SECTIONS_PT = [
    "## Problema",
    "## Demo",
    "## Stack",
    "## Como rodar",
    "## Decisões de arquitetura",
    "## Próximos passos",
    "## Licença",
]
REQUIRED_SECTIONS_EN = [
    "## Problem",
    "## Demo",
    "## Stack",
    "## How to run",
    "## Architecture decisions",
    "## Next steps",
    "## License",
]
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


def repo_root() -> Path:
    out = subprocess.run(
        ["git", "rev-parse", "--show-toplevel"], cwd=ROOT, capture_output=True, text=True, check=True
    )
    return Path(out.stdout.strip())


def subdir_relativo(raiz: Path) -> str:
    """Caminho de ROOT relativo à raiz do git -- "coding/categorizador-
    transacoes" dentro do monorepo hoje, "." se este projeto um dia for a
    raiz do próprio repositório (nunca hardcoded)."""
    return ROOT.relative_to(raiz).as_posix()


def check_sections(readme: Path, required: list[str], label: str) -> None:
    text = readme.read_text(encoding="utf-8")
    faltando = [s for s in required if s not in text]
    record(f"{label}: seções obrigatórias presentes", not faltando, f"faltando={faltando}" if faltando else "")


def extract_local_links(readme: Path) -> list[str]:
    text = readme.read_text(encoding="utf-8")
    links = re.findall(r"!?\[[^\]]*\]\(([^)]+)\)", text)
    locais = [l for l in links if not re.match(r"^[a-z]+://", l) and not l.startswith("#")]
    return locais


def check_links(readme: Path, base: Path, label: str) -> None:
    locais = extract_local_links(readme)
    faltando = [l for l in locais if not (base / l).exists()]
    record(
        f"{label}: links/imagens locais resolvem ({len(locais)} verificados)",
        not faltando,
        f"faltando={faltando}" if faltando else "",
    )


FLUXO_COMPLETO_ARQUIVOS = [
    "docs/screenshots/fluxo-completo.gif",
    "docs/screenshots/fluxo-completo-1-importar.png",
    "docs/screenshots/fluxo-completo-2-categorizar.png",
    "docs/screenshots/fluxo-completo-3-corrigir.png",
    "docs/screenshots/fluxo-completo-4-exportar.png",
]
FLUXO_COMPLETO_ARQUIVOS += [a.replace("screenshots/", "screenshots/en/") for a in FLUXO_COMPLETO_ARQUIVOS]


def check_fluxo_completo_referenciado(readme: Path, label: str) -> None:
    text = readme.read_text(encoding="utf-8")
    pasta = "docs/screenshots/en" if label == "README.en.md" else "docs/screenshots"
    referenciado = f"{pasta}/fluxo-completo.gif" in text
    record(f"{label}: referencia o GIF do fluxo completo", referenciado)


def check_fluxo_completo_arquivos() -> None:
    faltando = [a for a in FLUXO_COMPLETO_ARQUIVOS if not (ROOT / a).exists()]
    record("fluxo completo: arquivos existem em disco", not faltando, f"faltando={faltando}" if faltando else "")


FUNCOES_PORTFOLIO = [
    {
        "chave": "resumo_por_categoria",
        "pt": re.compile(r"resumo por categoria", re.IGNORECASE),
        "en": re.compile(r"summary by category", re.IGNORECASE),
        "imagem": "docs/screenshots/desktop-resumo-mensal.png",
    },
    {
        "chave": "revisao_por_teclado",
        "pt": re.compile(r"revis[ãa]o por teclado", re.IGNORECASE),
        "en": re.compile(r"keyboard review", re.IGNORECASE),
        "imagem": "docs/screenshots/mobile-360-ajuda.png",
    },
    {
        "chave": "desfazer",
        "pt": re.compile(r"\bdesfaz(er|ida|ido)?\b", re.IGNORECASE),
        "en": re.compile(r"\bundo(es|ne)?\b", re.IGNORECASE),
        "imagem": "docs/screenshots/mobile-360-ajuda.png",
    },
    {
        "chave": "editar_apagar_regras",
        "pt": re.compile(r"(editad[ao]|apagad[ao]|removid[ao])\s*/?\s*regra|regra[^.\n]{0,25}(editad|apagad|removid)", re.IGNORECASE),
        "en": re.compile(r"(edited|deleted|removed)\s*/?\s*rule|rule[^.\n]{0,25}(edited|deleted|removed)", re.IGNORECASE),
        "imagem": "docs/screenshots/mobile-360-regras.png",
    },
    {
        "chave": "grafico_por_categoria",
        "pt": re.compile(r"gr[áa]fico (de barras )?por categoria|gr[áa]fico de barras", re.IGNORECASE),
        "en": re.compile(r"bar chart|chart by category", re.IGNORECASE),
        "imagem": "docs/screenshots/mobile-360-grafico-categoria.png",
    },
    {
        "chave": "oferta_criar_regra",
        "pt": re.compile(r"oferta de criar regra|oferece aplicar a mesma corre[çc][ãa]o", re.IGNORECASE),
        "en": re.compile(r"offer to (create|apply) a? ?rule|offers to apply the same correction", re.IGNORECASE),
        "imagem": "docs/screenshots/mobile-360-oferta-regra.png",
    },
    {
        "chave": "metas_por_categoria",
        "pt": re.compile(r"metas? por categoria", re.IGNORECASE),
        "en": re.compile(r"category limits?", re.IGNORECASE),
        "imagem": "docs/screenshots/mobile-360-metas-categoria.png",
    },
    {
        "chave": "comparacao_mes_anterior",
        "pt": re.compile(r"compara[çc][ãa]o com o m[êe]s anterior|comparativo (do|com o) m[êe]s anterior", re.IGNORECASE),
        "en": re.compile(r"comparison with the previous month", re.IGNORECASE),
        "imagem": "docs/screenshots/mobile-360-comparativo-mes-anterior.png",
    },
]

FUNCOES_PORTFOLIO_SEM_IMAGEM = [
    {
        "chave": "importacao_varios_formatos",
        "pt": re.compile(r"v[áa]rios formatos de extrato|formatos? de extrato aceitos", re.IGNORECASE),
        "en": re.compile(r"(several|multiple) statement formats", re.IGNORECASE),
    },
    {
        "chave": "aviso_transacao_repetida",
        "pt": re.compile(r"aviso de transa[çc][ãa]o repetida|transa[çc][õo]es? repetidas?", re.IGNORECASE),
        "en": re.compile(r"duplicate transaction warning|duplicates?", re.IGNORECASE),
    },
    {
        "chave": "salvar_carregar_regras",
        "pt": re.compile(r"salvar e carregar regras|carregar regras em arquivo", re.IGNORECASE),
        "en": re.compile(r"save and load rules|load rules as a file", re.IGNORECASE),
    },
    {
        "chave": "continuar_de_onde_parou",
        "pt": re.compile(r"continuar de onde parou", re.IGNORECASE),
        "en": re.compile(r"pick up where you left off", re.IGNORECASE),
    },
    {
        "chave": "exportacoes_csv",
        "pt": re.compile(r"duas exporta[çc][õo]es em csv|exporta[çc][ãa]o em csv", re.IGNORECASE),
        "en": re.compile(r"two csv exports|csv export", re.IGNORECASE),
    },
]


def check_quatro_funcoes_portfolio(readme: Path, idioma: str, label: str) -> None:
    """As funções de hoje do app têm de continuar citadas no README -- as
    mais antigas (resumo por categoria, revisão por teclado, desfazer,
    editar/apagar regras) e as mais recentes (gráfico por categoria, oferta
    de regra, metas, comparação com o mês anterior), cada uma com pelo menos
    uma imagem real (`![...](...)`) embutida no documento -- não só o texto.
    As funções sem screenshot dedicado (formatos de importação, aviso de
    repetida, salvar/carregar regras, continuar de onde parou, exportações
    CSV) exigem só o texto. Falha se qualquer uma sumir."""
    texto = readme.read_text(encoding="utf-8")
    imagens_embutidas = set(re.findall(r"!\[[^\]]*\]\(([^)]+)\)", texto))
    for funcao in FUNCOES_PORTFOLIO:
        padrao = funcao[idioma]
        tem_texto = bool(padrao.search(texto))
        # O README em inglês mostra a tela em inglês: mesmos nomes, na pasta en/.
        imagem = funcao["imagem"] if idioma == "pt" else funcao["imagem"].replace("screenshots/", "screenshots/en/")
        tem_imagem = imagem in imagens_embutidas
        record(
            f"{label}: função '{funcao['chave']}' citada com imagem",
            tem_texto and tem_imagem,
            f"texto={tem_texto} imagem={tem_imagem}" if not (tem_texto and tem_imagem) else "",
        )
    for funcao in FUNCOES_PORTFOLIO_SEM_IMAGEM:
        padrao = funcao[idioma]
        tem_texto = bool(padrao.search(texto))
        record(
            f"{label}: função '{funcao['chave']}' citada",
            tem_texto,
            "" if tem_texto else "texto não encontrado",
        )


JARGAO_PATTERN = re.compile(r"saas-[0-9]|card |nesta máquina|ralph|motor", re.IGNORECASE)
TESTE_COUNT_PATTERN = re.compile(r"\b\d{2,}\s*/\s*\d{2,}\b")


def _sem_jargao_interno() -> None:
    """Varre README*, scripts/ e src/ pelos termos de processo interno que
    quem chega pelo GitHub não tem contexto pra entender. `<iu-card>` é um
    componente real do ng-m3 (não jargão de card de backlog) e é a única
    exceção conhecida."""
    self_path = Path(__file__).resolve()
    alvos = [ROOT / "README.md", ROOT / "README.en.md"]
    alvos += sorted((ROOT / "scripts").glob("*"))
    alvos += [p for p in sorted((ROOT / "src").rglob("*")) if p.is_file()]
    achados = []
    for p in alvos:
        if not p.is_file() or p.resolve() == self_path:
            continue
        if p.name == "sem_cards_internos.py":
            continue  # é o próprio verificador desses termos
        if p.parent.name == "testes" and p.name.startswith("descricoes-"):
            continue  # texto de extrato bancário ("METRO CARD TOPUP"), não prosa do projeto
        texto = p.read_text(encoding="utf-8", errors="ignore")
        for i, linha in enumerate(texto.splitlines(), 1):
            if "iu-card" in linha:
                continue
            if JARGAO_PATTERN.search(linha):
                achados.append(f"{p.relative_to(ROOT)}:{i}")
    record("sem jargão interno (card/prefixo de backlog/ralph/motor/nesta máquina) em README/scripts/src", not achados, f"achados={achados}" if achados else "")

    for readme, label in ((ROOT / "README.md", "README.md"), (ROOT / "README.en.md", "README.en.md")):
        texto = readme.read_text(encoding="utf-8")
        achados_contagem = TESTE_COUNT_PATTERN.findall(texto)
        record(f"{label}: sem contagem fixa de testes hardcoded", not achados_contagem, f"achados={achados_contagem}" if achados_contagem else "")


def main() -> int:
    root = repo_root()
    SUBDIR = subdir_relativo(root)
    readme_pt = root / SUBDIR / "README.md"
    readme_en = root / SUBDIR / "README.en.md"

    check_sections(readme_pt, REQUIRED_SECTIONS_PT, "README.md")
    check_sections(readme_en, REQUIRED_SECTIONS_EN, "README.en.md")
    check_fluxo_completo_referenciado(readme_pt, "README.md")
    check_fluxo_completo_referenciado(readme_en, "README.en.md")
    check_fluxo_completo_arquivos()
    check_quatro_funcoes_portfolio(readme_pt, "pt", "README.md")
    check_quatro_funcoes_portfolio(readme_en, "en", "README.en.md")
    _sem_jargao_interno()

    with tempfile.TemporaryDirectory(prefix="eval-readme-portfolio-") as tmp:
        tmp_path = Path(tmp)
        # checkout limpo: só arquivos versionados, sem node_modules/dist locais
        archive = subprocess.run(
            ["git", "archive", "HEAD", "--", SUBDIR],
            cwd=root,
            stdout=subprocess.PIPE,
            check=True,
        )
        subprocess.run(["tar", "-x", "-C", str(tmp_path)], input=archive.stdout, check=True)
        clean_dir = tmp_path / SUBDIR

        check_links(clean_dir / "README.md", clean_dir, "README.md (clone limpo)")
        check_links(clean_dir / "README.en.md", clean_dir, "README.en.md (clone limpo)")

        def run_cmd(name: str, cmd: list[str], timeout: int) -> None:
            try:
                proc = subprocess.run(
                    cmd, cwd=clean_dir, capture_output=True, text=True, timeout=timeout
                )
                ok = proc.returncode == 0
                detail = "" if ok else proc.stdout[-800:] + proc.stderr[-800:]
                record(f"comando do README: `{name}` roda em clone limpo", ok, detail)
            except subprocess.TimeoutExpired:
                record(f"comando do README: `{name}` roda em clone limpo", False, "timeout")

        run_cmd("npm install", ["npm", "install", "--no-audit", "--no-fund"], timeout=480)
        run_cmd("npm test", ["npm", "test", "--", "--watch=false"], timeout=180)
        run_cmd("npm run build", ["npm", "run", "build"], timeout=180)

    # grep por segredo/dado real nos arquivos versionados (exclui o
    # falso-positivo conhecido do nome de pacote no lockfile)
    tracked = subprocess.run(
        ["git", "ls-files", SUBDIR], cwd=root, capture_output=True, text=True, check=True
    ).stdout.splitlines()
    tracked = [t for t in tracked if not t.endswith("package-lock.json")]
    achados = []
    for rel in tracked:
        p = root / rel
        if not p.is_file():
            continue
        try:
            conteudo = p.read_text(encoding="utf-8", errors="ignore")
        except Exception:
            continue
        if SECRET_PATTERN.search(conteudo):
            achados.append(rel)
    record("grep segredo/dado real == 0 ocorrências", not achados, f"achados={achados}" if achados else "")

    total = len(results)
    ok_count = sum(1 for _, ok, _ in results if ok)
    print(f"\nScore: {ok_count}/{total}")
    return 0 if ok_count == total else 1


if __name__ == "__main__":
    sys.exit(main())
