#!/usr/bin/env python3
"""Eval: criar, renomear e arquivar categorias.

Critérios (definidos antes de avaliar, Protocolo Gerador-Avaliador):
1. CategoriesService existe: criar/renomear/arquivar/desarquivar/
   opcoesParaSelecao/restaurarCategorias/restaurarPadrao, persistido via
   PersistenceService (localStorage), sem depender de uma lista fixa.
2. `Categoria` deixou de ser union literal fixo (agora é string); CATEGORIAS
   continua existindo como seed das categorias padrão (ninguém que importava
   esse símbolo quebrou).
3. Renomear uma categoria propaga o nome novo pras transações E regras que já
   usavam o nome antigo (app.ts renomearCategoria chama
   rulesService.renomearCategoriaEmRegras e atualiza o signal de transações).
4. Arquivar nunca apaga histórico e é bloqueado se seria a última categoria
   ativa (sempre precisa sobrar uma pra categorizar algo novo).
5. UI expõe criar/renomear/arquivar/desarquivar com data-testid estável
   (painel-categorias, input-nova-categoria, botao-criar-categoria,
   categoria-nome-, categoria-arquivar-/desarquivar-).
6. >= 10 specs novos cobrindo categorias personalizadas (CategoriesService + integração em
   app.spec.ts/rules.service.spec.ts/persistence.service.spec.ts).
7. `ng test` roda e passa 100% (suíte inteira).
8. `ng build` (produção) passa dentro do budget de CSS.
9. Mutação: remover a propagação pras regras dentro de renomearCategoria em
   app.ts deixa o spec de cascata vermelho — provado ao vivo.

Uso: python3 scripts/eval_categorias_personalizadas.py
"""
from __future__ import annotations

import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ANSI_PATTERN = re.compile(r"\x1b\[[0-9;]*m")

results: list[tuple[str, bool, str]] = []


def sem_ansi(texto: str) -> str:
    return ANSI_PATTERN.sub("", texto)


def record(name: str, ok: bool, detail: str = "") -> None:
    results.append((name, ok, detail))
    status = "OK" if ok else "FALHOU"
    print(f"[{status}] {name}" + (f" — {detail}" if detail else ""))


def check_categories_service() -> None:
    path = ROOT / "src/app/services/categories.service.ts"
    if not path.exists():
        record("CategoriesService existe com API completa", False, "arquivo ausente")
        return
    texto = path.read_text(encoding="utf-8")
    checks = {
        "criar": "criar(nome: string)" in texto,
        "renomear": "renomear(id: string, novoNome: string)" in texto,
        "arquivar": "arquivar(id: string)" in texto,
        "desarquivar": "desarquivar(id: string)" in texto,
        "opcoesParaSelecao": "opcoesParaSelecao" in texto,
        "restaurarCategorias (undo)": "restaurarCategorias" in texto,
        "restaurarPadrao (apagar tudo)": "restaurarPadrao" in texto,
        "persistido via PersistenceService": "this.persistence.salvarCategorias" in texto,
        "guard: não arquiva a última categoria ativa": "categoriasAtivas().length <= 1" in texto,
    }
    record("CategoriesService existe com API completa", all(checks.values()), str(checks))


def check_categoria_tipo_livre() -> None:
    path = ROOT / "src/app/models/transaction.ts"
    if not path.exists():
        record("Categoria é tipo livre (string); CATEGORIAS segue como seed", False, "arquivo ausente")
        return
    texto = path.read_text(encoding="utf-8")
    checks = {
        "Categoria = string (não é mais union fixo)": "export type Categoria = string;" in texto,
        "CATEGORIAS continua exportado (seed)": "export const CATEGORIAS" in texto,
    }
    record("Categoria é tipo livre (string); CATEGORIAS segue como seed", all(checks.values()), str(checks))


def check_cascata_renomear() -> None:
    app_ts = ROOT / "src/app/app.ts"
    rules_ts = ROOT / "src/app/services/rules.service.ts"
    if not app_ts.exists() or not rules_ts.exists():
        record("renomear propaga pra transações e regras", False, "arquivo ausente")
        return
    texto_app = app_ts.read_text(encoding="utf-8")
    texto_rules = rules_ts.read_text(encoding="utf-8")
    checks = {
        "RulesService expõe renomearCategoriaEmRegras": "renomearCategoriaEmRegras" in texto_rules,
        "app.renomearCategoria atualiza as transações (categoria === nomeAnterior)": bool(
            re.search(r"propagarRenomeacao\([\s\S]{0,700}categoria === nomeAnterior \? nomeNovo : categoria", texto_app)
        ),
        "app.renomearCategoria chama rulesService.renomearCategoriaEmRegras": bool(
            re.search(r"propagarRenomeacao\([\s\S]{0,900}this\.rulesService\.renomearCategoriaEmRegras", texto_app)
        ),
        "desfazer de renomear restaura categorias + transações + regras": bool(
            re.search(
                r"restaurar:\s*\(\)\s*=>\s*\{[\s\S]{0,400}desfazerRenomeacao[\s\S]{0,300}propagarRenomeacao\(novoNome\.trim\(\), nomeAnterior\)",
                texto_app,
            )
        ),
    }
    record("renomear propaga pra transações e regras (histórico acompanha)", all(checks.values()), str(checks))


def check_ui_testids() -> None:
    html = ROOT / "src/app/app.html"
    if not html.exists():
        record("UI expõe criar/renomear/arquivar/desarquivar com data-testid estável", False, "arquivo ausente")
        return
    texto = html.read_text(encoding="utf-8")
    checks = {
        "painel-categorias": 'data-testid="painel-categorias"' in texto,
        "input-nova-categoria": 'data-testid="input-nova-categoria"' in texto,
        "botao-criar-categoria": 'data-testid="botao-criar-categoria"' in texto,
        "categoria-nome-{id} (renomear)": "'categoria-nome-' + categoria.id" in texto,
        "categoria-arquivar-{id}": "'categoria-arquivar-' + categoria.id" in texto,
        "categoria-desarquivar-{id}": "'categoria-desarquivar-' + categoria.id" in texto,
    }
    record("UI expõe criar/renomear/arquivar/desarquivar com data-testid estável", all(checks.values()), str(checks))


def check_specs_novos() -> None:
    arquivos = {
        "categories.service.spec.ts": ROOT / "src/app/services/categories.service.spec.ts",
        "rules.service.spec.ts": ROOT / "src/app/services/rules.service.spec.ts",
        "persistence.service.spec.ts": ROOT / "src/app/services/persistence.service.spec.ts",
        "app.spec.ts": ROOT / "src/app/app.spec.ts",
    }
    novos_dedicados = 0
    detalhes = {}
    if arquivos["categories.service.spec.ts"].exists():
        n = len(re.findall(r"\bit\(", arquivos["categories.service.spec.ts"].read_text(encoding="utf-8")))
        detalhes["categories.service.spec.ts"] = n
        novos_dedicados += n
    for nome in ("rules.service.spec.ts", "persistence.service.spec.ts"):
        if arquivos[nome].exists():
            texto = arquivos[nome].read_text(encoding="utf-8")
            n = len(re.findall(r"categoria", texto, re.IGNORECASE)) and len(
                re.findall(r"\bit\([^\n]*[Cc]ategoria", texto)
            )
            detalhes[nome] = n
    app_spec = arquivos["app.spec.ts"]
    n_app = 0
    if app_spec.exists():
        texto = app_spec.read_text(encoding="utf-8")
        m = re.search(r"describe\('App — criar, renomear e arquivar categorias'[\s\S]*", texto)
        if m:
            n_app = len(re.findall(r"\bit\(", m.group(0)))
    detalhes["app.spec.ts (bloco de categorias personalizadas)"] = n_app
    total = detalhes.get("categories.service.spec.ts", 0) + detalhes.get("rules.service.spec.ts", 0) + n_app
    ok = total >= 10
    record(">= 10 specs novos cobrindo categorias personalizadas", ok, f"total_considerado={total} detalhes={detalhes}")


def run_ng_test() -> None:
    try:
        proc = subprocess.run(
            ["npx", "ng", "test", "--watch=false"], cwd=ROOT, capture_output=True, text=True, timeout=180
        )
        saida = sem_ansi(proc.stdout + proc.stderr)
        print("\n--- saída de `ng test` ---")
        print(saida[-2000:])
        m = re.search(r"Tests\s+(\d+) passed \((\d+)\)", saida)
        if m:
            passados, total = int(m.group(1)), int(m.group(2))
            ok = proc.returncode == 0 and passados == total and total > 0
            record("ng test passa 100%", ok, f"{passados}/{total} testes")
        else:
            record("ng test passa 100%", False, saida[-500:])
    except subprocess.TimeoutExpired:
        record("ng test passa 100%", False, "timeout")


def run_ng_build() -> None:
    try:
        proc = subprocess.run(["npm", "run", "build"], cwd=ROOT, capture_output=True, text=True, timeout=180)
        saida = sem_ansi(proc.stdout + proc.stderr)
        ok = proc.returncode == 0
        record("ng build (produção) passa dentro do budget", ok, "" if ok else saida[-1000:])
    except subprocess.TimeoutExpired:
        record("ng build (produção) passa dentro do budget", False, "timeout")


def check_mutacao_cascata_regras() -> None:
    """Remove ao vivo a chamada a renomearCategoriaEmRegras dentro de
    renomearCategoria, roda só o spec de cascata, confirma que fica vermelho,
    e devolve o arquivo ao estado original (sucesso ou falha)."""
    path = ROOT / "src/app/app.ts"
    original = path.read_text(encoding="utf-8")
    alvo = "this.rulesService.renomearCategoriaEmRegras(nomeAnterior, nomeNovo);"
    if alvo not in original:
        record("mutação (remover cascata pras regras) deixa o spec vermelho", False, "trecho alvo não encontrado — código mudou de forma?")
        return
    mutado = original.replace(alvo, "// MUTATION-EVAL", 1)
    try:
        path.write_text(mutado, encoding="utf-8")
        proc = subprocess.run(
            ["npx", "vitest", "run", "-t", "propaga o nome novo", "src/app/app.spec.ts"],
            cwd=ROOT,
            capture_output=True,
            text=True,
            timeout=120,
        )
        saida = sem_ansi(proc.stdout + proc.stderr)
        ok = proc.returncode != 0 and ("1 failed" in saida or "FAIL" in saida)
        record(
            "mutação (remover cascata pras regras) deixa o spec vermelho",
            ok,
            saida[-800:] if not ok else "confirmado: falhou como esperado",
        )
    finally:
        path.write_text(original, encoding="utf-8")


def main() -> int:
    check_categories_service()
    check_categoria_tipo_livre()
    check_cascata_renomear()
    check_ui_testids()
    check_specs_novos()
    run_ng_test()
    run_ng_build()
    check_mutacao_cascata_regras()

    total = len(results)
    ok_count = sum(1 for _, ok, _ in results if ok)
    print(f"\nScore: {ok_count}/{total}")
    return 0 if ok_count == total else 1


if __name__ == "__main__":
    sys.exit(main())
