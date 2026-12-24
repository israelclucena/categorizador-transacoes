# Spec dos 4 estados da tela principal

A tela do
categorizador (`src/app/app.html`) sempre está em um destes 4 estados —
nunca em branco.

## 1. Vazio (primeira visita / depois de "Apagar tudo")

**Quando:** `transacoes().length === 0 && !carregando()`.

**O que mostra:** `data-testid="estado-vazio"` — um parágrafo explicando o
que fazer ("Nenhuma transação importada ainda. Importe um CSV com as
colunas `data,descricao,valor` ou use os dados de exemplo...") + um botão
**"Carregar dados de exemplo"** (`data-testid="botao-carregar-exemplo"`)
que busca `public/dados-exemplo.csv` (`sample-data.csv` com a tela em inglês) e importa direto, sem precisar baixar
e selecionar manualmente. O link "Baixar CSV de exemplo" no cabeçalho
continua disponível como segunda via (baixa o arquivo para quem preferir
inspecionar antes de importar, ou se o fetch do botão falhar).

## 2. Carregando

**Quando:** `carregando()` é `true` — durante a leitura de um arquivo
selecionado (`onArquivoSelecionado`) ou durante o fetch do CSV de exemplo
(`carregarExemplo`).

**O que mostra:** `data-testid="estado-carregando"`, `role="status"`,
`aria-live="polite"` — mensagem "Carregando arquivo…" com um spinner
visual. Substitui a área de conteúdo (vazio ou tabela) enquanto dura;
os controles de importação continuam visíveis para não travar a tela.

## 3. Erro

**Quando:** `erro()` não é `null`. Convive com qualquer um dos outros 3
estados (erro não some com os dados já importados antes dele).

**O que mostra:** `<p class="mensagem-erro" role="alert">` com uma
mensagem que diz **como corrigir**, não só que algo falhou:

| Causa | Mensagem |
| --- | --- |
| Arquivo não pôde ser lido (binário, permissão, etc.) | "Não foi possível ler o arquivo selecionado. Verifique se é um arquivo de texto (.csv) e tente novamente." |
| CSV sem linhas válidas após o cabeçalho | "CSV vazio ou sem linhas válidas. Verifique se a primeira linha é o cabeçalho e as demais seguem o formato `data,descricao,valor` — por exemplo: `2026-01-05,Mercado,-45.90`." |
| Fetch do CSV de exemplo falhou (rede/offline) | "Não foi possível carregar o CSV de exemplo automaticamente. Use o link "Baixar CSV de exemplo" acima e importe o arquivo baixado." |

## 4. Com dados

**Quando:** `transacoes().length > 0 && !carregando()`.

**O que mostra:** inalterado por este card — painel de resumo
(`data-testid="painel-resumo"`), tabela de transações e painel de regras
aprendidas. Comportamento e testids preexistentes não foram tocados
(regra aditiva).

## Cobertura

- `src/app/app.spec.ts`: transições vazio → carregando → com dados → erro,
  incluindo o botão "Carregar dados de exemplo" e as duas mensagens de erro
  novas.
- `scripts/e2e-fluxo-completo.mjs`: contraste AA (4.5:1) do estado de
  carregando e do estado vazio em Chromium real, além do fluxo completo já
  existente.
- Screenshots 360px em `docs/screenshots/` (`mobile-360-vazio.png`,
  `mobile-360-carregando.png`, `mobile-360-erro.png`) complementam os já
  existentes (importado, regras, desktop).
