#!/usr/bin/env bash
# Conferência final:
# roda, LOCAL, o checklist completo ANTES de exportar o projeto pra fora
# (publicar o repositório). Depende de scripts/pre-publicacao.sh
# pros 6 critérios de sempre e acrescenta os 4 que faltam pra
# "conferência final":
#
#   7. Zero menção a card/nome interno (scripts/sem_cards_internos.py).
#   8. README.md e README.en.md citam o MESMO conjunto de comandos `npm`
#      (scripts/mesmos_comandos.py) -- não só que os comandos citados
#      existem (isso já é o critério 3 do pre-publicacao.sh), mas que os
#      DOIS idiomas documentam o mesmo conjunto.
#   9. A bateria completa de evals roda 100% verde e SEM NENHUM pulado
#      (`npm run evals`) -- "pulado" não conta como aprovado.
#  10. `npm run build:pages` (build estático pronto pra hospedar) termina
#      com exit 0.
#
# Nunca cria repo, nunca dá push, nunca envia nada pra fora desta máquina
# -- mesma garantia do pre-publicacao.sh (critério 4 do eval dele).
#
# Uso:
#   scripts/conferencia-final.sh                 # roda os 10 critérios
#   scripts/conferencia-final.sh --only ID        # roda só um (debug/eval)
#     ID em: licenca | segredos | caminho | readme | build | screenshots |
#            cards | comandos | evals | pages
#
# Variáveis de ambiente (só pra eval isolar passos caros/testar sabotagem
# sem rodar o comando real):
#   CONF_FINAL_EVALS_CMD        (default: "npm run evals")
#   CONF_FINAL_BUILD_PAGES_CMD  (default: "npm run build:pages")
#   CONF_FINAL_README_PT/EN     (default: README.md / README.en.md do projeto)
#   CONF_FINAL_SCAN_ROOT        (default: raiz do projeto, p/ --only cards)

set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJ_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"

ONLY=""
if [ "${1:-}" = "--only" ]; then
  ONLY="${2:-}"
fi

TOTAL=0
PASS=0
FALHAS=()
RELATORIO=()

check() {
  local name="$1" ok="$2" detail="${3:-}"
  TOTAL=$((TOTAL + 1))
  if [ "$ok" = "0" ]; then
    PASS=$((PASS + 1))
    echo "[OK] $name"
    RELATORIO+=("OK   $name")
  else
    echo "[FALHOU] $name${detail:+ -- $detail}"
    FALHAS+=("$name")
    RELATORIO+=("FALHOU $name${detail:+ -- $detail}")
  fi
}

run_if() {
  [ -z "$ONLY" ] || [ "$ONLY" = "$1" ]
}

# --- 1-6: delega pro pre-publicacao.sh (licenca/segredos/readme/build/
# screenshots/caminho) ----------------------------------------------------
PRE_PUB_IDS=(licenca segredos readme build screenshots caminho)
check_pre_publicacao() {
  local id
  for id in "${PRE_PUB_IDS[@]}"; do
    run_if "$id" || continue
    local out rc
    out="$(bash "$SCRIPT_DIR/pre-publicacao.sh" --only "$id" 2>&1)"
    rc=$?
    local linha
    linha="$(printf '%s\n' "$out" | grep -E '^\[(OK|FALHOU)\]' | head -1)"
    check "pre-publicacao: $id" "$rc" "$([ "$rc" != "0" ] && printf '%s' "$linha")"
  done
}

# --- 7. zero menção a card/nome interno -----------------------------------
check_cards_internos() {
  run_if cards || return 0
  local raiz="${CONF_FINAL_SCAN_ROOT:-$PROJ_DIR}"
  local out rc
  out="$(python3 "$SCRIPT_DIR/sem_cards_internos.py" "$raiz" 2>&1)"
  rc=$?
  check "zero menção a card/nome interno (README/scripts/src)" "$rc" "$([ "$rc" != "0" ] && printf '%s' "$out" | head -3 | tr '\n' '|')"
}

# --- 8. README pt/en com o mesmo conjunto de comandos ---------------------
check_mesmos_comandos() {
  run_if comandos || return 0
  local pt="${CONF_FINAL_README_PT:-$PROJ_DIR/README.md}"
  local en="${CONF_FINAL_README_EN:-$PROJ_DIR/README.en.md}"
  local out rc
  out="$(python3 "$SCRIPT_DIR/mesmos_comandos.py" "$pt" "$en" 2>&1)"
  rc=$?
  check "README pt/en citam o mesmo conjunto de comandos npm" "$rc" "$([ "$rc" != "0" ] && printf '%s' "$out" | tr '\n' '|')"
}

# --- 9. bateria completa 100% verde, zero pulado ---------------------------
check_evals() {
  run_if evals || return 0
  local cmd="${CONF_FINAL_EVALS_CMD:-npm run evals}"
  local out rc
  out="$(cd "$PROJ_DIR" && eval "$cmd" 2>&1)"
  rc=$?
  local pulados
  pulados="$(printf '%s' "$out" | grep -oE '^Score: [0-9]+/[0-9]+ evals OK em [0-9.]+s -- [0-9]+ pulado' | grep -oE '[0-9]+ pulado' | grep -oE '^[0-9]+')"
  [ -z "$pulados" ] && pulados=0
  if [ "$rc" -eq 0 ] && [ "$pulados" -eq 0 ]; then
    check "bateria completa 100% verde, zero pulado ($cmd)" 0
  else
    check "bateria completa 100% verde, zero pulado ($cmd)" 1 "$(printf '%s' "$out" | tail -5 | tr '\n' '|')"
  fi
}

# --- 10. build:pages ok ----------------------------------------------------
check_build_pages() {
  run_if pages || return 0
  local cmd="${CONF_FINAL_BUILD_PAGES_CMD:-npm run build:pages}"
  local out rc
  out="$(cd "$PROJ_DIR" && eval "$cmd" 2>&1)"
  rc=$?
  check "build:pages ok ($cmd)" "$rc" "$([ "$rc" != "0" ] && printf '%s' "$out" | tail -5 | tr '\n' '|')"
}

echo "Conferência final -- $(basename "$PROJ_DIR")"
echo ""
check_pre_publicacao
check_cards_internos
check_mesmos_comandos
check_evals
check_build_pages

echo ""
echo "=== Relatório (1 página) ==="
printf '%s\n' "${RELATORIO[@]}"
echo ""
echo "Resumo: $PASS/$TOTAL critérios OK"
if [ "$PASS" -eq "$TOTAL" ]; then
  echo "PRONTO PRA EXPORTAR (critérios automáticos): SIM"
  exit 0
else
  echo "PRONTO PRA EXPORTAR (critérios automáticos): NÃO -- falhou: ${FALHAS[*]}"
  exit 1
fi
