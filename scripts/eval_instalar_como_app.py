#!/usr/bin/env python3
"""Eval: app instalável (PWA) e funcionando sem rede depois da 1ª visita.

Critérios (Protocolo Gerador-Avaliador, definidos antes de medir):
1. `public/manifest.webmanifest` existe, é JSON válido, e tem os campos
   exigidos (name, short_name, start_url, scope, display=standalone,
   theme_color, background_color) + pelo menos um ícone 192 e um 512 com
   purpose "any" e pelo menos um ícone com purpose "maskable" -- todos os
   arquivos de ícone referenciados existem em disco.
2. `src/index.html` linka o manifesto e declara `theme-color` pros 2 temas
   (claro e escuro, via `media="(prefers-color-scheme: ...)"`).
3. `@angular/service-worker` é dependência declarada, `ngsw-config.json`
   existe e cobre o manifesto + o exemplo embutido (`dados-exemplo.csv` e `sample-data.csv`,
   necessário pra "Carregar dados de exemplo" funcionar offline), e
   `app.config.ts` liga `provideServiceWorker`.
4. `npm run build` sai com exit 0 e o dist/ gerado contém
   `ngsw.json`/`ngsw-worker.js`/`manifest.webmanifest` -- prova viva de que
   o service worker é emitido pelo build de produção.
5. `node scripts/e2e-instalar-offline.mjs` (carrega online, recarrega sob
   controle do service worker, CORTA A REDE de verdade e recarrega de
   novo, importa o exemplo e vê o resumo -- tudo offline) sai com exit 0 e
   100% dos passos verdes.
6. README (pt + en) documentam "Instalar como app"/"Install as an app".
7. `npm test` (vitest) sai com exit 0 -- 100% verde (cobre
   AtualizacaoService, o aviso de nova versão).

Uso: python3 scripts/eval_instalar_como_app.py
"""
from __future__ import annotations

import json
import re
import shutil
import subprocess
import sys
from pathlib import Path

PROJ = Path(__file__).resolve().parent.parent

from ng_m3_root import exigir_playwright_ou_pular  # noqa: E402

# Sem Playwright o passo 5 FALHA aqui (ou pula, só com EVALS_PERMITIR_PULO=1).
exigir_playwright_ou_pular(PROJ, __file__)

results: list[tuple[str, bool, str]] = []


def check(name: str, ok: bool, detail: str = "") -> None:
    results.append((name, ok, detail))
    status = "OK" if ok else "FALHOU"
    print(f"[{status}] {name}" + (f" -- {detail}" if detail else ""))


# 1. manifesto válido + ícones existem
manifest_path = PROJ / "public" / "manifest.webmanifest"
manifest_ok = False
detalhe_manifest = ""
if manifest_path.is_file():
    try:
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        campos_obrigatorios = ["name", "short_name", "start_url", "scope", "display", "theme_color", "background_color", "icons"]
        faltando = [c for c in campos_obrigatorios if c not in manifest]
        display_ok = manifest.get("display") == "standalone"
        icones = manifest.get("icons", [])
        icones_arquivos_ok = all((PROJ / "public" / i["src"]).is_file() for i in icones if "src" in i)
        tem_192_any = any(i.get("sizes") == "192x192" and i.get("purpose", "any") == "any" for i in icones)
        tem_512_any = any(i.get("sizes") == "512x512" and i.get("purpose", "any") == "any" for i in icones)
        tem_maskable = any(i.get("purpose") == "maskable" for i in icones)
        manifest_ok = not faltando and display_ok and icones_arquivos_ok and tem_192_any and tem_512_any and tem_maskable
        if not manifest_ok:
            detalhe_manifest = (
                f"faltando={faltando} display_ok={display_ok} icones_arquivos_ok={icones_arquivos_ok} "
                f"192_any={tem_192_any} 512_any={tem_512_any} maskable={tem_maskable}"
            )
    except json.JSONDecodeError as erro:
        detalhe_manifest = f"JSON inválido: {erro}"
else:
    detalhe_manifest = "public/manifest.webmanifest não existe"
check("manifesto válido (campos obrigatórios + ícones 192/512/maskable existem em disco)", manifest_ok, detalhe_manifest)

# 2. index.html linka manifesto + theme-color dos 2 temas
index_html = (PROJ / "src" / "index.html").read_text(encoding="utf-8")
index_ok = (
    'rel="manifest"' in index_html
    and 'media="(prefers-color-scheme: light)"' in index_html
    and 'media="(prefers-color-scheme: dark)"' in index_html
)
check("src/index.html linka o manifesto e declara theme-color pros 2 temas", index_ok)

# 3. service worker oficial do Angular configurado
pkg = json.loads((PROJ / "package.json").read_text(encoding="utf-8"))
tem_dependencia_sw = "@angular/service-worker" in pkg.get("dependencies", {})
ngsw_config_path = PROJ / "ngsw-config.json"
ngsw_config_ok = False
if ngsw_config_path.is_file():
    ngsw_config = json.loads(ngsw_config_path.read_text(encoding="utf-8"))
    arquivos_app = ngsw_config["assetGroups"][0]["resources"]["files"]
    ngsw_config_ok = "/manifest.webmanifest" in arquivos_app and {"/dados-exemplo.csv", "/sample-data.csv"} <= set(arquivos_app)
app_config_ts = (PROJ / "src" / "app" / "app.config.ts").read_text(encoding="utf-8")
provide_sw_ok = "provideServiceWorker" in app_config_ts
check(
    "@angular/service-worker é dependência, ngsw-config.json cobre manifesto+exemplo, app.config.ts liga provideServiceWorker",
    tem_dependencia_sw and ngsw_config_ok and provide_sw_ok,
    f"dependencia={tem_dependencia_sw} ngsw_config={ngsw_config_ok} provideServiceWorker={provide_sw_ok}",
)

# 4. build de produção emite o service worker
shutil.rmtree(PROJ / "dist", ignore_errors=True)
build = subprocess.run(["npm", "run", "build"], cwd=PROJ, capture_output=True, text=True)
dist_browser = PROJ / "dist" / "categorizador-transacoes" / "browser"
arquivos_sw_esperados = ["ngsw.json", "ngsw-worker.js", "manifest.webmanifest"]
faltando_dist = [a for a in arquivos_sw_esperados if not (dist_browser / a).is_file()]
check(
    "npm run build sai com exit 0 e emite ngsw.json/ngsw-worker.js/manifest.webmanifest",
    build.returncode == 0 and not faltando_dist,
    "" if build.returncode == 0 and not faltando_dist else (f"faltando={faltando_dist} " + build.stdout[-600:] + build.stderr[-600:]),
)

# 5. e2e real: 1ª visita online, recarrega sob controle do SW, corta a rede, recarrega e usa o app offline
e2e = subprocess.run(["node", "scripts/e2e-instalar-offline.mjs"], cwd=PROJ, capture_output=True, text=True)
score_match = re.search(r"Score: (\d+)/(\d+)", e2e.stdout)
e2e_ok = e2e.returncode == 0 and bool(score_match) and score_match.group(1) == score_match.group(2)
check(
    "node scripts/e2e-instalar-offline.mjs sai com exit 0 (app funciona offline depois da 1ª visita)",
    e2e_ok,
    e2e.stdout[-1500:] + e2e.stderr[-400:] if not e2e_ok else f"score={score_match.group(0)}",
)

shutil.rmtree(PROJ / "dist", ignore_errors=True)

# 6. README (pt + en) documentam "Instalar como app"
readme_pt = (PROJ / "README.md").read_text(encoding="utf-8")
readme_en = (PROJ / "README.en.md").read_text(encoding="utf-8")
docs_ok = "Instalar como app" in readme_pt and "Install as an app" in readme_en
check('READMEs (pt + en) documentam "Instalar como app"/"Install as an app"', docs_ok)

# 7. testes unitários 100% verdes (cobre AtualizacaoService/aviso de atualização)
test = subprocess.run(["npm", "test"], cwd=PROJ, capture_output=True, text=True)
check(
    "npm test (vitest) sai com exit 0 -- 100% verde",
    test.returncode == 0,
    "" if test.returncode == 0 else (test.stdout[-600:] + test.stderr[-600:]),
)

total = len(results)
passed = sum(1 for _, ok, _ in results if ok)
print(f"\nSCORE: {passed}/{total}")
sys.exit(0 if passed == total else 1)
