#!/usr/bin/env python3
"""Eval: o reaproveitamento de resultados da bateria (comando-com-cache.mjs).

Reaproveitar um resultado só é seguro se ele deixar de valer quando o código
muda. Aqui um projeto de mentira, em pasta temporária, conta quantas vezes
cada comando rodou de verdade. Critérios:
1. Lint, testes, build e prints repetidos com tudo igual rodam uma vez só, e
   `npm test` conta como `npx ng test`.
2. Mudar, criar ou apagar um arquivo de código, ou mudar uma variável que
   entra no resultado, faz rodar de novo.
3. Falha volta sempre como falha, com a saída dela, e deixa de valer quando o
   código muda.
4. O `dist` alterado ou apagado volta igual ao que o build gerou; os prints
   são entregues na pasta pedida por cada um.
5. Dois pedidos iguais ao mesmo tempo rodam uma vez só.
6. Um teste de navegador que não pede prints roda sempre.
7. Outra pasta com o mesmo código só aproveita lint e testes se os pacotes
   instalados forem os mesmos, e o build do projeto nunca serve a uma cópia.
8. Fora da lista de comandos conhecidos, nada é reaproveitado.

Uso: python3 scripts/eval_reaproveitamento_da_bateria.py
"""
from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

SCRIPTS = Path(__file__).resolve().parent
resultados: list[bool] = []


def check(nome: str, ok: bool, detalhe: str = "") -> None:
    resultados.append(ok)
    print(f"[{'OK' if ok else 'FALHOU'}] {nome}" + (f" -- {detalhe}" if detalhe and not ok else ""))


with tempfile.TemporaryDirectory(prefix="eval-reaproveitamento-") as tmp:
    proj, contas = Path(tmp) / "projeto", Path(tmp) / "contas"
    for pasta in (proj / "src", proj / "scripts", proj / "node_modules" / ".bin", contas):
        pasta.mkdir(parents=True)
    (proj / "src" / "a.ts").write_text("um")
    (proj / "package.json").write_text(json.dumps({"scripts": {
        "lint": f"echo x >> {contas}/lint",
        "test": "ng test",
        "build": "ng build",
        "outro": f"echo x >> {contas}/outro",
    }}))
    ng = proj / "node_modules" / ".bin" / "ng"
    ng.write_text(f"""#!/bin/sh
echo x >> {contas}/$1
if [ "$1" = build ]; then mkdir -p dist/categorizador-transacoes; cat src/* > dist/categorizador-transacoes/app.js; fi
if grep -q quebrado src/*; then echo quebrou; exit 1; fi
if [ "$1" = test ]; then sleep 0.5; echo "1 passed"; fi
""")
    ng.chmod(0o755)
    for nome in ("capture-screenshots", "e2e-ajuda-atalhos"):
        (proj / "scripts" / f"{nome}.mjs").write_text(
            "import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';\n"
            f"appendFileSync('{contas}/{nome}', 'x\\n');\n"
            "if (process.env.SCREENSHOTS_OUT_DIR) writeFileSync(`${process.env.SCREENSHOTS_OUT_DIR}/tela.png`, readFileSync('src/a.ts'));\n"
        )

    shutil.copy2(SCRIPTS / "comando-com-cache.mjs", proj / "scripts")
    ativar = "const { ativarCache } = await import(process.argv[1]); console.log(ativarCache().env.PATH);"
    limpo = {k: v for k, v in os.environ.items() if k not in ("SCREENSHOTS_OUT_DIR", "SCREENSHOTS_IDIOMA")}
    # Dentro da bateria o PATH já tem os atalhos dela; sem tirá-los, seriam eles que responderiam aqui.
    limpo["PATH"] = os.pathsep.join(p for p in limpo["PATH"].split(os.pathsep) if "evals-cache-" not in p)
    caminho = subprocess.run(
        ["node", "--input-type=module", "-e", ativar, (proj / "scripts" / "comando-com-cache.mjs").as_uri()],
        capture_output=True, text=True, check=True, env=limpo,
    ).stdout.strip()
    pasta_cache = Path(caminho.split(os.pathsep)[0])
    env = {**limpo, "PATH": caminho}

    def abrir(comando: str, pasta: Path = proj, **extra: str) -> subprocess.Popen:
        return subprocess.Popen(comando.split(), cwd=pasta, env={**env, **extra}, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)

    def rodar(comando: str, pasta: Path = proj, **extra: str) -> tuple[int, str]:
        p = abrir(comando, pasta, **extra)
        saida, _ = p.communicate(timeout=60)
        return p.returncode, saida

    def vezes(nome: str) -> int:
        arquivo = contas / nome
        return len(arquivo.read_text().splitlines()) if arquivo.exists() else 0

    try:
        dist = proj / "dist" / "categorizador-transacoes" / "app.js"

        saidas = [rodar(c) for c in ("npm test", "npx ng test --watch=false", "npm test -- --watch=false")]
        check("testes repetidos rodam uma vez, com a mesma saída", vezes("test") == 1 and all(c == 0 and "1 passed" in s for c, s in saidas), f"{vezes('test')} {saidas}")
        rodar("npm run lint"), rodar("npm run lint")
        check("lint repetido roda uma vez", vezes("lint") == 1, str(vezes("lint")))
        rodar("npm run build"), rodar("npx ng build")
        check("build repetido roda uma vez", vezes("build") == 1 and dist.read_text() == "um", str(vezes("build")))

        dist.write_text("adulterado")
        rodar("npm run build")
        adulterado = dist.read_text()
        dist.unlink()
        rodar("npm run build")
        check("dist adulterado ou apagado volta igual ao gerado", adulterado == "um" and dist.read_text() == "um" and vezes("build") == 1, adulterado)

        (proj / "src" / "a.ts").write_text("dois")
        rodar("npm test"), rodar("npm run build"), rodar("npm run lint")
        check("código mudou: lint, testes e build rodam de novo", (vezes("lint"), vezes("test"), vezes("build")) == (2, 2, 2) and dist.read_text() == "dois", f"{vezes('lint')} {vezes('test')} {vezes('build')}")
        (proj / "src" / "b.ts").write_text("novo")
        rodar("npm test")
        criado = vezes("test")
        (proj / "src" / "b.ts").rename(proj / "src" / "c.ts")
        rodar("npm test")
        check("arquivo criado ou renomeado: testes rodam de novo", (criado, vezes("test")) == (3, 4), f"{criado} {vezes('test')}")
        rodar("npm test", CI="1")
        check("variável que entra no resultado mudou: testes rodam de novo", vezes("test") == 5, str(vezes("test")))

        (proj / "src" / "a.ts").write_text("quebrado")
        falhas = [rodar("npm test"), rodar("npm test")]
        check("falha volta como falha, com a mesma saída", vezes("test") == 6 and all(c == 1 and "quebrou" in s for c, s in falhas), f"{vezes('test')} {falhas}")

        (proj / "src" / "a.ts").write_text("tres")
        juntos = [abrir("npm test") for _ in range(3)]
        codigos = [p.communicate(timeout=60) and p.returncode for p in juntos]
        check("código consertado: três pedidos ao mesmo tempo rodam uma vez e passam", vezes("test") == 7 and codigos == [0, 0, 0], f"{vezes('test')} {codigos}")

        captura = "node scripts/capture-screenshots.mjs"
        for pasta in ("p1", "p2"):
            rodar(captura, SCREENSHOTS_OUT_DIR=str(Path(tmp) / pasta))
        entregues = [(Path(tmp) / p / "tela.png").read_text() for p in ("p1", "p2")]
        check("prints repetidos rodam uma vez e chegam nas duas pastas", vezes("capture-screenshots") == 1 and entregues == ["tres", "tres"], f"{vezes('capture-screenshots')} {entregues}")
        (proj / "src" / "a.ts").write_text("quatro")
        rodar(captura, SCREENSHOTS_OUT_DIR=str(Path(tmp) / "p1"))
        novo = (Path(tmp) / "p1" / "tela.png").read_text()
        check("código mudou: prints são gerados de novo", vezes("capture-screenshots") == 2 and novo == "quatro", f"{vezes('capture-screenshots')} {novo}")

        rodar("node scripts/e2e-ajuda-atalhos.mjs"), rodar("node scripts/e2e-ajuda-atalhos.mjs")
        check("teste de navegador que não pede prints roda sempre", vezes("e2e-ajuda-atalhos") == 2, str(vezes("e2e-ajuda-atalhos")))

        def instalar(pasta: Path, pacotes: str) -> None:
            (pasta / "node_modules" / ".package-lock.json").write_text(pacotes)

        copias = [Path(tmp) / n for n in ("copia1", "copia2", "copia3")]
        for copia, pacotes in zip(copias, ("a", "a", "b")):
            shutil.copytree(proj, copia, ignore=shutil.ignore_patterns("dist"))
            instalar(copia, pacotes)
        instalar(proj, "a")
        base = [vezes(c) for c in ("lint", "test", "build")]
        contagem = []
        for pasta in (proj, *copias):
            rodar("npm run lint", pasta), rodar("npm test", pasta), rodar("npm run build", pasta)
            contagem.append(tuple(vezes(c) - b for c, b in zip(("lint", "test", "build"), base)))
        dists = {(p / "dist" / "categorizador-transacoes" / "app.js").read_text() for p in (proj, *copias)}
        # Lint e testes: uma vez para os três com pacotes "a". Build: projeto, 1ª cópia (a 2ª aproveita) e 3ª cópia.
        check(
            "outra pasta aproveita lint e testes só com os mesmos pacotes, e o build só entre cópias",
            contagem == [(1, 1, 1), (1, 1, 2), (1, 1, 2), (2, 2, 3)] and len(dists) == 1, f"{contagem} {dists}",
        )
        instalar(proj, "b")
        (copias[2] / "src" / "a.ts").write_text("só na cópia")
        rodar("npm test"), rodar("npm test", copias[2])
        check("pacotes iguais e código diferente: os testes rodam de novo", vezes("test") - base[1] == 3, str(vezes("test") - base[1]))

        rodar("npm run outro"), rodar("npm run outro")
        check("comando fora da lista nunca é reaproveitado", vezes("outro") == 2, str(vezes("outro")))
    finally:
        subprocess.run(["rm", "-rf", str(pasta_cache)], check=False)

print(f"\nScore: {sum(resultados)}/{len(resultados)}")
sys.exit(0 if all(resultados) else 1)
