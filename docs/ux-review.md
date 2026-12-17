# Revisão de UX — Categorizador de Transações

Revisão feita com uma régua fixa de usabilidade e acessibilidade. Telas
revisadas: 360px (mobile) e desktop (1440px), nos estados "tabela de
transações carregada" e "painel de regras aprendidas".

Todos os achados abaixo foram de severidade **alto** e já **corrigidos**
nesta mesma entrega (card pede correção de alto/médio, não achou nenhum
crítico nem médio à parte destes três).

Contraste de cor **não** gerou achado — os 8 pares texto/fundo realmente
usados em `app.css` foram medidos por script (`scripts/eval_contraste_aa.py`,
WCAG 2.1, luminância relativa a partir dos hex reais de `:host{...}`) e
todos passam AA com folga (mínimo medido: 6.17:1, teto 16.39:1). Score:
**9/9**.

---

## UX-CATEG-1 — Botões de ação da regra com 32px de altura (alvo de toque)

**Achado.** Os botões ↑ / ↓ / Remover da coluna "Ações" do painel de
regras usam `<iu-button size="sm">` (`app.html:260-285`). O design system
(`@israelclucena/core`) aplica a classe `iu-btn--sm` direto no
`<md-outlined-button>` interno, fixando
`--md-outlined-button-container-height: 32px`. Medido com Playwright
(`getBoundingClientRect()`): **64×32px**, abaixo do alvo mínimo de toque
de 44px — e um dos três é "Remover", ação destrutiva e irreversível de
uma regra aprendida.

**Correção.** A variável só é sobrescrevível a partir de um stylesheet
**global** — `app.css` é escopado pelo Angular (`_ngcontent-*`) e não
alcança o template interno de um componente filho; tentativas lá (mesmo
com `!important`) não tinham efeito algum, confirmado medindo antes/depois.
A regra foi movida para `src/styles.css`:

```css
.regra-acoes md-outlined-button.iu-btn--sm {
  --md-outlined-button-container-height: 44px !important;
}
```

Medido depois: **64×44px**.

**Print (depois, painel de regras em 360px):**
`docs/screenshots/mobile-360-regras.png`

---

## UX-CATEG-2 — Tabela de regras estourava a página inteira em 360px

**Achado.** `.tabela-regras` (classe no próprio `<table>`) tinha
`overflow-x: auto` direto no elemento. Uma tabela com `table-layout`
automático ignora overflow ao calcular a própria largura quando o
conteúdo (4 colunas, incl. `<iu-select>` com `min-width: 10rem` × 2 e 3
botões) excede `width: 100%` — ela simplesmente cresce além do
container, sem criar uma scrollbar interna. Medido com Playwright
**antes** da correção: `document.documentElement.scrollWidth = 796` vs
`window.innerWidth = 360` — a **página inteira** (não só a tabela)
precisava de scroll horizontal pra ver "Categoria"/"Ações".

**Correção.** Abaixo de 640px, `.tabela-regras` (e `.tabela-transacoes`,
ver UX-CATEG-3) vira lista empilhada via CSS: `table/tbody/tr/td` passam
a `display: block`, o `<thead>` fica visualmente oculto (mesma técnica
`.apenas-leitor-de-tela` já usada no projeto), e cada `<td>` ganha um
atributo `data-label` (adicionado em `app.html`, sem mudar `data-testid`
nem estrutura de dados) que vira rótulo via `content: attr(data-label)`.
O rótulo redundante "Ações" ao lado dos 3 botões (que já têm `ariaLabel`
próprio) foi ocultado — sem isso a linha ainda estourava por ~6px.

Medido depois: `scrollWidth = clientWidth = 310` (0 overflow) na tabela;
`docScrollWidth (360) = innerWidth (360)` na página; axe-core
(`wcag2a`+`wcag2aa`) roda **0 violações sérias/críticas** na tela
convertida — a mudança de `display` não quebrou a árvore de
acessibilidade.

**Print (depois, lista empilhada em 360px):**
`docs/screenshots/mobile-360-regras.png`

---

## UX-CATEG-3 — Tabela de transações exigia scroll horizontal em 360px

**Achado.** `.painel-tabela` já continha o próprio overflow (ao
contrário de UX-CATEG-2), mas a tabela em si media
`scrollWidth = 495px` contra `clientWidth = 310px` em 360px — 185px da
linha ficavam fora da área visível, incluindo boa parte do `<iu-select>`
de categoria, que é a ação principal da tela (corrigir a categoria
sugerida).

**Correção.** Mesma conversão lista-empilhada do UX-CATEG-2. A célula de
categoria especificamente passa a layout de coluna (rótulo acima do
select) e o `<iu-select>` ganha `width: 100%; min-width: 0` nesse
breakpoint, em vez do `min-width: 10rem` fixo que não cabia ao lado do
rótulo.

Medido depois: `scrollWidth = clientWidth = 310` (0 overflow), checado na
1ª e na última linha renderizada.

**Print (depois, lista empilhada em 360px, rolada até a tabela):**
`docs/screenshots/mobile-360-tabela-transacoes-lista.png`

---

## Verificação (Protocolo Gerador-Avaliador — passe de avaliador cético)

Critérios definidos antes de corrigir: (1) alvo de toque ≥44px medido em
pixels reais, não CSS declarado; (2) 0 overflow horizontal em 360px,
medido via `scrollWidth`/`clientWidth`/`document.documentElement.scrollWidth`;
(3) 0 violação séria/crítica de axe-core na tela convertida; (4) `ng test`
inteiro continua 100%; (5) contraste AA conferido por script.

- `npm test -- --watch=false` → **119/119 passaram** (suite inteira, não
  só os casos tocados).
- `node scripts/e2e-acessibilidade-teclado.mjs` → os 2 checks de
  acessibilidade (axe wcag2a/wcag2aa nas 2 telas + foco visível por
  teclado) continuam **OK**. 3 checks do fluxo de correção por teclado
  falharam (`select de categoria com data-testid` retorna `undefined`) —
  **confirmado pré-existente, não é regressão desta mudança**: revertido
  temporariamente `app.html`/`app.css`/`styles.css` pro estado do commit
  anterior (via `git show HEAD~1:...`) e rodado o mesmo script — falha
  idêntica, byte a byte, sem minhas mudanças presentes. Fora do escopo
  deste card (não mexe em seleção de categoria nem em teclado); registrar
  como pendência à parte.
- `python3 scripts/eval_contraste_aa.py` → **9/9**.
- Medição Playwright dedicada (antes/depois, script descartável fora do
  repo) nos 3 achados acima → todos os números batem com o que está
  descrito em cada achado.
- Zero-serving: todo `ng serve` disparado pelos scripts de medição foi
  confirmado morto (`ps aux` limpo) antes de fechar a sessão.

---

## Revisão 2 — Primeira visita (card `saas-primeiro-uso-em-60-segundos`)

Escopo diferente da Revisão 1: não telas já carregadas, e sim o fluxo que
quem abre a tela pela 1ª vez realmente percorre — estado vazio → clicar
"Carregar dados de exemplo" → resumo — **sem ler este README**. 3 achados, todos severidade
**médio**, todos corrigidos nesta entrega.

- **UX-CATEG-4** (`nng-c8`) — botão destrutivo "Apagar tudo" aparecia já
  na 1ª visita, com nada pra apagar. Corrigido: só renderiza quando há
  transação, regra aprendida ou categoria já diferente do padrão semeado
  (`existeAlgoParaApagar()`, `app.ts`).
- **UX-CATEG-5** (`nng-c17`) — rótulo do número principal do resumo
  ("total geral das transações importadas") não dizia que é saldo líquido
  (créditos + débitos somados). Corrigido: "saldo total (entradas −
  saídas)" — mesmo cálculo, mesmo testid, só a frase.
- **UX-CATEG-6** (`nng-c10`) — texto do passo 1 da Ajuda dava a entender
  que "carregar os dados de exemplo" era uma opção dentro do diálogo de
  "Importar CSV" (são botões distintos). Corrigido: frase separa as duas
  ações.



**Verificação:**
- `npm test -- --watch=false` → **232/232**.
- `node scripts/e2e-acessibilidade-teclado.mjs` → **15/15** (ajustado: o
  check de foco visível no estado vazio usa `link-exemplo` como alvo em
  vez de `.botao-apagar-tudo`, que saiu do tab order ali — mesma
  verificação, halo de foco nativo).
- `node scripts/e2e-dados-exemplo.mjs` → **12/12**.
- `python3 scripts/eval_estados_vazio_erro_carregando.py` → **10/10**.
- `npm run verificar:ci` (lint + test + build) → verde.
