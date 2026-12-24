#!/usr/bin/env bash
# Mantém uma cópia de trabalho do projeto FORA do histórico do monorepo,
# pronta pra virar o repositório real no dia em que o Israel decidir
# publicar -- NUNCA cria repo, NUNCA dá push, só sincroniza arquivos
# (mesma garantia de scripts/pre-publicacao.sh e scripts/conferencia-final.sh).
#
# Convenção: destino é um diretório IRMÃO deste projeto dentro de coding/,
# fora do git (mesmo padrão de coding/repo/ para o ng-m3 -- ver
# scripts/ng-m3-root.mjs e o .gitignore da raiz do monorepo).
#
# Uso:
#   scripts/atualizar-copia-exportacao.sh
#
# Variável de ambiente:
#   COPIA_EXPORTACAO_DIR  destino do rsync (default: <projeto>-export,
#                         irmão deste diretório). Pode apontar pra dentro do
#                         próprio projeto (ex.: tmp/export, já coberto pelo
#                         /tmp do .gitignore) -- por isso tmp/ entra nos
#                         excludes abaixo: sem isso o destino, por estar
#                         dentro da árvore de origem, se autocopiaria
#                         (tmp/export/tmp/export...).

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJ_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
NOME="$(basename "$PROJ_DIR")"

DEST="${COPIA_EXPORTACAO_DIR:-$(cd "$PROJ_DIR/.." && pwd)/${NOME}-export}"

mkdir -p "$DEST"
# Sem a barra no fim: node_modules pode ser um atalho (symlink) para outra pasta. Copiado, o `npm ci`
# feito na cópia apagaria os pacotes da pasta original.
rsync -a --delete \
  --exclude 'node_modules' \
  --exclude 'dist/' \
  --exclude '.angular/' \
  --exclude 'coverage/' \
  --exclude '.git/' \
  --exclude '__pycache__/' \
  --exclude 'tmp/' \
  --exclude 'docs/conferencia-final-relatorio.md' \
  --exclude 'docs/copia-exportacao-recommit-relatorio.md' \
  "$PROJ_DIR/" "$DEST/"

commit="$(git -C "$PROJ_DIR" rev-parse HEAD 2>/dev/null || echo "desconhecido")"
data="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
printf 'Cópia de exportação sincronizada (rsync, sem git próprio)\ndata (UTC): %s\ncommit de origem (monorepo): %s\norigem: %s\n' \
  "$data" "$commit" "$PROJ_DIR" > "$DEST/.copia-exportacao-info.txt"

echo "Cópia limpa de exportação atualizada em: $DEST"
echo "commit de origem: $commit"
