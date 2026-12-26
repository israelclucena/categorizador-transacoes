#!/usr/bin/env python3
"""Eval: scripts/atualizar-copia-exportacao.sh sincroniza uma cópia de
trabalho do projeto (sem git próprio) num destino configurável, pronta pra
virar o repositório real no dia da publicação -- sem nunca criar repo nem
dar push.

Critérios (Protocolo Gerador-Avaliador, definidos antes de rodar):
1. Roda contra um destino isolado em /tmp (COPIA_EXPORTACAO_DIR) e termina
   com exit 0.
2. O destino ganha arquivos reais do projeto (README.md, package.json,
   scripts/) -- não fica vazio.
3. node_modules/, .git/ e __pycache__/ NÃO são copiados (cópia enxuta,
   sem lixo de build nem histórico duplicado).
4. O destino ganha .copia-exportacao-info.txt com a data e o commit de
   origem (rastreabilidade de quando/com que estado foi sincronizado).
5. Rodar de novo com um arquivo extra plantado no destino remove esse
   arquivo (rsync --delete: o destino reflete o projeto atual, não acumula
   lixo de rodadas antigas).
6. O script nunca chama `git push`/`git remote add`/`gh repo create`.
7. A cópia carrega um CI PRÓPRIO (.github/workflows/ci.yml), autossuficiente
   -- sem `paths:`/`working-directory` amarrados à subpasta do monorepo --
   pronto pra rodar no dia em que a cópia virar repositório real.
8. Zero caminho absoluto de máquina (/home/*, /root/*, /Users/*) em toda a
   árvore copiada.
9. Zero e-mail real em toda a árvore copiada.
10. A partir da cópia dá pra nascer 1 histórico git limpo (sem herdar nada
    do monorepo): `git init && git add -A && git commit` produz exatamente
    1 commit.
11. A cópia builda sozinha: `npm ci && npm run verificar:ci` (lint + testes
    + build) a partir do diretório da cópia termina com exit 0.

Uso: python3 scripts/eval_copia_exportacao.py
"""
from __future__ import annotations

import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path

import yaml

PROJ = Path(__file__).resolve().parent.parent
SCRIPT = PROJ / "scripts" / "atualizar-copia-exportacao.sh"

# Mesmos fixtures conhecidos e documentados em scripts/eval_pre_publicacao.py
# (dado fictício que só existe no texto do próprio eval) -- não é segredo
# vazado, é o caso de teste que prova que o scanner pega segredo de verdade.
CAMINHO_INTERNO_RE = r"/home/[A-Za-z0-9_.-]+|/root/[A-Za-z0-9_./-]*|/Users/[A-Za-z0-9_.-]+"
EMAIL_RE = r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}"
# scripts/eval_copia_exportacao.py (este arquivo) é auto-excluído: ele CONTÉM
# os padrões acima como string de regex, e esse texto também viaja na cópia
# (rsync copia scripts/ inteiro) -- igual ao autoexclude de
# scripts/pre-publicacao.sh. git@github.com é URL de clone SSH documentada
# no README (exemplo), não e-mail pessoal vazado.
ARQUIVOS_FIXTURE = {
    "scripts/eval_pre_publicacao.py",
    "scripts/pre-publicacao.sh",
    "scripts/eval_copia_exportacao.py",
}
EMAIL_IGNORAR = {"git@github.com"}
TEXT_EXTS = {
    ".ts", ".js", ".mjs", ".cjs", ".html", ".css", ".json", ".md", ".sh", ".py", ".yml", ".yaml",
}


def _arquivos_de_texto(raiz: Path) -> list[Path]:
    return [
        p
        for p in raiz.rglob("*")
        if p.is_file()
        and p.suffix in TEXT_EXTS
        and p.relative_to(raiz).as_posix() not in ARQUIVOS_FIXTURE
    ]

results: list[tuple[str, bool, str]] = []


def check(name: str, ok: bool, detail: str = "") -> None:
    results.append((name, ok, detail))
    status = "OK" if ok else "FALHOU"
    print(f"[{status}] {name}" + (f" -- {detail}" if detail else ""))


def main() -> int:
    with tempfile.TemporaryDirectory(prefix="eval-copia-exportacao-") as tmp:
        dest = Path(tmp) / "categorizador-transacoes-export"
        env = os.environ.copy()
        env["COPIA_EXPORTACAO_DIR"] = str(dest)

        proc = subprocess.run(
            ["bash", str(SCRIPT)], cwd=PROJ, capture_output=True, text=True, env=env, timeout=60
        )
        check("script roda com exit 0 contra destino isolado", proc.returncode == 0, "" if proc.returncode == 0 else (proc.stdout + proc.stderr)[-600:])

        check("README.md chegou no destino", (dest / "README.md").is_file())
        check("package.json chegou no destino", (dest / "package.json").is_file())
        check("scripts/ chegou no destino (não vazio)", (dest / "scripts").is_dir() and any((dest / "scripts").iterdir()))

        check("node_modules/ NÃO foi copiado", not (dest / "node_modules").exists())
        check(".git/ NÃO foi copiado", not (dest / ".git").exists())
        achados_pycache = list(dest.rglob("__pycache__"))
        check("__pycache__/ NÃO foi copiado", not achados_pycache, f"achados={achados_pycache}" if achados_pycache else "")

        info = dest / ".copia-exportacao-info.txt"
        texto_info = info.read_text(encoding="utf-8") if info.is_file() else ""
        ok_info = info.is_file() and "commit de origem" in texto_info and re.search(r"\b[0-9a-f]{40}\b", texto_info)
        check(".copia-exportacao-info.txt com data e commit de origem", bool(ok_info), texto_info[:200])

        # 5. rsync --delete: arquivo extra plantado some na próxima rodada.
        lixo = dest / "lixo-de-rodada-antiga.txt"
        lixo.write_text("não devia sobreviver à próxima sincronização\n")
        proc2 = subprocess.run(
            ["bash", str(SCRIPT)], cwd=PROJ, capture_output=True, text=True, env=env, timeout=60
        )
        check("segunda rodada remove arquivo plantado (--delete funciona)", proc2.returncode == 0 and not lixo.exists())

        # 7. CI próprio, autossuficiente (sem amarras ao caminho do monorepo).
        workflow = dest / ".github" / "workflows" / "ci.yml"
        ok_workflow = False
        detalhe_workflow = "ausente"
        if workflow.is_file():
            try:
                wf = yaml.safe_load(workflow.read_text(encoding="utf-8"))
                jobs = wf.get("jobs", {})
                steps_text = " ".join(
                    str(step.get("run", "")) for job in jobs.values() for step in job.get("steps", [])
                )
                sem_amarra_monorepo = "categorizador-transacoes" not in workflow.read_text(encoding="utf-8")
                ok_workflow = "npm ci" in steps_text and "verificar:ci" in steps_text and sem_amarra_monorepo
                detalhe_workflow = "" if ok_workflow else f"steps={steps_text[:200]} sem_amarra={sem_amarra_monorepo}"
            except Exception as e:
                detalhe_workflow = str(e)
        check("CI próprio na cópia (.github/workflows/ci.yml, autossuficiente)", ok_workflow, detalhe_workflow)

        # 8. zero caminho absoluto de máquina na árvore copiada.
        achados_caminho: list[str] = []
        for f in _arquivos_de_texto(dest):
            try:
                texto = f.read_text(encoding="utf-8", errors="ignore")
            except OSError:
                continue
            for m in re.finditer(CAMINHO_INTERNO_RE, texto):
                achados_caminho.append(f"{f.relative_to(dest)}: {m.group(0)}")
        check(
            "zero caminho absoluto de máquina (/home/*, /root/*, /Users/*) na cópia",
            not achados_caminho,
            "|".join(achados_caminho[:5]),
        )

        # 9. zero e-mail real na árvore copiada.
        achados_email: list[str] = []
        for f in _arquivos_de_texto(dest):
            try:
                texto = f.read_text(encoding="utf-8", errors="ignore")
            except OSError:
                continue
            for m in re.finditer(EMAIL_RE, texto):
                if m.group(0) in EMAIL_IGNORAR:
                    continue
                achados_email.append(f"{f.relative_to(dest)}: {m.group(0)}")
        check("zero e-mail real na cópia", not achados_email, "|".join(achados_email[:5]))

        # 10. dá pra nascer 1 histórico git limpo, sem herdar nada do monorepo.
        try:
            subprocess.run(["git", "init", "-q"], cwd=dest, check=True, capture_output=True, text=True)
            subprocess.run(["git", "-C", str(dest), "add", "-A"], check=True, capture_output=True, text=True)
            subprocess.run(
                [
                    # user.email sem ponto no domínio (não casa EMAIL_RE) --
                    # evita a armadilha que scripts/pre-publicacao.sh evita
                    # por SHA: um e-mail-fixture com domínio.tld reintroduzido
                    # num commit novo não está na allowlist por SHA e derruba
                    # o scan de segredos do histórico (visto na prática).
                    "git", "-c", "user.email=eval@localhost", "-c", "user.name=Eval",
                    "-C", str(dest), "commit", "-q", "-m", "snapshot de exportação",
                ],
                check=True, capture_output=True, text=True,
            )
            log = subprocess.run(
                ["git", "-C", str(dest), "log", "--oneline"], check=True, capture_output=True, text=True
            ).stdout.strip().splitlines()
            check("1 histórico git limpo possível a partir da cópia", len(log) == 1, f"commits={len(log)}")
        except subprocess.CalledProcessError as e:
            check("1 histórico git limpo possível a partir da cópia", False, (e.stderr or str(e))[:300])
        finally:
            import shutil as _shutil

            _shutil.rmtree(dest / ".git", ignore_errors=True)

        # 11. a cópia builda sozinha (npm ci + lint/testes/build).
        try:
            proc_ci = subprocess.run(
                ["npm", "ci", "--no-audit", "--no-fund"], cwd=dest, capture_output=True, text=True, timeout=900
            )
            if proc_ci.returncode != 0:
                check("npm ci a partir da cópia", False, (proc_ci.stdout + proc_ci.stderr)[-600:])
            else:
                check("npm ci a partir da cópia", True)
                proc_build = subprocess.run(
                    ["npm", "run", "verificar:ci"], cwd=dest, capture_output=True, text=True, timeout=900
                )
                check(
                    "npm run verificar:ci (lint+testes+build) a partir da cópia",
                    proc_build.returncode == 0,
                    "" if proc_build.returncode == 0 else (proc_build.stdout + proc_build.stderr)[-600:],
                )
        except subprocess.TimeoutExpired as e:
            check("npm ci + verificar:ci a partir da cópia", False, f"timeout: {e}")

    # 6. nunca cria repo nem dá push.
    code = SCRIPT.read_text(encoding="utf-8")
    forbidden = re.findall(r"git\s+push|git\s+remote\s+add|gh\s+repo\s+create", code)
    check("script nunca chama git push/remote add/gh repo create", not forbidden, f"achados={forbidden}" if forbidden else "")

    total = len(results)
    passed = sum(1 for _, ok, _ in results if ok)
    print(f"\nSCORE: {passed}/{total}")
    return 0 if passed == total else 1


if __name__ == "__main__":
    sys.exit(main())
