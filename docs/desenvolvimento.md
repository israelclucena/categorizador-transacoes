# Desenvolvimento

[English version](development.en.md) · [Voltar ao README](../README.md)

## Build estático / demo local

`npm run build` gera um site 100% estático em
`dist/categorizador-transacoes/browser/` com `<base href="./">` (relativo,
em vez do `/` default do Angular) — funciona em qualquer servidor estático
simples, sem precisar de `ng serve` nem de rotas no servidor (o app não usa
`Router`, é um componente só). Precisa mesmo de um servidor HTTP, nem que
seja o mais simples possível (`npm run demo` abaixo, ou um
`python3 -m http.server`): abrir o `index.html` direto como arquivo local
(`file://`) não funciona — o navegador bloqueia por CORS o script principal
do bundle.

```bash
npm run build         # gera dist/categorizador-transacoes/browser/
npm run demo          # serve o dist/ numa porta efêmera (Ctrl+C para encerrar)
npm run demo:smoke    # mesma coisa, mas automático: abre a home, importa o
                      # CSV de exemplo com Playwright real e fecha tudo sozinho
```

Tamanho do bundle de produção (`npm run build`, medido em 2026-12-26):
**670 kB** raw / **145 kB** transferência estimada na carga inicial, já com o
service worker da seção "Instalar como app" abaixo, mais uns 26 kB dos textos
do idioma em uso. O outro idioma, o resumo para impressão, o resumo do ano e o painel de
dividir transação só são baixados quando precisam. Fica abaixo do aviso de 700 kB do
`angular.json`, que `scripts/eval_pacote_inicial.py` cobra.

### Página de apresentação

[`public/apresentacao/`](../public/apresentacao/index.html) é uma landing
estática de uma tela (pt + [en](../public/apresentacao/index.en.html)): o que
o app faz, os 3 passos (importar/corrigir/exportar) e uma captura real da
demo. Composição própria, sem dependência nova; depois de `npm run build`
ela vira irmã do `index.html` do app em
`dist/categorizador-transacoes/browser/apresentacao/`, e o botão "Abrir a demo" (`../index.html`) é um link relativo pra demo real no mesmo
diretório.

### Publicar em página estática (GitHub Pages etc.)

`npm run build:pages` gera `dist/pages/` pronto pra subir num host de
página estática pura (GitHub Pages, Netlify, S3...), com a
**apresentação como entrada** do site (não a demo direto):

```
dist/pages/
├── index.html          # apresentação (pt) — entrada do site
├── index.en.html       # apresentação (en)
├── apresentacao.css
├── screenshot-demo.png
├── screenshot-demo.en.png
├── 404.html            # fallback do host estático (= index.html)
└── app/                # build Angular completo (a demo em si)
```

O botão "Abrir a demo" da apresentação aponta pra `app/index.html`
dentro de `dist/pages/` (em vez de `../index.html`, que só faz sentido
dentro do `dist/categorizador-transacoes/browser/` do `npm run build`
normal).

```bash
npm run build:pages                              # BASE_HREF padrão: ./
BASE_HREF=/categorizador-transacoes/ npm run build:pages  # GitHub Pages de projeto
```

`BASE_HREF` controla o `<base href>` do app dentro de `app/`: padrão
`./` (relativo ao próprio `app/`, funciona em qualquer subcaminho sem
precisar saber o caminho final); se definido como um caminho absoluto
(ex. `/categorizador-transacoes/`), vira `/categorizador-transacoes/app/`
— pensado pra GitHub Pages de projeto, onde o site é servido nesse
subcaminho fixo. **Este comando só gera o build local — não publica nem
faz push de nada.**

## Instalar como app

O build de produção (`npm run build` ou `npm run build:pages`) gera um PWA
instalável: `public/manifest.webmanifest` (nome, ícones em 192/512px e
versões "maskable" pro Android, cores dos temas claro/escuro) + o service
worker oficial do Angular (`@angular/service-worker`, configurado em
`ngsw-config.json`). No Chrome/Edge desktop aparece um ícone de instalar na
barra de endereço; no Android, "Adicionar à tela inicial"; no iOS Safari,
"Adicionar à Tela de Início" no menu de compartilhar.

Depois da primeira visita (online), o app shell inteiro — HTML, CSS, JS e o
CSV de exemplo embutido — fica em cache local e **o app abre e funciona sem
internet**, incluindo importar o exemplo e ver o resumo. Os dados que você
importa continuam só no `localStorage` do navegador (nunca passam pelo cache
de rede do service worker — só os arquivos estáticos do próprio app ficam
em cache). Quando uma versão nova do app é publicada, aparece um aviso
discreto "Nova versão disponível: recarregar" — o service worker já baixou
a atualização em segundo plano, só falta recarregar a página pra usá-la.
Funciona igual publicado em subpasta (`npm run build:pages`).

```bash
npm run build                      # gera o manifesto + o service worker em dist/
node scripts/e2e-instalar-offline.mjs  # prova: carrega, corta a rede, recarrega e usa o app offline
```

## Testes

```bash
npm test             # vitest — unit + component tests
npm run build        # build de produção
npm run lint         # eslint (flat config, angular-eslint)
npm run evals        # roda TODOS os scripts/eval_*.py, falha se qualquer um cair
npm run verificar    # lint + testes + build + evals num só comando
npm run e2e          # Playwright/Chromium — fluxo completo ponta a ponta (ng serve)
npm run demo:smoke   # Playwright/Chromium — mesmo fluxo básico, mas contra o build estático
```

Estado atual: suíte de testes unitários, lint e build de produção verdes
(rode `npm test`/`npm run lint`/`npm run build` pra ver o placar atual), e2e
com **≥10 asserções verdes em 2 rodadas consecutivas** (`npm run e2e`; roda
o fluxo real num Chromium, mata o `ng serve` temporário ao final) e
`demo:smoke` verde (home do build estático abre sem erro, importa o CSV de
exemplo, serve numa porta efêmera e fecha o servidor ao final). `npm run
verificar` é o comando único que confere lint+testes+build e, na sequência,
**todos** os `scripts/eval_*.py` (via `npm run evals`, `scripts/run-evals.mjs`)
— se qualquer eval cair, `verificar` sai com exit != 0, pra uma mudança não
quebrar o eval de outra sem ninguém notar. Roda igual local e em CI.

Os testes que abrem navegador usam o Playwright do próprio `package.json`. Na primeira vez, baixe o Chromium dele
com `npx playwright install chromium` (ou aponte `PW_EXECUTABLE` para um Chrome já instalado). `npm run evals`
precisa também de Python 3 com `pyyaml` e `pillow`, e o GIF dos prints, de `ffmpeg`.

### CI

O workflow em `.github/workflows/ci.yml` roda lint, testes e build de produção a cada push e pull request e, em
outro job, os testes no navegador contra o build: fluxo completo, extrato de 5.000 linhas e demo estática.

Cobertura:
- `CsvParserService` — parse de CSV válido, aspas, valores decimais e de milhar,
  datas, e o motivo de cada linha ignorada.
- `CategorizerService` — regras de categorização por palavra-chave, com comércios e termos de extratos em
  português e em inglês (EUA, Reino Unido e Irlanda). Cada palavra tem o seu modo de casar: a curta,
  só inteira ("IMPOSTO" não é "posto"); a longa, também colada em outra, como os bancos escrevem
  ("PARAFARMACIA", "HOSPITALDALUZ").
- `RulesService` — regras aprendidas a partir de correção manual, prioridade,
  reordenação e persistência (recarregar mantém regras, `limpar()` apaga
  também o que está salvo).
- `ExportService` — geração de CSV (RFC4180: aspas em campo com vírgula/aspas,
  acentuação preservada, categoria/descrição vazias, CRLF entre linhas) e o
  download via Blob.
- `PersistenceService` — leitura/escrita no `localStorage`, round-trip de
  transações e regras, JSON corrompido ou item com formato inválido não
  quebra (filtra e segue), e armazenamento indisponível (bloqueado ou com
  cota excedida) não lança erro — o app cai para memória apenas.
- `duas-abas.spec.ts` — duas abas editando ao mesmo tempo, **Apagar tudo** e
  desfazer entre abas, dado de versão futura preservado e armazenamento cheio.
- `desfazer-renomear-lote.spec.ts` — desfazer depois de renomear categoria
  (inclusive em outra aba), nada apontando para categoria inexistente, lote
  conferido de novo ao confirmar e gasto do orçamento.
- `sequencias-aleatorias.spec.ts` — centenas de sequências sorteadas (semente
  fixa) de ações em uma e duas abas: desfazer tudo volta ao começo.
- `trocas-entre-navegadores.spec.ts` — centenas de sequências sorteadas de
  extratos, CSV exportado e cópias entre dois navegadores: o saldo é sempre o
  das transações que chegaram a cada um. Os casos sem troca entre os dois ficam
  em `extratos-em-dois-navegadores.spec.ts`.
- `importar-de-novo.spec.ts` — o que é repetido, o que é só parecido e o que
  precisa continuar entrando, inclusive com dados da primeira versão.
- `idioma/textos.spec.ts`, `tela-em-ingles.spec.ts` e `troca-de-idioma.spec.ts`
  — os dois idiomas têm exatamente as mesmas chaves, não sobra português na
  tela em inglês nos fluxos principais e trocar de idioma no meio não muda nada
  do que está salvo. No navegador: `python3 scripts/eval_idioma.py`.
- `contas-que-batem.spec.ts` — saldo, resumo, metas, orçamento, exportações e
  impressão contam o mesmo, em centavos.
- `App` — fluxo completo importar → categorizar → corrigir categoria,
  incluindo uma asserção no DOM real (cada linha mostra a categoria
  real, e o seletor só existe na linha em edição), o
  resumo com o número principal, o clique em Exportar CSV, recarregar a
  página mantendo transações/correções, e o fluxo de confirmação do botão
  **Apagar tudo** (pedir confirmação, cancelar, confirmar e limpar
  tela + persistência).
- **E2E (`scripts/e2e-fluxo-completo.mjs`)** — importar → categorizar →
  corrigir → exportar num Chromium real, incluindo o download do CSV
  exportado, contraste AA dos textos principais e ausência de overflow
  horizontal em 360px. Eval com score: `python3 scripts/eval_e2e_fluxo_completo.py`.
- **E2E dos estados (`scripts/e2e-estados.mjs`)** — vazio, carregando (com
  atraso artificial no fetch do CSV de exemplo) e erro (fetch abortado) num
  Chromium real, incluindo contraste AA e ausência de overflow em 360px
  para os três. Eval com score: `python3 scripts/eval_estados_vazio_erro_carregando.py`.
- **E2E do painel de ajuda (`scripts/e2e-ajuda-atalhos.mjs`)** — abertura
  automática na primeira visita, os 4 passos e a lista de atalhos,
  não-reabertura depois de fechado, reabertura pelo botão "Ajuda" e pelo
  atalho `?`, fechamento por `Esc`/clique fora/botão de fechar, e o guard
  que ignora `?` com foco num campo editável, num Chromium real. Eval com
  score: `python3 scripts/eval_ajuda_atalhos.py`.
- **E2E do resumo mensal (`scripts/e2e-resumo-mensal.mjs`)** — importar →
  abrir o resumo → gerar um PDF de verdade com `page.pdf()` → conferir que
  tem exatamente 1 página (dois sinais independentes: contagem de objetos
  `/Page` e `/Count` da raiz `/Pages`). Eval com score:
  `python3 scripts/eval_resumo_mensal_impressao.py`.
- **E2E do resumo do ano (`scripts/e2e-resumo-ano.mjs`)** — cada mês da tabela
  contra a folha impressa daquele mês, cabeçalhos na árvore de acessibilidade,
  axe e 360px nos 2 idiomas e 2 temas, ano com 1 e 2 meses e o PDF. Eval com
  score: `python3 scripts/eval_resumo_ano.py`.

## Decisões de arquitetura

- **Duas camadas de regras, não uma.** `CategorizerService` guarda regras
  fixas por palavra-chave (o conhecimento de domínio inicial); `RulesService`
  guarda regras aprendidas a partir de correções do usuário, com prioridade
  sobre as fixas. Separar as duas evita que o aprendizado do usuário fique
  misturado com as regras padrão — e permite reordenar/remover regras
  aprendidas sem tocar no catálogo base.
- **Signals em todo o estado, sem RxJS.** O estado (`transações`, `regras`)
  vive em `signal`/`computed`; não há `Observable` no caminho principal. Para
  um app deste tamanho, Signals evita a cerimônia de subscribe/unsubscribe e
  casa com a convenção do ng-m3.
- **Pacote inicial só com os componentes usados.** A ng-m3 registra todos os
  componentes do Material de uma vez; os 24 módulos que este app não usa ficam
  fora do pacote (`externalDependencies` no `angular.json`) e apontam para um
  módulo vazio no importmap do `index.html`. Ao usar um componente novo da
  ng-m3, tire o módulo dele das duas listas. Divisão, resumo para impressão
  e resumo do ano são carregados só quando abertos.
- **O idioma muda o que se lê, nunca o que se guarda.** Os textos ficam num
  arquivo por idioma (`src/app/idioma/`), carregado sob demanda; o inglês é
  tipado pelo português, então chave que falta não compila. As categorias de
  fábrica continuam guardadas com o nome em português e só são traduzidas na
  tela: regras, metas, filtros, exportação e cópia de segurança funcionam
  trocando de idioma.
- **Prioridade por ordem de lista, não timestamp.** `RulesService.sugerir`
  percorre a lista em ordem e a primeira regra que casar vence; regra nova
  entra no topo. Isso dá ao usuário controle explícito (mover regra pra cima/
  baixo) em vez de uma heurística implícita de "mais recente ganha".
- **Resumo com um número só em destaque, detalhe atrás de disclosure.**
  Em vez de uma grade de cartões com o mesmo peso visual para cada categoria,
  o total geral vira um número grande (hero), com o maior gasto logo abaixo e
  o detalhamento por categoria depois da lista de transações — o usuário vê a
  resposta antes de pedir o detalhe. O que se usa pouco (importar vários
  arquivos, cópia dos dados, filtros por categoria e valor) fica recolhido.
- **Exportação server-less.** `ExportService.gerarCsv` monta o CSV em memória
  (sem backend) e `baixarCsv` dispara o download via `Blob` + link temporário;
  mantém o app 100% client-side.
- **Persistência tolerante a falha, não "tudo ou nada".** `PersistenceService`
  testa o `localStorage` uma vez (modo privado/navegador bloqueando storage
  não quebra nada) e envolve toda leitura/escrita em `try/catch` — JSON
  corrompido, item com formato inesperado ou cota excedida fazem o app
  voltar a funcionar só em memória, nunca lançam erro para quem chama. Cada
  falha absorvida fica em `aviso()` (um signal) para a tela avisar
  discretamente, em vez de sumir sem dizer nada. O formato salvo tem um
  envelope `{ versao, dados }`, mas dado salvo por uma versão anterior do
  app (sem envelope) continua lido normalmente — só uma versão futura
  desconhecida é ignorada (com aviso), e o conteúdo original vai para outra
  chave antes de qualquer gravação. Com duas abas abertas, cada gravação junta
  o que a aba mudou com o que está no disco (`juntar.ts`: a última mudança por
  campo vence, e apagar vence editar), e o evento `storage` atualiza a outra. `RulesService` e `App` chamam o
  serviço depois de cada mutação (sem `effect()`, para o momento em que o
  dado é salvo ficar determinístico e fácil de testar).
- **Um seletor do Material por vez.** Com um seletor por linha, 1.000 transações levavam 14 s para aparecer. A
  categoria de cada linha é um botão, e o seletor nasce quando ela entra em edição. `e2e-extrato-grande.mjs`
  mede importar, recarregar, buscar e filtrar 5.000 linhas e falha se o tempo voltar.
- **A tela é feita de serviços pequenos.** `app.ts` liga a tela a serviços que nascem e somem com ela:
  importação, filtros, correções, desfazer, resumo do mês e evolução (`providers` do `App`).

## Prints

```bash
npm run screenshots         # telas em português, em docs/screenshots/
npm run screenshots:fluxo   # os quadros e o GIF do fluxo (precisa do ffmpeg)
npm run screenshots:en      # as mesmas telas em inglês
```

## Funcionalidades e o eval que prova cada uma

Cada função tem um teste com placar próprio em `scripts/`:

| Função | Eval |
| --- | --- |
| Resumo por categoria | `scripts/eval_resumo_categoria_tela.py` |
| Revisão por teclado | `scripts/eval_navegacao_linhas_teclado.py` |
| Desfazer | `scripts/eval_desfazer_correcao.py` |
| Editar/apagar regras | `scripts/eval_regras_editar_apagar_desfazer.py` |
| Gráfico por categoria | `scripts/eval_dados_exemplo.py` |
| Vários formatos de extrato | `scripts/eval_importar_csv_formatos.py`, `scripts/eval_importar_formatos_extrato.py`, `scripts/eval_linhas_ignoradas.py` |
| Importação de extrato OFX | `scripts/eval_importar_ofx.py` |
| Importar vários arquivos de uma vez | `scripts/eval_importar_lote.py` |
| Desfazer uma importação inteira | `scripts/eval_historico_importacoes.py` |
| Aviso de transação repetida | `scripts/eval_avisar_transacao_repetida.py` |
| Oferta de criar regra ao corrigir | `scripts/eval_oferta_regra.py` |
| Salvar/carregar regras em arquivo | `scripts/eval_regras_salvar_carregar_arquivo.py` |
| Seus dados: baixar e restaurar cópia completa | `scripts/eval_backup_restaurar_dados.py` |
| Metas por categoria | `scripts/eval_meta_categoria.py` |
| Orçamento mensal total ("quanto ainda posso gastar") | `scripts/eval_orcamento_mes.py` |
| Comparação com o mês anterior | `scripts/eval_comparativo_mes_anterior.py` |
| Resumo do ano | `scripts/eval_resumo_ano.py` |
| Cobranças recorrentes ("Todo mês") | `scripts/eval_recorrentes.py` |
| Continuar de onde parou | `scripts/eval_persistencia_local.py`, `scripts/eval_duas_abas.py` |
| Exportação em CSV (transações e resumo mensal) | `scripts/eval_export_resumo.py` |
| Etiquetas e nota por transação | `scripts/eval_etiquetas_nota.py` |
| Extrato de 5.000 linhas | `scripts/eval_extrato_grande.py` |
| Alvos de toque e detalhes no navegador | `scripts/eval_detalhes_da_tela.py` |
| Tela em português ou inglês | `scripts/eval_idioma.py` |
