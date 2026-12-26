#!/usr/bin/env python3
"""Eval: uso real da biblioteca ng-m3 (não só tokens CSS copiados).

Critérios (definidos antes de implementar, Protocolo Gerador-Avaliador):
1. `ng-m3` é dependência real do registro npm (não um link local/stub) —
   resolvida via `registry.npmjs.org` no `package-lock.json` e instalada.
2. `app.html` usa >= 5 seletores `iu-*` distintos (grep real).
3. `ng test` roda e passa (suíte inteira, não só os testes alterados).
4. `ng build` (produção) roda e passa.
5. Screenshots de portfólio (360px x2 + desktop) existem e batem POR
   CONTEÚDO com a tela atual (regenerados pelo próprio eval numa pasta
   temporária e comparados pixel a pixel contra o commitado, tolerando
   jitter de rasterização) -- não por data do arquivo.
6. Scan de acessibilidade real (axe-core via Playwright, reusando o Chromium
   já instalado no checkout do ng-m3) contra a página vazia (onde vive o
   iu-list) e com dados importados — zero violações
   wcag2a/wcag2aa/wcag21a/wcag21aa somando as duas.
7. Nenhum dado real (não fictício) de finanças aparece nos arquivos
   versionados deste projeto.

Uso: python3 scripts/eval_usa_ng_m3_de_verdade.py
"""
from __future__ import annotations

import json
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

from ng_m3_root import resolver_ng_m3_root  # noqa: E402
SECRET_PATTERN = re.compile(
    r"senha\s*[:=]|password\s*[:=]|secret\s*[:=]|api[_-]?key\s*[:=]"
    r"|BEGIN (RSA|OPENSSH|PRIVATE) KEY|AKIA[0-9A-Z]{16}"
    r"|[A-Za-z0-9._%+-]+@gmail\.com|[0-9]{3}\.[0-9]{3}\.[0-9]{3}-[0-9]{2}",
    re.IGNORECASE,
)

results: list[tuple[str, bool, str]] = []
pulados = 0


def record(name: str, ok: bool, detail: str = "") -> None:
    results.append((name, ok, detail))
    status = "OK" if ok else "FALHOU"
    print(f"[{status}] {name}" + (f" — {detail}" if detail else ""))


def check_dependencia_real() -> None:
    pkg = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))
    dep = pkg.get("dependencies", {}).get("ng-m3", "")
    eh_semver_registro = bool(dep) and not dep.startswith("file:") and not dep.startswith("link:")
    lock = json.loads((ROOT / "package-lock.json").read_text(encoding="utf-8"))
    resolved = lock.get("packages", {}).get("node_modules/ng-m3", {}).get("resolved", "")
    eh_registro_npm = resolved.startswith("https://registry.npmjs.org/ng-m3/")
    instalado = (ROOT / "node_modules/ng-m3/package.json").exists()
    record(
        "ng-m3 é dependência real do registro npm (não vendor/tarball local)",
        eh_semver_registro and eh_registro_npm and instalado,
        f"package.json={dep!r} lock_resolved={resolved!r} node_modules_instalado={instalado}",
    )


def check_componentes_grep() -> None:
    # Todos os .html de src/app, não só app.html -- componentes como
    # painel-resumo/, resumo-impressao/ e resumo-mes-categoria/ também usam
    # ng-m3, e contar só a raiz subestimaria (ou um dia zeraria) o uso real.
    seletores: set[str] = set()
    for caminho in sorted((ROOT / "src/app").rglob("*.html")):
        seletores |= set(re.findall(r"<(iu-[a-z-]+)", caminho.read_text(encoding="utf-8")))
    record(
        ">= 5 componentes ng-m3 distintos em uso (grep de <iu-*, todo src/app)",
        len(seletores) >= 5,
        f"seletores={sorted(seletores)}",
    )


def run(cmd: list[str], cwd: Path = ROOT, timeout: int = 180) -> subprocess.CompletedProcess:
    return subprocess.run(cmd, cwd=cwd, capture_output=True, text=True, timeout=timeout)


ANSI_PATTERN = re.compile(r"\x1b\[[0-9;]*m")


def check_testes() -> None:
    proc = run(["npx", "ng", "test", "--watch=false"], timeout=180)
    saida = ANSI_PATTERN.sub("", proc.stdout + proc.stderr)
    m = re.search(r"Tests\s+(\d+) passed \((\d+)\)", saida)
    resumo = m.group(0) if m else "resumo não encontrado"
    record("`ng test` passa (suíte inteira)", proc.returncode == 0, resumo)


def check_build() -> None:
    proc = run(["npx", "ng", "build"], timeout=240)
    record("`ng build` (produção) passa", proc.returncode == 0, f"exit={proc.returncode}")


NOME_CRITERIO_SCREENSHOTS = "screenshots 360px/desktop existem e batem com a tela atual (por conteúdo)"

ARQUIVOS_SCREENSHOTS = [
    "docs/screenshots/mobile-360-importado.png",
    "docs/screenshots/mobile-360-regras.png",
    "docs/screenshots/desktop-corrigido.png",
]


def check_screenshots() -> None:
    global pulados
    # mtime do arquivo não prova nada (regenerar sem mudar nada já muda a
    # data; um PNG sabotado manualmente pode ficar com data antiga e passar
    # despercebido). O que importa é o CONTEÚDO: regenera as capturas numa
    # pasta temporária (zero-serving, mata o `ng serve` ao final) e compara
    # pixel a pixel contra o que está commitado (scripts/screenshot_diff.py,
    # tolera jitter de rasterização de fonte).
    if not os.environ.get("PW_PLAYWRIGHT"):
        try:
            ng_m3 = resolver_ng_m3_root(ROOT)
        except RuntimeError as exc:
            record(NOME_CRITERIO_SCREENSHOTS, False, str(exc))
            return
        if ng_m3 is None:
            pulados += 1
            print(
                "[PULADO] "
                + NOME_CRITERIO_SCREENSHOTS
                + " — ng-m3 não encontrado para emprestar o Playwright (EVALS_PERMITIR_PULO=1)"
            )
            return

    faltando = [rel for rel in ARQUIVOS_SCREENSHOTS if not (ROOT / rel).exists()]
    if faltando:
        record(NOME_CRITERIO_SCREENSHOTS, False, f"faltando no git: {faltando}")
        return

    with tempfile.TemporaryDirectory(prefix="eval-ng-m3-screenshots-") as tmp:
        env = {**os.environ, "SCREENSHOTS_OUT_DIR": tmp}
        try:
            proc = subprocess.run(
                ["node", "scripts/capture-screenshots.mjs"],
                cwd=ROOT,
                capture_output=True,
                text=True,
                timeout=150,
                env=env,
            )
        except subprocess.TimeoutExpired:
            record(NOME_CRITERIO_SCREENSHOTS, False, "regeneração via capture-screenshots.mjs expirou (150s)")
            return
        saida = (proc.stdout + proc.stderr).strip()
        if proc.returncode != 0:
            record(NOME_CRITERIO_SCREENSHOTS, False, f"regeneração falhou (exit={proc.returncode}): {saida[-500:]}")
            return

        diferentes = []
        for rel in ARQUIVOS_SCREENSHOTS:
            base = Path(rel).name
            regenerado = Path(tmp) / base
            if not regenerado.exists():
                diferentes.append(f"{base} (não regenerado: {saida[-200:]})")
                continue
            diff = subprocess.run(
                [sys.executable, str(ROOT / "scripts" / "screenshot_diff.py"), str(ROOT / rel), str(regenerado)],
                capture_output=True,
                text=True,
                timeout=30,
            )
            if diff.returncode != 0:
                diferentes.append(f"{base}: {diff.stdout.strip()}")
        record(
            NOME_CRITERIO_SCREENSHOTS,
            len(diferentes) == 0,
            "equivalentes por conteúdo" if not diferentes else f"diferentes: {diferentes}",
        )


def check_a11y() -> None:
    global pulados
    try:
        ng_m3 = resolver_ng_m3_root(ROOT)
    except RuntimeError as exc:
        record("axe-core: 0 violações WCAG2A/AA", False, str(exc))
        return
    if ng_m3 is None:
        pulados += 1
        print("[PULADO] axe-core: 0 violações WCAG2A/AA — ng-m3 não encontrado (EVALS_PERMITIR_PULO=1)")
        return

    script = r"""
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import os from 'node:os';
import path from 'node:path';
import { readdirSync } from 'node:fs';

const require = createRequire(import.meta.url);
const root = process.argv[2];
const NG_M3 = process.argv[3];
// Dentro da bateria usa o servidor compartilhado; sozinho, sobe e derruba o próprio.
const compartilhada = Number(process.env.EVALS_SHARED_SERVER_PORT ?? 0);
const port = compartilhada || 4357;
const url = `http://localhost:${port}`;

function waitForServer(target, tentativas = 60) {
  return new Promise((resolve, reject) => {
    const tentar = async (restantes) => {
      try {
        const r = await fetch(target);
        if (r.ok) return resolve();
      } catch {}
      if (restantes <= 0) return reject(new Error('timeout'));
      await delay(1000);
      tentar(restantes - 1);
    };
    tentar(tentativas);
  });
}

const servidor = compartilhada
  ? null
  : spawn('npx', ['ng', 'serve', '--port', String(port), '--no-live-reload', '--no-hmr'], { cwd: root, detached: true, stdio: 'ignore' });

try {
  await waitForServer(url);
  const { chromium } = require(require.resolve('@playwright/test', { paths: [NG_M3] }));
  const { AxeBuilder } = require(require.resolve('@axe-core/playwright', { paths: [NG_M3] }));
  const pwCache = path.join(os.homedir(), '.cache', 'ms-playwright');
  const dir = readdirSync(pwCache).filter(d => d.startsWith('chromium-') && !d.includes('headless')).sort().pop();
  const executablePath = path.join(pwCache, dir, 'chrome-linux64', 'chrome');
  const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });
  const context = await browser.newContext({ locale: 'pt-BR', viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  // painel "Como usar" abre na 1a visita e intercepta os cliques; a11y dele é do e2e-ajuda-atalhos
  await page.addInitScript(() => { localStorage.setItem('categorizador-transacoes:ajuda-vista', '1'); });
  await page.goto(url);
  const tags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];
  // O iu-list vive hoje no guia "Como funciona" do estado vazio (o gráfico
  // substituiu a lista de totais), então o scan cobre as DUAS
  // telas: vazia (com iu-list-item) e com dados importados.
  await page.waitForSelector('iu-list-item');
  const vazio = await new AxeBuilder({ page }).withTags(tags).analyze();
  await page.setInputFiles('[data-testid="input-csv"]', path.join(root, 'public', 'dados-exemplo.csv'));
  // tela de conferência antes da tabela de transações
  await page.waitForSelector('[data-testid="painel-conferencia"]');
  await page.click('[data-testid="botao-confirmar-importacao"]');
  await page.waitForSelector('.painel-tabela table');
  await page.click('[data-testid="painel-grafico-categorias"] summary');
  await page.waitForSelector('[data-testid="tabela-resumo-mes-categoria"]', { state: 'visible' });
  const carregado = await new AxeBuilder({ page }).withTags(tags).analyze();
  const violacoes = [...vazio.violations, ...carregado.violations];
  console.log(JSON.stringify({ violacoes: violacoes.length, ids: violacoes.map(v => v.id) }));
  await browser.close();
} finally {
  if (servidor) {
    try { process.kill(-servidor.pid, 'SIGKILL'); } catch { servidor.kill('SIGKILL'); }
    spawn('bash', ['-c', `fuser -k ${port}/tcp 2>/dev/null || true`], { stdio: 'ignore' });
  }
}
"""
    tmp = Path("/tmp/eval_usa_ng_m3_axe_check.mjs")
    tmp.write_text(script, encoding="utf-8")
    try:
        proc = subprocess.run(
            ["node", str(tmp), str(ROOT), str(ng_m3)],
            capture_output=True,
            text=True,
            timeout=120,
        )
        saida = proc.stdout.strip().splitlines()
        linha_json = next((l for l in reversed(saida) if l.startswith("{")), None)
        if proc.returncode != 0 or not linha_json:
            record("axe-core: 0 violações WCAG2A/AA", False, (proc.stdout + proc.stderr)[-500:])
            return
        dados = json.loads(linha_json)
        record(
            "axe-core: 0 violações WCAG2A/AA",
            dados["violacoes"] == 0,
            f"violacoes={dados['violacoes']} ids={dados['ids']}",
        )
    finally:
        tmp.unlink(missing_ok=True)


def check_sem_dado_real() -> None:
    alvo = [
        ROOT / "README.md",
        ROOT / "README.en.md",
        ROOT / "src",
        ROOT / "public",
        ROOT / "scripts",
    ]
    ocorrencias = []
    for base in alvo:
        for caminho in (base.rglob("*") if base.is_dir() else [base]):
            if not caminho.is_file() or caminho.suffix not in {".ts", ".html", ".css", ".md", ".csv"}:
                continue
            texto = caminho.read_text(encoding="utf-8", errors="ignore")
            if SECRET_PATTERN.search(texto):
                ocorrencias.append(str(caminho.relative_to(ROOT)))
    record("grep segredo/dado real == 0 ocorrências", len(ocorrencias) == 0, str(ocorrencias))


def main() -> int:
    check_dependencia_real()
    check_componentes_grep()
    check_testes()
    check_build()
    check_screenshots()
    check_a11y()
    check_sem_dado_real()

    total = len(results)
    ok = sum(1 for _, passou, _ in results if passou)
    sufixo = f" ({pulados} pulado(s))" if pulados else ""
    print(f"\nScore: {ok}/{total}{sufixo}")
    return 0 if ok == total else 1


if __name__ == "__main__":
    sys.exit(main())
