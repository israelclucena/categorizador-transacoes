#!/usr/bin/env bash
# Checklist de publicação: confere, LOCAL e só leitura, o que precisa estar
# certo ANTES de criar o repo real no GitHub. NUNCA cria repo,
# NUNCA dá push, NUNCA envia nada pra fora deste ambiente.
#
# Critérios conferidos:
#   1. LICENSE presente e não vazio.
#   2. Sem segredo/dado pessoal em TODO o histórico git do diretório do
#      projeto (e-mail, NIF/CPF, IBAN, tokens de API/chave privada) -- não
#      só no estado atual dos arquivos.
#   3. README.md/README.en.md coerentes com package.json (nome do projeto
#      aparece nos dois; todo `npm run <script>` citado no README existe
#      de fato em package.json).
#   4. `npm run verificar:ci` (lint + testes + build) termina com exit 0.
#      Não usa `npm run verificar`: ele também roda
#      TODOS os evals (~10 min, inclusive o eval deste script), o que
#      estourava o timeout do eval_pre_publicacao.py rodado isolado e
#      deixava a bateria órfã rodando. Os evals têm comando próprio
#      (`npm run evals`).
#   5. Screenshots citados no README existem, não são vazios e não ficaram
#      desatualizados (nenhuma mudança em src/ depois do último screenshot).
#   6. Nenhum caminho absoluto de máquina (diretório de usuário tipo
#      /home/*, /root/*) na árvore do projeto -- quem clona não pode herdar
#      um caminho que só existe no ambiente onde foi gerado.
#
# Uso:
#   scripts/pre-publicacao.sh              # roda os 6 critérios
#   scripts/pre-publicacao.sh --only ID     # roda só um critério (debug/eval)
#     ID em: licenca | segredos | readme | build | screenshots | caminho
#
# Variáveis de ambiente (só para o eval isolar o scan de segredos sem tocar
# no histórico real): PRE_PUB_REPO_ROOT, PRE_PUB_SUBDIR.

set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJ_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"

REPO_ROOT="${PRE_PUB_REPO_ROOT:-}"
if [ -z "$REPO_ROOT" ]; then
  REPO_ROOT="$(cd "$PROJ_DIR" && git rev-parse --show-toplevel)"
fi

SUBDIR="${PRE_PUB_SUBDIR:-}"
if [ -z "$SUBDIR" ]; then
  SUBDIR="$(cd "$PROJ_DIR" && git rev-parse --show-prefix)"
  SUBDIR="${SUBDIR%/}"
  [ -z "$SUBDIR" ] && SUBDIR="."
fi

ONLY=""
if [ "${1:-}" = "--only" ]; then
  ONLY="${2:-}"
fi

TOTAL=0
PASS=0
FALHAS=()

check() {
  local name="$1" ok="$2" detail="${3:-}"
  TOTAL=$((TOTAL + 1))
  if [ "$ok" = "0" ]; then
    PASS=$((PASS + 1))
    echo "[OK] $name"
  else
    echo "[FALHOU] $name${detail:+ -- $detail}"
    FALHAS+=("$name")
  fi
}

run_if() {
  [ -z "$ONLY" ] || [ "$ONLY" = "$1" ]
}

# --- 1. LICENSE -------------------------------------------------------
check_licenca() {
  run_if licenca || return 0
  if [ -s "$PROJ_DIR/LICENSE" ]; then
    check "LICENSE presente e não vazio" 0
  else
    check "LICENSE presente e não vazio" 1 "ausente/vazio em $PROJ_DIR/LICENSE"
  fi
}

# --- 2. segredo/dado pessoal em TODO o histórico -----------------------
EMAIL_RE='[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}'
NIF_CPF_RE='[0-9]{3}\.[0-9]{3}\.[0-9]{3}-[0-9]{2}'
IBAN_RE='\b[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}\b'
TOKEN_RE='(password|secret|api[_-]?key)[[:space:]]*[:=]|AKIA[0-9A-Z]{16}|ghp_[A-Za-z0-9]{30,}|xox[baprs]-[A-Za-z0-9-]+|BEGIN (RSA|OPENSSH|EC|DSA|PGP)?[[:space:]]*PRIVATE KEY'

# Fixture declarado do próprio eval (scripts/eval_pre_publicacao.py): dados
# fictícios que só EXISTEM no texto/código do eval (comentários, FAKE_IBAN,
# env de teste do git) e disparam falso positivo ao escanear o histórico
# real deste projeto. A exclusão é amarrada ao SHA exato do commit que
# introduziu esse texto (317f6c52a) -- NUNCA ao token sozinho, porque o
# critério 3 do próprio eval planta esse mesmo IBAN falso num repo isolado
# em /tmp (SHA diferente) pra provar que o scan pega segredo de verdade.
# 4073db353 entra pela mesma razão: foi o commit que criou esta allowlist,
# então o diff dele contém a própria linha dos fixtures (auto-referência).
# Para um commit futuro NÃO cair na mesma armadilha, o scan lê o diff com
# -U0 (só linhas adicionadas/removidas, sem contexto): mexer numa linha
# vizinha não arrasta os fixtures pro diff. Não perde cobertura -- toda
# linha de contexto é linha adicionada em outro commit, que é escaneado.
FIXTURE_ALLOWLIST_SHAS=('317f6c52a' '4073db353')
FIXTURE_ALLOWLIST=('ZZ99FAKEFAKEFAKE01' 'eval@example\.com')

# scan_commit <sha> <grep_opts> <pattern> -- imprime achados "sha: linha"
scan_commit() {
  local sha="$1" opts="$2" pattern="$3"
  local fixture
  # --format='' suprime o cabeçalho Author/Date/mensagem (sempre tem
  # e-mail do autor ali, não é segredo vazado em arquivo) -- só a diff.
  local out
  out="$(git -C "$REPO_ROOT" show -U0 --format='' "$sha" -- "$SUBDIR" 2>/dev/null \
    | grep $opts "$pattern" \
    | grep -v 'git@github\.com')"
  local sha_fixture eh_commit_fixture=0
  for sha_fixture in "${FIXTURE_ALLOWLIST_SHAS[@]}"; do
    [[ "$sha" == "$sha_fixture"* ]] && eh_commit_fixture=1
  done
  if [ -n "$out" ] && [ "$eh_commit_fixture" -eq 1 ]; then
    for fixture in "${FIXTURE_ALLOWLIST[@]}"; do
      [ -z "$out" ] && break
      out="$(printf '%s' "$out" | grep -v -- "$fixture")"
    done
  fi
  [ -n "$out" ] && printf '%s\n' "$out" | sed "s/^/${sha:0:9}: /"
}

check_segredos() {
  run_if segredos || return 0
  local shas achados=""
  shas="$(git -C "$REPO_ROOT" log --all --format='%H' -- "$SUBDIR")"
  if [ -z "$shas" ]; then
    check "sem segredo/dado pessoal no histórico (e-mail/NIF-CPF/IBAN/token)" 0
    return
  fi

  # Triagem: lê o histórico inteiro de uma vez e separa os commits em que
  # algum dos padrões aparece (sem distinguir maiúscula, então sobra commit,
  # nunca falta). Só esses passam pelo exame detalhado abaixo -- abrir commit
  # por commit, quatro vezes cada, levava mais de meio minuto. --cc mostra
  # os merges do mesmo jeito que o `git show` do exame.
  local triagem lidos
  triagem="$(git -C "$REPO_ROOT" log --all --cc -p -U0 --format='@@commit %H' -- "$SUBDIR" \
    | grep -aiE "^@@commit [0-9a-f]{40}\$|$EMAIL_RE|$NIF_CPF_RE|$IBAN_RE|$TOKEN_RE")"
  lidos="$(grep -c '^@@commit [0-9a-f]*$' <<< "$triagem")"
  if [ "$lidos" -ne "$(wc -l <<< "$shas")" ]; then
    check "sem segredo/dado pessoal no histórico (e-mail/NIF-CPF/IBAN/token)" 1 "a triagem leu só $lidos commits do histórico"
    return
  fi
  shas="$(awk '/^@@commit [0-9a-f]+$/ { sha = $2; next } !(sha in visto) { visto[sha] = 1; print sha }' <<< "$triagem")"

  local sha out
  while IFS= read -r sha; do
    [ -z "$sha" ] && continue
    out="$(scan_commit "$sha" "-inE" "$EMAIL_RE")"
    [ -n "$out" ] && achados+="$out"$'\n'
    out="$(scan_commit "$sha" "-nE" "$NIF_CPF_RE")"
    [ -n "$out" ] && achados+="$out"$'\n'
    out="$(scan_commit "$sha" "-nE" "$IBAN_RE")"
    [ -n "$out" ] && achados+="$out"$'\n'
    out="$(scan_commit "$sha" "-inE" "$TOKEN_RE")"
    [ -n "$out" ] && achados+="$out"$'\n'
  done <<< "$shas"

  achados="$(printf '%s' "$achados" | sed '/^$/d')"
  if [ -z "$achados" ]; then
    check "sem segredo/dado pessoal no histórico (e-mail/NIF-CPF/IBAN/token)" 0
  else
    local amostra
    amostra="$(printf '%s\n' "$achados" | head -5 | tr '\n' '|')"
    check "sem segredo/dado pessoal no histórico (e-mail/NIF-CPF/IBAN/token)" 1 "$amostra"
  fi
}

# --- 3. README pt/en coerentes com package.json -------------------------
check_readme() {
  run_if readme || return 0
  local pkg="$PROJ_DIR/package.json" pt="$PROJ_DIR/README.md" en="$PROJ_DIR/README.en.md"

  if [ ! -f "$pkg" ] || [ ! -f "$pt" ] || [ ! -f "$en" ]; then
    check "README pt/en coerentes com package.json" 1 "faltando package.json/README.md/README.en.md"
    return
  fi

  local nome motivo=""
  nome="$(jq -r '.name' "$pkg")"

  grep -q "$nome" "$pt" || motivo+="nome '$nome' não aparece em README.md; "
  grep -q "$nome" "$en" || motivo+="nome '$nome' não aparece em README.en.md; "

  local scripts_pkg citados faltando=()
  scripts_pkg="$(jq -r '.scripts | keys[]' "$pkg")"
  citados="$(grep -ohE 'npm run [a-zA-Z0-9:_-]+' "$pt" "$en" | sed 's/npm run //' | sort -u)"
  while IFS= read -r s; do
    [ -z "$s" ] && continue
    printf '%s\n' "$scripts_pkg" | grep -qx "$s" || faltando+=("$s")
  done <<< "$citados"
  [ "${#faltando[@]}" -gt 0 ] && motivo+="scripts citados sem entrada em package.json: ${faltando[*]}; "

  if [ -z "$motivo" ]; then
    check "README pt/en coerentes com package.json (nome + scripts citados)" 0
  else
    check "README pt/en coerentes com package.json (nome + scripts citados)" 1 "$motivo"
  fi
}

# --- 4. build + testes verdes ------------------------------------------
check_build() {
  run_if build || return 0
  if [ ! -d "$PROJ_DIR/node_modules" ]; then
    check "build + testes verdes (npm run verificar:ci)" 1 "node_modules ausente -- rode 'npm install' antes"
    return
  fi
  local out rc
  out="$(cd "$PROJ_DIR" && npm run verificar:ci 2>&1)"
  rc=$?
  if [ "$rc" -eq 0 ]; then
    check "build + testes verdes (npm run verificar:ci)" 0
  else
    check "build + testes verdes (npm run verificar:ci)" 1 "$(printf '%s' "$out" | tail -5 | tr '\n' ' ')"
  fi
}

# --- 5. screenshots atuais -----------------------------------------------
check_screenshots() {
  run_if screenshots || return 0
  local pt="$PROJ_DIR/README.md" en="$PROJ_DIR/README.en.md"
  local refs faltando=() vazios=()
  refs="$(grep -ohE 'docs/screenshots/[A-Za-z0-9_.-]+\.(png|jpg|jpeg)' "$pt" "$en" | sort -u)"

  if [ -z "$refs" ]; then
    check "screenshots do README existem e estão atuais" 1 "nenhum screenshot referenciado no README"
    return
  fi

  local rel f
  while IFS= read -r rel; do
    [ -z "$rel" ] && continue
    f="$PROJ_DIR/$rel"
    if [ ! -f "$f" ]; then
      faltando+=("$rel")
    elif [ ! -s "$f" ]; then
      vazios+=("$rel")
    fi
  done <<< "$refs"

  if [ "${#faltando[@]}" -gt 0 ] || [ "${#vazios[@]}" -gt 0 ]; then
    local motivo=""
    [ "${#faltando[@]}" -gt 0 ] && motivo+="faltando=${faltando[*]}; "
    [ "${#vazios[@]}" -gt 0 ] && motivo+="vazios=${vazios[*]}; "
    check "screenshots do README existem e estão atuais (por conteúdo)" 1 "$motivo"
    return
  fi

  # Nunca decide por data de commit (nem de src/ nem de docs/screenshots/):
  # um commit só-comentário em src/ já bastava pra marcar tudo desatualizado
  # (falso vermelho, achado 13/12) e, na direção oposta, alterar direto um
  # PNG versionado (sabotagem, sem tocar src/) deixava a data de
  # docs/screenshots/ mais recente que a de src/ e escapava de qualquer
  # verificação (falso verde). Sempre regenera num diretório temporário e
  # compara PIXEL A PIXEL (scripts/screenshot_diff.py, tolera jitter de
  # rasterização de fonte) contra o que está commitado -- só falha se o
  # conteúdo renderizado realmente difere do versionado.
  local motivo_conteudo
  if motivo_conteudo="$(_verificar_screenshots_por_conteudo "$refs")"; then
    check "screenshots do README existem e estão atuais (por conteúdo)" 0
  else
    check "screenshots do README existem e estão atuais (por conteúdo)" 1 "$motivo_conteudo"
  fi
}

# Regenera os screenshots num dir temporário e compara cada um (por
# conteúdo de pixel, não por data) contra o committado. stdout = "ok" e
# exit 0 se equivalentes; senão imprime o motivo em stdout e sai 1.
_verificar_screenshots_por_conteudo() {
  local refs="$1"
  local tmp
  tmp="$(mktemp -d)"
  trap 'rm -rf "$tmp"' RETURN

  # Seis scripts geram screenshots pro README (npm run screenshots cobre a
  # maioria; screenshots:fluxo e e2e-ajuda-atalhos cobrem fluxo-completo-*
  # e mobile-360-ajuda.png; capture-screenshots-tema e os e2e de metas/
  # comparativo cobrem tema claro/escuro, metas por categoria e o
  # comparativo com o mês anterior) -- regenera os seis no mesmo dir
  # temporário antes de comparar.
  local regen_out regen_rc
  regen_out="$(cd "$PROJ_DIR" && SCREENSHOTS_OUT_DIR="$tmp" timeout 150 npm run screenshots 2>&1 \
    && SCREENSHOTS_OUT_DIR="$tmp" timeout 150 npm run screenshots:fluxo 2>&1 \
    && SCREENSHOTS_OUT_DIR="$tmp" timeout 150 node scripts/e2e-ajuda-atalhos.mjs 2>&1 \
    && SCREENSHOTS_OUT_DIR="$tmp" timeout 150 node scripts/capture-screenshots-tema.mjs 2>&1 \
    && SCREENSHOTS_OUT_DIR="$tmp" timeout 150 node scripts/e2e-meta-categoria.mjs 2>&1 \
    && SCREENSHOTS_OUT_DIR="$tmp" timeout 150 node scripts/e2e-comparativo-mes-anterior.mjs 2>&1)"
  regen_rc=$?
  if [ "$regen_rc" -ne 0 ]; then
    printf 'src/ mudou depois do último screenshot e não deu pra regenerar/verificar por conteúdo (rode npm run screenshots manualmente): %s' \
      "$(printf '%s' "$regen_out" | tail -3 | tr '\n' ' ')"
    return 1
  fi

  local rel base diferentes=()
  while IFS= read -r rel; do
    [ -z "$rel" ] && continue
    base="$(basename "$rel")"
    if [ ! -f "$tmp/$base" ]; then
      diferentes+=("$base(não regenerado)")
      continue
    fi
    if ! python3 "$SCRIPT_DIR/screenshot_diff.py" "$PROJ_DIR/$rel" "$tmp/$base" >/dev/null 2>&1; then
      diferentes+=("$base")
    fi
  done <<< "$refs"

  if [ "${#diferentes[@]}" -gt 0 ]; then
    printf 'conteúdo mudou de verdade, rode npm run screenshots e commite: %s' "${diferentes[*]}"
    return 1
  fi
  return 0
}

# --- 6. nenhum caminho absoluto de máquina na árvore do projeto ---------
check_caminho_absoluto() {
  run_if caminho || return 0
  local padrao='/home/[A-Za-z0-9_.-]+|/root/[A-Za-z0-9_./-]*|/Users/[A-Za-z0-9_.-]+'
  local achados
  # Exclui este próprio script e os evals que descrevem/testam o padrão de
  # caminho absoluto (tem a string no comentário/regex), não vazam um de
  # verdade. node_modules/dist/vendor/.git/.angular (cache de build, fora do
  # git) são build output ou binário.
  achados="$(grep -rnE "$padrao" "$PROJ_DIR" \
    --include='*.ts' --include='*.js' --include='*.mjs' --include='*.cjs' \
    --include='*.html' --include='*.css' --include='*.json' --include='*.md' \
    --include='*.sh' --include='*.py' \
    --exclude-dir=node_modules --exclude-dir=.git --exclude-dir=dist --exclude-dir=vendor --exclude-dir=.angular \
    2>/dev/null \
    | grep -v -- '/scripts/pre-publicacao\.sh:' \
    | grep -v -- '/scripts/eval_pre_publicacao\.py:' \
    | grep -v -- '/scripts/eval_copia_exportacao\.py:')"
  if [ -z "$achados" ]; then
    check "sem caminho absoluto de máquina (/home/*, /root/*, /Users/*) na árvore" 0
  else
    local amostra
    amostra="$(printf '%s\n' "$achados" | head -5 | tr '\n' '|')"
    check "sem caminho absoluto de máquina (/home/*, /root/*, /Users/*) na árvore" 1 "$amostra"
  fi
}

echo "Checklist de publicação -- $SUBDIR"
check_licenca
check_segredos
check_readme
check_screenshots
check_caminho_absoluto
check_build # por último: na bateria de evals a suíte de testes pode ainda estar rodando

echo ""
echo "Resumo: $PASS/$TOTAL critérios OK"
if [ "$PASS" -eq "$TOTAL" ]; then
  echo "PRONTO PRA PUBLICAR (critérios automáticos): SIM"
  exit 0
else
  echo "PRONTO PRA PUBLICAR (critérios automáticos): NÃO -- falhou: ${FALHAS[*]}"
  exit 1
fi
