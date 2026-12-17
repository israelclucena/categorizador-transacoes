# Categorizador de Transações

[🇬🇧 English version](README.en.md)

Micro-SaaS de portfólio: importa um extrato em CSV, sugere automaticamente
uma categoria para cada transação e aprende com as correções manuais do
usuário. Construído em Angular standalone + Signals, usando de verdade os
componentes da biblioteca [ng-m3](https://github.com/israelclucena/ng-m3)
(`@israelclucena/core`: `iu-button`, `iu-select`, `iu-card`, `iu-list` e
`iu-chip`, instalados via `npm pack` local — ver `vendor/`), não só os
tokens M3 `--md-sys-*`.

> Produto 1 de uma série de 3 projetos de portfólio (categorização → ng-m3
> para devs → finanças pessoais). Todos os dados usados aqui são fictícios.

> 🔒 **Privacidade:** este app não tem backend. **Seus dados não saem do
> navegador** — transações importadas, correções, regras aprendidas e
> categorias personalizadas ficam só no `localStorage` do seu dispositivo.
> Nada é enviado para nenhum servidor. O botão **Apagar tudo** remove tudo
> que foi salvo localmente.

## Problema

Quem organiza as próprias finanças manualmente perde tempo categorizando
transação por transação todo mês, e a maioria das ferramentas prontas
força o usuário a aceitar a categoria automática mesmo quando ela erra — ou
não guarda a correção, então o mesmo erro se repete no mês seguinte. Este
projeto resolve a fatia mínima desse problema: sugerir, deixar corrigir, e
**lembrar** a correção da próxima vez que a mesma descrição aparecer.

## Demo

O fluxo inteiro em 10 segundos, em 3 quadros:

| 1. Importar | 2. Corrigir | 3. Resumo |
| --- | --- | --- |
| ![Tela de importar: CSV de exemplo escolhido, painel de conferência do formato detectado aberto antes de confirmar](docs/screenshots/fluxo-completo-1-importar.png) | ![Tela de corrigir: categoria de uma transação trocada manualmente no iu-select, selo "corrigida" visível na linha](docs/screenshots/fluxo-completo-3-corrigir.png) | ![Tela de resumo: folha de resumo mensal pronta pra impressão, com total do mês, por categoria e maiores gastos](docs/screenshots/fluxo-completo-5-resumo.png) |

Mesmos quadros 1 e 3 do GIF completo abaixo, mais um quadro extra (resumo
mensal) gerado pelo mesmo script — ver `npm run screenshots:fluxo` logo
adiante.

![GIF do fluxo completo: importar, categorizar, corrigir e exportar](docs/screenshots/fluxo-completo.gif)

Fluxo completo acima: importar o CSV de exemplo → confirmar e ver a
categoria sugerida automaticamente em cada transação → corrigir uma
categoria manualmente (vira regra aprendida, selo **editada**) → exportar
o CSV categorizado. Quadros individuais em
`docs/screenshots/fluxo-completo-1-importar.png` até `-4-exportar.png`
(mais `-5-resumo.png`, usado só na sequência rápida acima), gerados com:

```bash
npm run screenshots:fluxo   # sobe ng serve temporário, roda o fluxo real, monta o GIF com ffmpeg, mata o servidor no final
```

| Mobile (360px) — importado | Mobile (360px) — regra aprendida | Mobile (360px) — categorias | Desktop — corrigido | Desktop — resumo mensal p/ impressão |
| --- | --- | --- | --- | --- |
| ![Mobile 360px, CSV importado](docs/screenshots/mobile-360-importado.png) | ![Mobile 360px, painel de regras](docs/screenshots/mobile-360-regras.png) | ![Mobile 360px, painel de categorias](docs/screenshots/mobile-360-categorias.png) | ![Desktop, transação corrigida](docs/screenshots/desktop-corrigido.png) | ![Desktop, resumo mensal pronto pra imprimir](docs/screenshots/desktop-resumo-mensal.png) |

Fluxo mostrado: importar `public/dados-exemplo.csv` → categorização automática
por palavra-chave → resumo com o total geral em destaque (um número grande,
a maior categoria em texto, detalhes por categoria atrás de "Ver totais por
categoria") → corrigir uma categoria no `iu-select` (ng-m3) → a correção vira uma
regra aprendida, visível no painel de regras, com prioridade sobre a regra
padrão na próxima transação com a mesma descrição. O botão **Exportar CSV**
baixa o extrato categorizado (`data,descricao,valor,categoria`). As categorias
em si são editáveis no painel **Categorias**: criar uma nova, renomear (a
mudança propaga pras transações e regras que já usavam o nome antigo) ou
arquivar (some das opções de novas escolhas, mas nunca apaga o histórico).
Tudo isso persiste no navegador: recarregar a página mantém transações,
regras e categorias; o botão **Apagar tudo** (com confirmação) limpa tudo de
uma vez, inclusive categorias personalizadas. O botão **Resumo do mês para
impressão** abre uma folha com total do mês, total por categoria e as
maiores despesas, com uma folha de estilo própria (`@media print`) que
isola só essa folha numa única página A4 e esconde os controles da tela —
o botão **Imprimir** chama o diálogo de impressão/PDF do navegador.

Gerados automaticamente com:

```bash
npm run screenshots   # sobe ng serve temporário, roda o fluxo real, mata o servidor no final
```

A tela nunca fica em branco: vazio, carregando e erro são estados
explícitos (não telas quebradas) — spec completa em
[`docs/estados.md`](docs/estados.md), com screenshots próprios em
`docs/screenshots/mobile-360-vazio.png`, `mobile-360-carregando.png` e
`mobile-360-erro.png`.

Um painel **Como usar** (4 passos: importar, conferir, corrigir,
exportar) abre sozinho na primeira visita e reabre pelo botão **Ajuda**
no cabeçalho ou pelo atalho `?`; lista também os atalhos de teclado
disponíveis (`Ctrl`/`Cmd`+`Z` para desfazer, `?` e `Esc`). Fecha com
`Esc`, com o botão de fechar ou clicando fora do painel — ver
`docs/screenshots/mobile-360-ajuda.png`.

## Stack

- Angular 22 (standalone components, Signals, zero NgModules)
- TypeScript, sem RxJS no caminho principal
- `@israelclucena/core` (ng-m3) + `@material/web` — componentes reais, não CSS copiado
- Vitest para testes unitários e de componente
- Playwright (dev-only) para gerar os screenshots de portfólio

## Como rodar

```bash
npm install
npm start           # ng serve — http://localhost:4200
```

No app, clique em **Importar CSV** e selecione `public/dados-exemplo.csv`
(ou baixe-o pelo link "Baixar CSV de exemplo" na própria tela).

## Build estático / demo local

`npm run build` gera um site 100% estático em
`dist/categorizador-transacoes/browser/` com `<base href="./">` (relativo,
em vez do `/` default do Angular) — abre direto de `file://` ou de qualquer
servidor estático simples, sem precisar de `ng serve` nem de rotas no
servidor (o app não usa `Router`, é um componente só).

```bash
npm run build         # gera dist/categorizador-transacoes/browser/
npm run demo          # serve o dist/ numa porta efêmera (Ctrl+C para encerrar)
npm run demo:smoke    # mesma coisa, mas automático: abre a home, importa o
                      # CSV de exemplo com Playwright real e fecha tudo sozinho
```

Tamanho do bundle de produção (`npm run build`, medido em 2026-12-12):
**646.89 kB** raw / **110.45 kB** transferência estimada (chunk inicial);
`leaflet` fica num chunk lazy de 149.55 kB / 37.63 kB à parte (só carrega se
o mapa for usado). Dentro do orçamento do `angular.json`
(`maximumError: 1MB`).

### Página de apresentação

[`public/apresentacao/`](public/apresentacao/index.html) é uma landing
estática de uma tela (pt + [en](public/apresentacao/index.en.html)): o que
o app faz, os 3 passos (importar/corrigir/exportar) e uma captura real da
demo. Composição própria, sem dependência nova; depois de `npm run build`
ela vira irmã do `index.html` do app em
`dist/categorizador-transacoes/browser/apresentacao/`, e o botão "Abrir
demo local" (`../index.html`) é um link relativo pra demo real no mesmo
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
├── 404.html            # fallback do host estático (= index.html)
└── app/                # build Angular completo (a demo em si)
```

O botão "Abrir demo local" da apresentação aponta pra `app/index.html`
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
quebrar o eval de outra sem ninguém notar. Roda igual local e em CI (`npm ci
&& npm run verificar` em clone limpo); `demo:smoke` fica fora do CI de
propósito (depende de um checkout local do ng-m3 com Chromium instalado, que
nem todo ambiente tem).

Os e2e/smoke e os evals que abrem navegador emprestam o Playwright de um
checkout do [ng-m3](https://github.com/israelclucena/ng-m3): primeiro
`NG_M3_ROOT=<caminho do checkout>`, depois o padrão relativo `../repo/ng-m3`.
Se nenhum existir, eles **falham** com mensagem clara. Para rodar o resto sem
o ng-m3, use `EVALS_PERMITIR_PULO=1 npm run evals`: esses evals saem como
`PULADO` e o placar final mostra quantos pularam (pulado não é verde).

### CI

O workflow em `.github/workflows/` roda `npm ci` + `npm run verificar:ci`
(lint + testes + build de produção) a cada push e pull request. Os evals
que abrem navegador ficam fora do CI porque dependem de um checkout do
ng-m3 com Chromium instalado; rodam localmente com `npm run verificar`.

Cobertura:
- `CsvParserService` — parse de CSV válido, linhas malformadas, valores decimais.
- `CategorizerService` — regras de categorização por palavra-chave.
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
- `App` — fluxo completo importar → categorizar → corrigir categoria,
  incluindo uma asserção no DOM real (o `<select>` de cada linha precisa
  refletir a categoria real da transação, não só o estado interno), o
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
- **Prioridade por ordem de lista, não timestamp.** `RulesService.sugerir`
  percorre a lista em ordem e a primeira regra que casar vence; regra nova
  entra no topo. Isso dá ao usuário controle explícito (mover regra pra cima/
  baixo) em vez de uma heurística implícita de "mais recente ganha".
- **Resumo com um número só em destaque, detalhe atrás de disclosure.**
  Em vez de uma grade de cartões com o mesmo peso visual para cada categoria,
  o total geral vira um número grande (hero), com a maior categoria em texto
  logo abaixo e o detalhamento por categoria escondido atrás de um
  `<details>` — o usuário vê a resposta antes de pedir o detalhe.
- **Exportação server-less.** `ExportService.gerarCsv` monta o CSV em memória
  (sem backend) e `baixarCsv` dispara o download via `Blob` + link temporário;
  mantém o app 100% client-side.
- **Persistência tolerante a falha, não "tudo ou nada".** `PersistenceService`
  testa o `localStorage` uma vez (modo privado/navegador bloqueando storage
  não quebra nada) e envolve toda leitura/escrita em `try/catch` — JSON
  corrompido, item com formato inesperado ou cota excedida fazem o app
  voltar a funcionar só em memória, nunca lançam erro para quem chama.
  `RulesService` e `App` chamam o serviço depois de cada mutação (sem
  `effect()`, para o momento em que o dado é salvo ficar determinístico e
  fácil de testar).
- **Teste de regressão no DOM real.** Um bug real apareceu na revisão
  (`<select>` mostrando sempre a primeira opção por timing de `[value]` com
  `@for`); a correção (`[selected]` por `<option>`) ganhou um teste que lê o
  `<select>` renderizado, não só o signal interno — para não voltar a
  regredir silenciosamente.
- **Screenshots com o Playwright do ng-m3, não um segundo navegador.** O
  script de captura (`scripts/capture-screenshots.mjs`) reusa o Playwright
  já instalado no checkout do `ng-m3` em vez de baixar outro Chromium só
  para este projeto.

## Próximos passos

- Categorização por valor além de palavra-chave (ex.: valores recorrentes do
  mesmo dia do mês sugerem "Moradia"/"Salário" mesmo sem palavra-chave na
  descrição).
- Diagrama de arquitetura no README (hoje é só texto).

## Licença

[MIT](LICENSE).
