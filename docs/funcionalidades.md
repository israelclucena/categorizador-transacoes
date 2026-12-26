# O que o app faz

[English version](features.en.md) · [Voltar ao README](../README.md)

Em 3 quadros:

| 1. Importar | 2. Corrigir | 3. Resumo |
| --- | --- | --- |
| ![Tela de importar: CSV de exemplo escolhido, painel de conferência do formato detectado aberto antes de confirmar](screenshots/fluxo-completo-1-importar.png) | ![Tela de corrigir: categoria de uma transação trocada manualmente no iu-select, selo "corrigida" visível na linha](screenshots/fluxo-completo-3-corrigir.png) | ![Tela de resumo: folha de resumo mensal pronta pra impressão, com total do mês, por categoria e maiores gastos](screenshots/fluxo-completo-5-resumo.png) |

![GIF do fluxo completo: importar, categorizar, corrigir e exportar](screenshots/fluxo-completo.gif)

| Mobile (360px) — importado | Mobile (360px) — regra aprendida | Mobile (360px) — categorias | Desktop — corrigido | Desktop — resumo mensal p/ impressão |
| --- | --- | --- | --- | --- |
| ![Mobile 360px, CSV importado](screenshots/mobile-360-importado.png) | ![Mobile 360px, painel de regras](screenshots/mobile-360-regras.png) | ![Mobile 360px, painel de categorias](screenshots/mobile-360-categorias.png) | ![Desktop, transação corrigida](screenshots/desktop-corrigido.png) | ![Desktop, resumo mensal pronto pra imprimir](screenshots/desktop-resumo-mensal.png) |

O fluxo: importar um extrato → categorização automática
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

A tela nunca fica em branco: vazio, carregando e erro são estados
explícitos (não telas quebradas) — spec completa em
[`estados.md`](estados.md), com screenshots próprios em
`screenshots/mobile-360-vazio.png`, `mobile-360-carregando.png` e
`mobile-360-erro.png`.

Um painel **Como usar** (4 passos: importar, conferir, corrigir,
exportar) abre sozinho na primeira visita no computador (nunca em tela de toque) e reabre pelo botão **Ajuda**
no cabeçalho ou pelo atalho `?`. Ele documenta a **revisão por teclado**
da lista de transações: a tabela inteira é uma parada só de `Tab`,
`↑`/`↓` move o foco entre as linhas, `←`/`→` entre as colunas, `Enter`
abre a edição da linha na troca de categoria (com `Tab` pra dividir,
etiquetar e anotar) e `Esc` sai dela. Também documenta o atalho de
**desfazer** (`Ctrl`/`Cmd`+`Z`, desfaz a última correção de categoria ou
edição/remoção de regra). Fecha com `Esc`, com o botão de fechar ou
clicando fora do painel:

![Painel de ajuda mobile: 4 passos de uso e tabela de atalhos de teclado, incluindo ↑/↓ para revisão por teclado e Ctrl+Z para desfazer](screenshots/mobile-360-ajuda.png)

## O que mais ele faz

- **Resumo por categoria.** Abaixo da tabela de transações, um gráfico de
  barras mostra o peso de cada categoria (valor e percentual ao lado de cada
  barra) com os mesmos filtros da lista. A tabela equivalente, com a
  quantidade de transações, fica atrás de "Ver como tabela", e as metas ficam
  no mesmo bloco:

  ![Gráfico de barras por categoria, mobile 360px](screenshots/mobile-360-grafico-categoria.png)

- **Vários formatos de extrato aceitos.** Além do CSV no formato padrão, a
  importação lida com linhas de preâmbulo antes da tabela, separador por vírgula, ponto e vírgula ou tabulação, arquivos em UTF-8, UTF-16 ou Latin-1 e ano com 2 dígitos, e aponta exatamente qual coluna faltou
  quando o arquivo não bate com o esperado — sem pedir pra reformatar o
  extrato manualmente antes de importar. Lê campos entre aspas, símbolo de moeda, milhar em qualquer estilo e negativo escrito como `-20,00`, `(20,00)` ou `20,00-`, decidindo o separador decimal pela coluna
  inteira. Uma coluna "Tipo" com D/C dá o sinal ao valor que vem sem ele, e
  linha sem essa marca é recusada em vez de virar receita. O
  que continua em dúvida (`1.234` sozinho) não é adivinhado: a prévia mostra
  quantas linhas foram ignoradas, quais e por quê. Linhas de saldo do extrato
  também ficam de fora, com o motivo. Quando a data pode ser dia/mês ou mês/dia, a prévia mostra como ela foi lida
  e deixa trocar; se alguma só existe com o mês na frente (`12/15/2026`), o app lê assim e avisa.
- **Importação de extrato OFX.** O mesmo botão de importar aceita `.ofx` dos
  dois formatos usados pelos bancos — 1.x (SGML) e 2.x (XML) — lendo data,
  descrição, valor e o identificador da transação (FITID); o identificador
  também entra na detecção de repetidas, então reimportar o mesmo extrato não
  dobra a lista mesmo se a descrição mudar um pouco entre exportações. O
  separador decimal segue a regra do CSV, e valor em dúvida aparece na prévia.
  Arquivo cortado no meio, data que não existe e lançamento sem descrição também são avisados na prévia. Arquivo inválido ou sem
  transações mostra um erro claro, igual ao CSV.
- **Importar vários arquivos de uma vez.** Escolher ou arrastar até 12
  arquivos (CSV e OFX misturados) de uma vez: uma fila mostra o andamento e o
  resultado de cada arquivo (quantas transações novas, quantas duplicadas
  foram ignoradas, ou o motivo do erro — um arquivo inválido não trava os
  outros), com uma única confirmação no fim somando o total. Duplicata entre
  dois arquivos do mesmo lote também é descartada, não só contra o que já
  existia. Cancelar a qualquer momento (inclusive no meio do processamento)
  não soma nada parcialmente.
- **Extratos grandes.** 5.000 linhas importam e recarregam em menos de 3 segundos e são filtradas em menos de 300 ms. A tabela mostra 50 linhas por vez, mas teclado, soma, exportação e contagem para o leitor de tela valem para a lista inteira.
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

  ![Oferta de aplicar a correção a todas as transações com a mesma descrição, mobile 360px](screenshots/mobile-360-oferta-regra.png)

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

  ![Metas por categoria com barra de progresso, mobile 360px](screenshots/mobile-360-metas-categoria.png)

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

  ![Orçamento mensal total, mobile 360px](screenshots/mobile-360-orcamento-mes.png)

- **Comparação com o mês anterior.** O resumo mensal mostra as categorias
  que mais subiram e mais caíram em relação ao mês anterior, lado a lado com
  o total de cada uma:

  ![Comparação com o mês anterior, mobile 360px](screenshots/mobile-360-comparativo-mes-anterior.png)

- **Resumo do ano.** "Ver o ano inteiro", em "Últimos meses", abre as categorias
  mês a mês com total e média, o gasto e o saldo de cada mês e, em texto, qual
  foi o mês mais caro. Os números são os mesmos do resumo de cada mês, a média
  conta só os meses com transações e a tela diz quantos são. Dá para trocar de
  ano e imprimir tudo numa folha A4 deitada. No celular, cada categoria abre os
  seus meses:

  ![Resumo do ano, com as categorias mês a mês](screenshots/desktop-resumo-ano.png)

  ![Resumo do ano, mobile 360px](screenshots/mobile-360-resumo-ano.png)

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

## Temas claro e escuro

O app respeita o tema do sistema operacional e também deixa trocar
manualmente, com os controles revisados pra funcionar nos dois temas:

| Claro | Escuro | Escuro, com o comparativo do mês anterior |
| --- | --- | --- |
| ![Tema claro, mobile 360px](screenshots/mobile-360-tema-claro.png) | ![Tema escuro, mobile 360px](screenshots/mobile-360-tema-escuro.png) | ![Tema escuro no desktop, mostrando o comparativo com o mês anterior](screenshots/desktop-tema-escuro-comparativo-mes-anterior.png) |
