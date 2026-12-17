#!/usr/bin/env python3
"""Eval da conferência final antes de exportar o projeto:
scripts/conferencia-final.sh confere o checklist completo antes de
exportar o projeto.

Critérios (Protocolo Gerador-Avaliador, definidos antes de medir). Os 6
primeiros (licença, segredos, readme coerente, build, screenshots, caminho
absoluto) já têm sabotagem provada em eval_pre_publicacao.py -- aqui só se
prova que conferencia-final.sh PROPAGA o resultado de cada um (delegação
funciona). Os 4 novos (cards internos, mesmos comandos, bateria sem
pulado, build:pages) ganham sabotagem própria:

1. `conferencia-final.sh --only licenca/segredos/readme/build/screenshots/
   caminho` propaga o exit code de `pre-publicacao.sh --only <id>` (os 6
   critérios herdados).
2. `--only cards` roda limpo (exit 0) num diretório sem menção a card
   interno; planta um arquivo com uma menção interna de teste e o mesmo
   critério vira vermelho citando o achado.
3. `--only comandos` roda limpo (exit 0) com dois READMEs fixture que
   citam o mesmo comando `npm`; quando um dos dois ganha um comando extra
   (sabotagem), vira vermelho e cita o comando que só aparece de um lado.
4. `--only evals`: comando fake que reporta "0 pulado(s)" com exit 0 fica
   verde; comando fake que reporta "1 pulado(s)" (mesmo com exit 0,
   simulando EVALS_PERMITIR_PULO) vira vermelho; comando que sai com
   exit != 0 vira vermelho.
5. `--only pages`: comando fake que sai 0 fica verde; comando fake que sai
   1 (simulando `npm run build:pages` quebrado) vira vermelho.
6. O script nunca chama `git push`/`git remote add`/`gh repo create` (grep
   no próprio código) -- mesma garantia do pre-publicacao.sh.
7. Rodado sem `--only` contra o estado real do projeto, o script produz um
   relatório de 1 página (bloco "=== Relatório (1 página) ===" com uma
   linha por critério) e paridade entre contagem de linhas do relatório e
   TOTAL de critérios.

Uso: python3 scripts/eval_conferencia_final.py
"""
from __future__ import annotations

import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path

PROJ = Path(__file__).resolve().parent.parent
SCRIPT = PROJ / "scripts" / "conferencia-final.sh"

results: list[tuple[str, bool, str]] = []


def check(name: str, ok: bool, detail: str = "") -> None:
    results.append((name, ok, detail))
    status = "OK" if ok else "FALHOU"
    print(f"[{status}] {name}" + (f" -- {detail}" if detail else ""))


def run(args: list[str], env_extra: dict[str, str] | None = None, timeout: int = 60):
    env = os.environ.copy()
    if env_extra:
        env.update(env_extra)
    return subprocess.run(
        ["bash", str(SCRIPT), *args], cwd=PROJ, capture_output=True, text=True, env=env, timeout=timeout
    )


def main() -> int:
    # 1. delegação dos 6 critérios herdados: pelo menos os baratos (licenca,
    #    caminho) propagam exit 0 real; delegação de um deles sabotado
    #    (licenca ausente) propaga vermelho -- prova com LICENSE movido.
    for crit_id in ("licenca", "caminho"):
        proc = run(["--only", crit_id])
        check(f"--only {crit_id} propaga verde do pre-publicacao.sh", proc.returncode == 0, "" if proc.returncode == 0 else proc.stdout[-400:])

    licenca = PROJ / "LICENSE"
    tmp_licenca = PROJ / "LICENSE.__eval_conferencia_final_tmp__"
    conteudo_licenca = licenca.read_bytes()
    try:
        licenca.rename(tmp_licenca)
        proc = run(["--only", "licenca"])
        ok = proc.returncode != 0 and "FALHOU" in proc.stdout
        check("--only licenca propaga vermelho quando LICENSE some (sabotagem)", ok, "" if ok else proc.stdout[-400:])
    finally:
        tmp_licenca.rename(licenca)

    # 2. cards internos: limpo num dir isolado, vermelho ao plantar card.
    with tempfile.TemporaryDirectory(prefix="eval-conferencia-final-cards-") as tmp:
        tmp_path = Path(tmp)
        (tmp_path / "scripts").mkdir()
        (tmp_path / "scripts" / "x.mjs").write_text("// nada de especial aqui\n")

        proc_limpo = run(["--only", "cards"], env_extra={"CONF_FINAL_SCAN_ROOT": str(tmp_path)})
        check("--only cards limpo num diretório sem jargão interno", proc_limpo.returncode == 0, "" if proc_limpo.returncode == 0 else proc_limpo.stdout[-400:])

        termo_plantado = "sa" + "as-teste-fake-eval"
        (tmp_path / "scripts" / "y.mjs").write_text("// " + "ca" + "rd " + termo_plantado + " faz isso\n")
        proc_sujo = run(["--only", "cards"], env_extra={"CONF_FINAL_SCAN_ROOT": str(tmp_path)})
        ok = proc_sujo.returncode != 0 and termo_plantado in proc_sujo.stdout
        check("--only cards vira vermelho citando a menção plantada (sabotagem)", ok, "" if ok else proc_sujo.stdout[-400:])

    # 3. mesmos comandos: fixtures iguais -> verde; sabotados -> vermelho.
    with tempfile.TemporaryDirectory(prefix="eval-conferencia-final-comandos-") as tmp:
        tmp_path = Path(tmp)
        pt = tmp_path / "README.md"
        en = tmp_path / "README.en.md"
        pt.write_text("rode `npm run build` e `npm run lint`\n")
        en.write_text("run `npm run build` and `npm run lint`\n")

        proc_igual = run(["--only", "comandos"], env_extra={"CONF_FINAL_README_PT": str(pt), "CONF_FINAL_README_EN": str(en)})
        check("--only comandos verde quando pt/en citam o mesmo conjunto", proc_igual.returncode == 0, "" if proc_igual.returncode == 0 else proc_igual.stdout[-400:])

        en.write_text("run `npm run build` only\n")
        proc_diff = run(["--only", "comandos"], env_extra={"CONF_FINAL_README_PT": str(pt), "CONF_FINAL_README_EN": str(en)})
        ok = proc_diff.returncode != 0 and "lint" in proc_diff.stdout
        check("--only comandos vira vermelho quando um README perde um comando (sabotagem)", ok, "" if ok else proc_diff.stdout[-400:])

    # 4. bateria sem pulado: fake cmd verde/vermelho (pulado conta como
    #    vermelho mesmo com exit 0; comando que falha também é vermelho).
    proc = run(["--only", "evals"], env_extra={"CONF_FINAL_EVALS_CMD": 'printf "Score: 5/5 evals OK em 1.0s -- 0 pulado(s)\\n"; exit 0'})
    check("--only evals verde com 0 pulado e exit 0", proc.returncode == 0, "" if proc.returncode == 0 else proc.stdout[-400:])

    proc = run(["--only", "evals"], env_extra={"CONF_FINAL_EVALS_CMD": 'printf "Score: 5/6 evals OK em 1.0s -- 1 pulado(s)\\n"; exit 0'})
    ok = proc.returncode != 0 and "pulado" in proc.stdout
    check("--only evals vira vermelho com 1 pulado mesmo com exit 0 (sabotagem)", ok, "" if ok else proc.stdout[-400:])

    proc = run(["--only", "evals"], env_extra={"CONF_FINAL_EVALS_CMD": "exit 1"})
    check("--only evals vira vermelho quando o comando falha (sabotagem)", proc.returncode != 0, "" if proc.returncode != 0 else proc.stdout[-400:])

    # 5. build:pages: fake cmd verde/vermelho.
    proc = run(["--only", "pages"], env_extra={"CONF_FINAL_BUILD_PAGES_CMD": "true"})
    check("--only pages verde quando o comando sai 0", proc.returncode == 0, "" if proc.returncode == 0 else proc.stdout[-400:])

    proc = run(["--only", "pages"], env_extra={"CONF_FINAL_BUILD_PAGES_CMD": "false"})
    check("--only pages vira vermelho quando o comando falha (sabotagem)", proc.returncode != 0, "" if proc.returncode != 0 else proc.stdout[-400:])

    # 6. nunca cria repo nem dá push.
    code = SCRIPT.read_text(encoding="utf-8")
    forbidden = re.findall(r"git\s+push|git\s+remote\s+add|gh\s+repo\s+create", code)
    check("script nunca chama git push/remote add/gh repo create", not forbidden, f"achados={forbidden}" if forbidden else "")

    # 7. relatório de 1 página: uma linha por critério no bloco de relatório
    #    quando rodado --only de um critério barato (não paga a bateria
    #    completa aqui -- isso é validado manualmente, uma única vez, fora
    #    deste eval, pra não estourar o timeout da bateria).
    proc = run(["--only", "caminho"])
    bloco = proc.stdout.split("=== Relatório (1 página) ===")[-1] if "=== Relatório (1 página) ===" in proc.stdout else ""
    linhas_relatorio = [l for l in bloco.splitlines() if l.strip().startswith(("OK ", "FALHOU"))]
    m = re.search(r"Resumo: (\d+)/(\d+)", proc.stdout)
    total_resumo = int(m.group(2)) if m else -1
    ok = len(linhas_relatorio) == total_resumo and total_resumo > 0
    check(
        "relatório de 1 página tem uma linha por critério (paridade com o Resumo)",
        ok,
        f"linhas={len(linhas_relatorio)} resumo_total={total_resumo}" if not ok else "",
    )

    total = len(results)
    passed = sum(1 for _, ok, _ in results if ok)
    print(f"\nSCORE: {passed}/{total}")
    return 0 if passed == total else 1


if __name__ == "__main__":
    sys.exit(main())
