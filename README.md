# Categorizador de Transações

[🇬🇧 English version](README.en.md) · [🚀 Live demo](https://israelclucena.github.io/categorizador-transacoes/)

Micro-SaaS de portfólio: importa um extrato em CSV, sugere automaticamente
uma categoria para cada transação e aprende com as correções manuais do
usuário. Construído em Angular standalone + Signals, usando de verdade os
componentes da biblioteca [ng-m3](https://github.com/israelclucena/ng-m3)
(`iu-button`, `iu-select`, `iu-card`, `iu-list` e `iu-chip`, instalados com
`npm i ng-m3` direto do registro), não só os tokens M3 `--md-sys-*`.

> Produto 1 de uma série de 3 projetos de portfólio (categorização → ng-m3
> para devs → finanças pessoais). Todos os dados usados aqui são fictícios.

> 🔒 **Privacidade:** este app não tem backend. **Seus dados não saem do
> navegador** — transações importadas, correções, regras aprendidas,
> categorias personalizadas e o mês escolhido no filtro ficam só no
> `localStorage` do seu dispositivo. Nada é enviado para nenhum servidor. O
> botão **Apagar tudo** (com confirmação) remove tudo que foi salvo
> localmente.

> 🌐 **Tela em português ou inglês:** a 1ª visita segue o idioma do navegador, e
> o seletor **PT · EN** no topo troca a qualquer momento (a escolha fica
> salva). Os valores continuam em reais, escritos do jeito de cada idioma, e os
> seus dados nunca são traduzidos.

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
npm run screenshots:en      # as mesmas telas em inglês, usadas no README.en.md
```

| Mobile (360px) — importado | Mobile (360px) — regra aprendida | Mobile (360px) — categorias | Desktop — corrigido | Desktop — resumo mensal p/ impressão |
| --- | --- | --- | --- | --- |
| ![Mobile 360px, CSV importado](docs/screenshots/mobile-360-importado.png) | ![Mobile 360px, painel de regras](docs/screenshots/mobile-360-regras.png) | ![Mobile 360px, painel de categorias](docs/screenshots/mobile-360-categorias.png) | ![Desktop, transação corrigida](docs/screenshots/desktop-corrigido.png) | ![Desktop, resumo mensal pronto pra imprimir](docs/screenshots/desktop-resumo-mensal.png) |

Fluxo mostrado: importar `public/dados-exemplo.csv` → categorização automática
por palavra-chave → um **resumo por categoria** com o total geral em destaque
(um número grande, o maior gasto logo abaixo e os detalhes por categoria
depois da lista de transações) → corrigir uma categoria no `iu-select`
(ng-m3) → a correção vira uma regra aprendida, visível no painel de regras,
com prioridade sobre a regra padrão na próxima transação com a mesma
descrição. Cada regra aprendida pode ser **editada** (trocar o padrão de
busca ou a categoria) ou **apagada**/removida (com confirmação antes de
remover) direto nesse painel — foto do painel de regras acima. O botão **Exportar CSV**
baixa as transações visíveis na tela (respeita busca e filtros ativos) num
CSV com colunas `data;descricao;valor;categoria;etiquetas;nota;identificador`,
separador `;`, vírgula decimal e BOM UTF-8 (abre certo no Excel em pt-BR), nome do arquivo com a data de hoje. As categorias
em si são editáveis no painel **Categorias**: criar uma nova, renomear (a
mudança propaga pras transações e regras que já usavam o nome antigo) ou
arquivar (some das opções de novas escolhas, mas nunca apaga o histórico).
Tudo isso persiste no navegador: recarregar a página mantém transações,
regras, categorias e o mês escolhido no filtro; se o armazenamento do
navegador estiver indisponível (aba privada) ou cheio, um aviso discreto
avisa em vez do app quebrar, com um botão **Baixar cópia** para guardar o que
está na tela e não coube. Dá para usar o app em duas abas: o que muda numa
aparece na outra, sem uma apagar o trabalho da outra. O botão **Apagar tudo** (com confirmação) limpa
tudo de uma vez, inclusive categorias personalizadas. O botão **Resumo do mês para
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
no cabeçalho ou pelo atalho `?`. Ele documenta a **revisão por teclado**
da lista de transações: a tabela inteira é uma parada só de `Tab`,
`↑`/`↓` move o foco entre as linhas, `←`/`→` entre as colunas, `Enter`
abre a edição da linha na troca de categoria (com `Tab` pra dividir,
etiquetar e anotar) e `Esc` sai dela. Também documenta o atalho de
**desfazer** (`Ctrl`/`Cmd`+`Z`, desfaz a última correção de categoria ou
edição/remoção de regra). Fecha com `Esc`, com o botão de fechar ou
clicando fora do painel:

![Painel de ajuda mobile: 4 passos de uso e tabela de atalhos de teclado, incluindo ↑/↓ para revisão por teclado e Ctrl+Z para desfazer](docs/screenshots/mobile-360-ajuda.png)

### Mais o que o app faz hoje

Além do fluxo básico acima, o app cresceu nestas frentes:

- **Resumo por categoria.** Abaixo da tabela de transações, um gráfico de
  barras mostra o peso de cada categoria (valor e percentual ao lado de cada
  barra) com os mesmos filtros da lista. A tabela equivalente, com a
  quantidade de transações, fica atrás de "Ver como tabela", e as metas ficam
  no mesmo bloco:

  ![Gráfico de barras por categoria, mobile 360px](docs/screenshots/mobile-360-grafico-categoria.png)

- **Vários formatos de extrato aceitos.** Além do CSV no formato padrão, a
  importação lida com cabeçalho com linhas de preâmbulo antes da tabela e
  arquivos em Latin-1 (não só UTF-8), e aponta exatamente qual coluna faltou
  quando o arquivo não bate com o esperado — sem pedir pra reformatar o
  extrato manualmente antes de importar. Lê campos entre aspas, símbolo de
  moeda e milhar em qualquer estilo, decidindo o separador decimal pela coluna
  inteira. Uma coluna "Tipo" com D/C dá o sinal ao valor que vem sem ele, e
  linha sem essa marca é recusada em vez de virar receita. O
  que continua em dúvida (`1.234` sozinho) não é adivinhado: a prévia mostra
  quantas linhas foram ignoradas, quais e por quê. Linhas de saldo do extrato
  também ficam de fora, com o motivo.
- **Importação de extrato OFX.** O mesmo botão de importar aceita `.ofx` dos
  dois formatos usados pelos bancos — 1.x (SGML) e 2.x (XML) — lendo data,
  descrição, valor e o identificador da transação (FITID); o identificador
  também entra na detecção de repetidas, então reimportar o mesmo extrato não
  dobra a lista mesmo se a descrição mudar um pouco entre exportações. O
  separador decimal segue a regra do CSV, e valor em dúvida aparece na prévia.
  Arquivo cortado no meio também avisa na prévia. Arquivo inválido ou sem
  transações mostra um erro claro, igual ao CSV.
- **Importar vários arquivos de uma vez.** Escolher ou arrastar até 12
  arquivos (CSV e OFX misturados) de uma vez: uma fila mostra o andamento e o
  resultado de cada arquivo (quantas transações novas, quantas duplicadas
  foram ignoradas, ou o motivo do erro — um arquivo inválido não trava os
  outros), com uma única confirmação no fim somando o total. Duplicata entre
  dois arquivos do mesmo lote também é descartada, não só contra o que já
  existia. Cancelar a qualquer momento (inclusive no meio do processamento)
  não soma nada parcialmente.
- **Desfazer uma importação inteira.** O histórico lista cada arquivo importado,
  com a hora, quantas transações entraram e quantas repetidas foram puladas.
  "Desfazer" tira da lista só as que vieram daquele arquivo; se você já corrigiu,
  dividiu, etiquetou ou anotou alguma, ou se outro arquivo também trazia alguma
  delas, pergunta antes. Ctrl+Z traz tudo de volta, com as suas alterações, mesmo
  que o arquivo já tenha sido importado de novo. Transações de antes de o histórico
  existir continuam na lista, sem desfazer em separado.
- **Aviso de transação repetida.** Se uma transação já importada aparecer de
  novo (mesma data, descrição e valor), um aviso aparece na tela de
  conferência antes de confirmar a importação, com a opção de pular as
  repetidas (padrão) ou importar todas mesmo assim. Duas compras iguais no
  mesmo dia não se confundem: vale o identificador do banco, com data e valor,
  ou a quantidade de ocorrências. Sem certeza, a prévia avisa e oferece "Pular
  as parecidas": já vem ligada quando tudo que o arquivo traz de novo é igual
  ao que está na lista, menos no identificador (banco que troca os
  identificadores a cada download). A mesma opção aparece ao importar vários
  arquivos e ao juntar uma cópia de segurança.
- **Oferta de criar regra ao corrigir.** Corrigir a categoria de uma
  transação oferece aplicar a mesma correção de uma vez a todas as outras
  transações com a mesma descrição, não só à que foi corrigida:

  ![Oferta de aplicar a correção a todas as transações com a mesma descrição, mobile 360px](docs/screenshots/mobile-360-oferta-regra.png)

- **Salvar e carregar regras em arquivo.** O painel de regras baixa um
  arquivo `.json` com todas as regras aprendidas e também carrega um arquivo
  salvo antes (mostra quantas regras vão entrar e só substitui as atuais
  depois de confirmar); arquivo com versão de formato desconhecida ou JSON
  corrompido é recusado com um aviso claro, sem mudar nada.
- **Seus dados: baixar e restaurar uma cópia completa.** Um painel próprio
  baixa TUDO (transações, regras, metas, categorias e preferências) num só
  arquivo `.json` com versão, e restaura essa cópia mostrando antes quantas
  transações/regras/categorias/metas vão entrar, com a escolha entre
  substituir tudo ou juntar sem duplicar o que já existe (usa a mesma
  detecção de repetidas da importação). Ao juntar, o orçamento entra se não
  houver um definido, e categoria renomeada continua sendo uma só. Arquivo de versão mais nova que o app
  conhece ou JSON corrompido é recusado com aviso claro, sem mudar nada — é
  assim que os dados presos num navegador vão pra outro aparelho.
- **Metas por categoria.** Cada categoria pode receber um valor opcional de
  meta mensal; uma barra de progresso mostra quanto já foi gasto dela no mês
  e muda de estado (dentro da meta, perto do limite, estourou). O gasto é a
  mesma conta do orçamento e do maior gasto: receita não entra. Com todos os
  meses na tela, vale o mês mais recente, e o painel diz qual é. A meta fala
  do mês inteiro: buscar ou filtrar por valor, etiqueta ou categoria não muda
  o gasto dela:

  ![Metas por categoria com barra de progresso, mobile 360px](docs/screenshots/mobile-360-metas-categoria.png)

- **Orçamento mensal total ("quanto ainda posso gastar").** Além das metas
  por categoria, um orçamento total opcional pro mês inteiro: no topo do
  resumo aparece quanto já foi gasto (receita não entra na conta; estorno
  abate o gasto da categoria), quanto ainda falta e quanto dá pra
  gastar por dia até o fim do mês, com uma barra que muda de estado (dentro,
  apertado ou estourado) sempre em texto e ícone, nunca só a cor. Sem
  orçamento definido, o bloco convida a definir em vez de inventar número, e sem
  transação no mês atual diz até que mês vão os dados e o que importar; um
  mês que já passou não mostra "por dia" (não há resto de mês nele). Entra no
  resumo de impressão e na cópia de segurança:

  ![Orçamento mensal total, mobile 360px](docs/screenshots/mobile-360-orcamento-mes.png)

- **Comparação com o mês anterior.** O resumo mensal mostra as categorias
  que mais subiram e mais caíram em relação ao mês anterior, lado a lado com
  o total de cada uma:

  ![Comparação com o mês anterior, mobile 360px](docs/screenshots/mobile-360-comparativo-mes-anterior.png)

- **Resumo do ano.** "Ver o ano inteiro", em "Últimos meses", abre as categorias
  mês a mês com total e média, o gasto e o saldo de cada mês e, em texto, qual
  foi o mês mais caro. Os números são os mesmos do resumo de cada mês, a média
  conta só os meses com transações e a tela diz quantos são. Dá para trocar de
  ano e imprimir tudo numa folha A4 deitada. No celular, cada categoria abre os
  seus meses:

  ![Resumo do ano, com as categorias mês a mês](docs/screenshots/desktop-resumo-ano.png)

  ![Resumo do ano, mobile 360px](docs/screenshots/mobile-360-resumo-ano.png)

- **Cobranças recorrentes ("Todo mês").** Com 2 ou mais meses importados, o
  resumo detecta assinaturas e cobranças mensais (mesma descrição, valor
  parecido, meses de calendário seguidos) e mostra valor médio, último mês,
  quantos meses seguidos, total mensal e projeção em 12 meses — com aviso
  quando o valor subiu mais de 10% em relação ao mês anterior. Cobranças de
  mesma descrição no mês são somadas, e assinatura sem cobrança no último mês
  importado nem no anterior sai da lista. "Não é
  recorrente" tira o item da lista e a escolha fica guardada.
- **Continuar de onde parou.** Recarregar a página ou voltar outro dia
  mantém transações, regras, categorias, metas e o mês escolhido no filtro —
  tudo salvo no `localStorage` do navegador (ver "Privacidade" no topo).
- **Duas exportações em CSV**, não só uma: as transações visíveis na tela
  (respeitando busca e filtros ativos) e, separadamente, o resumo mensal por
  categoria — ambas com separador `;`, vírgula decimal e BOM UTF-8 pra abrir
  certo no Excel em pt-BR. Texto que a planilha leria como fórmula ganha um
  apóstrofo na frente, retirado ao importar o arquivo de volta. A coluna
  `identificador` evita contar em dobro uma transação dividida reimportada. O
  CSV não devolve divisões, etiquetas, notas nem categorias corrigidas; quando
  há alguma, a tela aponta a cópia de segurança, que guarda tudo.
- **Etiquetas e nota por transação.** Além da categoria, cada transação pode
  receber etiquetas livres (ex.: "viagem", "reembolsável", "casa") e uma nota
  curta, editadas direto na linha, com sugestão das etiquetas já usadas ao
  digitar. A barra de filtros ganha um filtro por etiqueta e o resumo ganha um
  bloco recolhido "Por etiqueta" com o total de cada uma e a opção de renomear
  ou remover uma etiqueta em todas as transações de uma vez. As duas colunas
  entram na exportação em CSV e na cópia de segurança completa.

### Temas claro e escuro

O app respeita o tema do sistema operacional e também deixa trocar
manualmente, com os controles revisados pra funcionar nos dois temas:

| Claro | Escuro | Escuro, com o comparativo do mês anterior |
| --- | --- | --- |
| ![Tema claro, mobile 360px](docs/screenshots/mobile-360-tema-claro.png) | ![Tema escuro, mobile 360px](docs/screenshots/mobile-360-tema-escuro.png) | ![Tema escuro no desktop, mostrando o comparativo com o mês anterior](docs/screenshots/desktop-tema-escuro-comparativo-mes-anterior.png) |

## Stack

- Angular 22 (standalone components, Signals, zero NgModules)
- TypeScript, sem RxJS no caminho principal
- `ng-m3` + `@material/web` — componentes reais, não CSS copiado
- Vitest para testes unitários e de componente
- Playwright (dev-only) para gerar os screenshots de portfólio

## Como rodar

```bash
npm install
npm start           # ng serve — http://localhost:4200
```

No app, clique em **Importar CSV ou OFX** e selecione `public/dados-exemplo.csv`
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

Tamanho do bundle de produção (`npm run build`, medido em 2026-12-24):
**673.90 kB** raw / **144.10 kB** transferência estimada na carga inicial, já com o
service worker da seção "Instalar como app" abaixo, mais uns 26 kB dos textos
do idioma em uso. O outro idioma, o resumo para impressão, o resumo do ano e o painel de
dividir transação só são baixados quando precisam. Fica abaixo do aviso de 700 kB do
`angular.json`, que `scripts/eval_pacote_inicial.py` cobra.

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
├── screenshot-demo.en.png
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

## Funcionalidades e o eval que prova cada uma

Toda função citada acima tem um eval com placar que a confere de verdade
(ver seção "Testes"); nenhuma é promessa sem teste por trás.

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
| Tela em português ou inglês | `scripts/eval_idioma.py` |

## Licença

[MIT](LICENSE).
