#!/usr/bin/env python3
"""Eval:
scripts/pre-publicacao.sh confere, LOCAL, o que precisa estar certo antes
de o Israel criar o repo real no GitHub.

Critérios (Protocolo Gerador-Avaliador, definidos antes de rodar):
1. `scripts/pre-publicacao.sh` roda contra o projeto real e termina com
   exit 0 -- os 6 critérios (LICENSE, segredos no histórico, README
   coerente com package.json, build+testes, screenshots, caminho absoluto
   de máquina) estão verdes no estado atual.
2. O mesmo scan de segredos (`--only segredos`), apontado via as variáveis
   de ambiente PRE_PUB_REPO_ROOT/PRE_PUB_SUBDIR para um repositório git
   isolado em /tmp (nunca o repositório real), roda limpo (exit 0) quando
   o histórico não tem nada plantado -- prova que não há falso positivo.
3. Depois de plantar, no MESMO repo isolado, um arquivo com um IBAN falso
   (`ZZ99FAKEFAKEFAKE01`, código de país inexistente, claramente fictício)
   e commitar, o mesmo scan vira vermelho (exit != 0) e a saída cita o
   IBAN plantado -- prova que o script pega segredo no histórico, não só
   no estado atual dos arquivos.
4. O script nunca chama `git push`/`git remote add`/`gh repo create` (grep
   no próprio código) -- não cria repo, não dá push.
5. O critério novo de caminho absoluto (`--only caminho`) roda limpo contra
   o projeto real, e vira vermelho citando o caminho quando um arquivo com
   `/home/<usuário fictício>/...` é plantado em `scripts/` -- prova que o
   critério pega caminho de máquina de verdade, não só o texto que o
   descreve no próprio script.
6. O critério de screenshots (`--only screenshots`) mede CONTEÚDO, não data
   de commit: sobrescrever um PNG versionado citado no README com bytes
   aleatórios (sem tocar em `src/` nem commitar nada) deixa o critério
   vermelho citando o arquivo -- prova que sabotar um screenshot já
   publicado é pego mesmo sem qualquer sinal de data (achado 13/12: a
   versão anterior só comparava se o commit de `src/` era mais recente que
   o de `docs/screenshots/`, então alterar o PNG direto *atualizava* essa
   data e escapava da verificação).

Uso: python3 scripts/eval_pre_publicacao.py
"""
from __future__ import annotations

import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path

PROJ = Path(__file__).resolve().parent.parent
SCRIPT = PROJ / "scripts" / "pre-publicacao.sh"
FAKE_IBAN = "ZZ99FAKEFAKEFAKE01"

results: list[tuple[str, bool, str]] = []


def check(name: str, ok: bool, detail: str = "") -> None:
    results.append((name, ok, detail))
    status = "OK" if ok else "FALHOU"
    print(f"[{status}] {name}" + (f" -- {detail}" if detail else ""))


def run_script(env_extra: dict[str, str] | None = None, args: list[str] | None = None):
    import os

    env = os.environ.copy()
    if env_extra:
        env.update(env_extra)
    proc = subprocess.run(
        ["bash", str(SCRIPT), *(args or [])],
        cwd=PROJ,
        capture_output=True,
        text=True,
        env=env,
        timeout=180,
    )
    return proc


def main() -> int:
    # 1. script real, sem --only, contra o projeto de verdade: 6/6 verde.
    proc = run_script()
    ok = proc.returncode == 0 and "Resumo: 6/6 critérios OK" in proc.stdout
    check(
        "pre-publicacao.sh verde (6/6) no estado atual do projeto real",
        ok,
        "" if ok else (proc.stdout[-600:] + proc.stderr[-300:]),
    )

    # repo git isolado em /tmp, nunca o repositório real.
    with tempfile.TemporaryDirectory(prefix="eval-pre-publicacao-") as tmp:
        tmp_path = Path(tmp)
        src = tmp_path / "src"
        src.mkdir()
        (src / "notas.txt").write_text("notas de projeto, nada sensível aqui.\n")

        def git(*args: str) -> None:
            subprocess.run(
                ["git", "-c", "user.email=eval@example.com", "-c", "user.name=Eval", *args],
                cwd=tmp_path,
                check=True,
                capture_output=True,
            )

        git("init", "-q")
        git("add", "-A")
        git("commit", "-q", "-m", "commit limpo, sem segredo")

        env = {"PRE_PUB_REPO_ROOT": str(tmp_path), "PRE_PUB_SUBDIR": "."}

        # 2. histórico limpo -> scan de segredos verde.
        proc_clean = run_script(env_extra=env, args=["--only", "segredos"])
        ok = proc_clean.returncode == 0
        check(
            "scan de segredos verde num histórico limpo (sem falso positivo)",
            ok,
            "" if ok else proc_clean.stdout,
        )

        # 3. planta IBAN falso e commita -> scan de segredos vira vermelho.
        (src / "config-exemplo.txt").write_text(f"conta de teste: {FAKE_IBAN}\n")
        git("add", "-A")
        git("commit", "-q", "-m", "chore: arquivo plantado com IBAN falso (eval)")

        proc_dirty = run_script(env_extra=env, args=["--only", "segredos"])
        ok = proc_dirty.returncode != 0 and FAKE_IBAN in proc_dirty.stdout
        check(
            f"arquivo plantado com IBAN falso ({FAKE_IBAN}) deixa o scan vermelho",
            ok,
            "" if ok else (proc_dirty.stdout[-600:] + proc_dirty.stderr[-300:]),
        )

    # 4. nunca cria repo nem dá push.
    code = SCRIPT.read_text(encoding="utf-8")
    forbidden = re.findall(r"git\s+push|git\s+remote\s+add|gh\s+repo\s+create", code)
    check("script nunca chama git push/remote add/gh repo create", not forbidden, f"achados={forbidden}" if forbidden else "")

    # 5a. critério novo (`--only caminho`) limpo contra o projeto real.
    proc_caminho_limpo = run_script(args=["--only", "caminho"])
    ok = proc_caminho_limpo.returncode == 0
    check(
        "critério de caminho absoluto verde no projeto real",
        ok,
        "" if ok else proc_caminho_limpo.stdout,
    )

    # 5b. planta um arquivo com caminho absoluto em scripts/ (temporário,
    # removido no finally) e confirma que o mesmo critério vira vermelho.
    plantado = SCRIPT.parent / "__eval_caminho_absoluto_plantado__.mjs"
    try:
        plantado.write_text(
            "// eval_pre_publicacao.py: arquivo plantado de propósito\n"
            "const X = '/home/usuario-fictício-eval/segredo';\n",
            encoding="utf-8",
        )
        proc_caminho_sujo = run_script(args=["--only", "caminho"])
        ok = proc_caminho_sujo.returncode != 0 and plantado.name in proc_caminho_sujo.stdout
        check(
            "arquivo plantado com /home/ fictício deixa o critério de caminho vermelho",
            ok,
            "" if ok else (proc_caminho_sujo.stdout[-600:] + proc_caminho_sujo.stderr[-300:]),
        )
    finally:
        plantado.unlink(missing_ok=True)

    # 6. sabota um screenshot JÁ versionado (sobrescreve com bytes
    # aleatórios, sem tocar em src/ nem commitar) e confirma que o
    # critério de conteúdo vira vermelho -- não só quando src/ "parece"
    # mais novo que docs/screenshots/ por data de commit.
    alvo = PROJ / "docs" / "screenshots" / "desktop-corrigido.png"
    original = alvo.read_bytes()
    try:
        alvo.write_bytes(os.urandom(500))
        proc_sabotagem = run_script(args=["--only", "screenshots"])
        ok = proc_sabotagem.returncode != 0 and alvo.name in proc_sabotagem.stdout
        check(
            "screenshot versionado sabotado (bytes aleatórios, sem mexer em src/) deixa o critério vermelho",
            ok,
            "" if ok else (proc_sabotagem.stdout[-600:] + proc_sabotagem.stderr[-300:]),
        )
    finally:
        alvo.write_bytes(original)

    total = len(results)
    passed = sum(1 for _, ok, _ in results if ok)
    print(f"\nSCORE: {passed}/{total}")
    return 0 if passed == total else 1


if __name__ == "__main__":
    sys.exit(main())
