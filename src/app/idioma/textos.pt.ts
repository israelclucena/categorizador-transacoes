/**
 * Todos os textos da tela em português. O formato deste objeto é o contrato: `textos.en.ts` precisa ter
 * exatamente as mesmas chaves (o compilador e `textos.spec.ts` conferem). Dado da pessoa — descrição,
 * etiqueta, nota, categoria criada por ela — entra por parâmetro e nunca é traduzido.
 */
const transacoes = (quantidade: number) => `${quantidade} ${quantidade === 1 ? 'transação' : 'transações'}`;
/** Texto que em português não muda com a quantidade, mas muda em outro idioma. */
const invariavel =
  (texto: string): ((quantidade: number) => string) =>
  () =>
    texto;

export const PT = {
  app: {
    titulo: 'Categorizador de Transações',
    nomeCurto: 'Categorizador',
    manifesto: 'manifest.webmanifest',
  },
  idioma: {
    escolher: 'Idioma',
    mudou: 'O app agora está em português.',
    naoCarregou: 'Não foi possível carregar o português. Confira a conexão e tente de novo.',
  },
  /** Nome mostrado de cada categoria de fábrica. A chave é o nome guardado, que não muda com o idioma. */
  categoriasPadrao: {
    Alimentação: 'Alimentação',
    Transporte: 'Transporte',
    Moradia: 'Moradia',
    Lazer: 'Lazer',
    Saúde: 'Saúde',
    Salário: 'Salário',
    Outros: 'Outros',
  },
  comum: {
    cancelar: 'Cancelar',
    categoria: 'Categoria',
    data: 'Data',
    descricao: 'Descrição',
    valor: 'Valor',
    total: 'Total',
    mes: 'Mês',
    acoes: 'Ações',
    categorias: 'Categorias',
    transacoes,
    todosOsMeses: 'todos os meses',
    baixarCopia: 'Baixar cópia',
    baixarCsvExemplo: 'Baixar CSV de exemplo',
    naoFoiPossivelLer: 'Não foi possível ler o arquivo selecionado.',
    valorInvalido: (texto: string, oQue: string, atual: string | null) =>
      `"${texto}" não é um valor em reais, então ${oQue} ${atual === null ? 'continua sem valor' : `continua em ${atual}`}. Escreva só o número, como 1.234,56.`,
  },
  cabecalho: {
    privacidade: 'Dados guardados só neste navegador.',
    desfazer: 'Desfazer',
    desfazerDescricao: 'Desfazer a última correção ou edição de regra (Ctrl+Z)',
    temaClaro: 'Tema claro',
    temaEscuro: 'Tema escuro',
    mudarParaClaro: 'Mudar para tema claro',
    mudarParaEscuro: 'Mudar para tema escuro',
    ajuda: 'Ajuda',
    ajudaDescricao: 'Ajuda: como usar e atalhos de teclado (atalho: ?)',
    importarArquivo: 'Importar arquivo',
    importar: 'Importar CSV ou OFX',
    pularParaTransacoes: 'Pular para as transações',
    baixarCopiaDaTela: 'Baixar cópia de tudo que está na tela',
    abrindoResumo: 'Abrindo o resumo…',
    resumoNaoAbriu: 'Não foi possível abrir o resumo. Confira a conexão e recarregue a página.',
    carregandoArquivo: 'Carregando arquivo…',
    novaVersao: 'Nova versão disponível: recarregar',
    recarregar: 'Recarregar',
  },
  armazenamento: {
    indisponivel:
      'Armazenamento deste navegador está indisponível (aba privada?) — os dados não serão salvos ao fechar a aba.',
    indisponivelAgora: 'Armazenamento deste navegador está indisponível — os dados não serão salvos ao fechar a aba.',
    corrompido: 'Dados salvos neste navegador ficaram corrompidos e foram ignorados. O conteúdo original continua guardado.',
    naoSalvo:
      'Não foi possível salvar: armazenamento cheio ou bloqueado. As últimas mudanças estão só nesta aba. Baixe uma cópia para não perder nada.',
    versaoNova: 'Dados salvos por uma versão mais nova do app foram ignorados. O conteúdo original continua guardado.',
    transacoesInvalidas:
      'Algumas transações salvas estavam com formato inválido e foram ignoradas. O conteúdo original continua guardado.',
    regrasInvalidas: 'Algumas regras salvas estavam com formato inválido e foram ignoradas. O conteúdo original continua guardado.',
    categoriasInvalidas:
      'Algumas categorias salvas estavam com formato inválido e foram ignoradas. O conteúdo original continua guardado.',
    metasInvalidas: 'Algumas metas salvas estavam com formato inválido e foram ignoradas. O conteúdo original continua guardado.',
  },
  ajuda: {
    titulo: 'Como usar',
    fechar: 'Fechar ajuda',
    passo1: '1. Importe',
    passo1Texto:
      'Clique em “Importar CSV ou OFX” e escolha o extrato. Sem um extrato à mão? Use o botão “Carregar dados de exemplo” na tela inicial.',
    passo2: '2. Confira',
    passo2Texto: 'Veja o formato detectado e a pré-visualização das linhas antes de confirmar a importação.',
    passo3: '3. Corrija',
    passo3Texto: 'Ajuste a categoria errada no seletor da linha — a correção vira uma regra aprendida para a próxima vez.',
    passo4: '4. Exporte',
    passo4Texto: 'Baixe o CSV categorizado com o botão “Exportar CSV”, acima da lista de transações.',
    atalhos: 'Atalhos de teclado',
    linhas: 'Na lista de transações, mover o foco entre as linhas',
    colunas: 'Andar entre as colunas da linha',
    editarAntesDoTab: 'Editar a linha e trocar a categoria;',
    editarDepoisDoTab: 'vai para os outros campos',
    desfazer: 'Desfazer a última correção, edição de regra ou retirada de uma importação',
    abrirOuFechar: 'Abrir ou fechar esta ajuda',
    sair: 'Sair da edição da linha ou fechar esta ajuda',
  },
  conferencia: {
    rotulo: 'Conferência de colunas antes de importar',
    titulo: 'Confira o formato detectado',
    separador: 'Separador',
    pontoEVirgula: 'ponto e vírgula (;)',
    virgula: 'vírgula (,)',
    arquivoOfx: 'Arquivo OFX versão',
    linhasEncontradas: (quantidade: number) => `${quantidade} linha(s) de dados encontrada(s).`,
    colunaDoArquivo: 'Coluna do arquivo',
    campoIdentificado: 'Campo identificado',
    previa: 'Pré-visualização',
    /** Vem depois da quantidade, em destaque. */
    repetidas: invariavel(
      'já estava(m) na lista (mesma data e valor de uma transação já importada, com o mesmo identificador ou a mesma descrição).',
    ),
    oQueFazerComRepetidas: 'O que fazer com as repetidas?',
    pularRepetidas: 'Pular as repetidas (padrão)',
    importarTodas: 'Importar todas mesmo assim',
    confirmar: 'Confirmar importação',
    campos: {
      data: 'Data',
      descricao: 'Descrição',
      valor: 'Valor',
      debito: 'Débito',
      credito: 'Crédito',
      tipo: 'Tipo (débito ou crédito)',
    },
  },
  parecidas: {
    /** Vem depois da quantidade, em destaque. */
    texto: invariavel('parecida(s) com transações da lista, mas com identificador, nome, valor ou sinal diferente.'),
    pular: 'Pular as parecidas',
    explicacaoCopia:
      'Deixe ligado se a cópia tiver o mesmo extrato que já está aqui; desligue se forem compras diferentes.',
    explicacaoArquivo: 'Deixe ligado se for o mesmo extrato baixado de novo; desligue se forem compras diferentes.',
  },
  ignoradas: {
    /** Vem depois da quantidade, em destaque. */
    titulo: (quantidade: number): string => (quantidade === 1 ? 'linha ignorada' : 'linhas ignoradas'),
    linha: (linha: number, motivo: string) => `Linha ${linha}: ${motivo}`,
    eMais: (resto: number) => `e mais ${resto}`,
    resumo: (total: number, citadas: { linha: number; motivo: string }[], resto: number) =>
      `${total === 1 ? '1 linha ignorada' : `${total} linhas ignoradas`}: ` +
      `${citadas.map(({ linha, motivo }) => `linha ${linha}, ${motivo}`).join('; ')}${resto > 0 ? `; e mais ${resto}` : ''}.`,
  },
  motivos: {
    faltamColunas: (tem: number, precisa: number) => `faltam colunas (tem ${tem}, precisa de ${precisa})`,
    colunasDemais: 'tem mais colunas que o cabeçalho; valor ou descrição com separador precisa estar entre aspas',
    centavosSoltos: (valor: string, seguinte: string) =>
      `valor "${valor}" seguido de "${seguinte}": se são os centavos, o valor precisa estar entre aspas`,
    descricaoVazia: 'descrição vazia',
    linhaDeSaldo: 'linha de saldo do extrato, não é uma transação',
    valorVazio: 'valor vazio',
    debitoECreditoVazios: 'débito e crédito vazios',
    debitoECreditoJuntos: 'débito e crédito preenchidos na mesma linha',
    debitoNegativo: (texto: string) => `débito "${texto}" negativo numa coluna que também tem positivos`,
    tipoIndefinido: (tipo: string) => `tipo "${tipo}" não diz se o valor é débito ou crédito`,
    positivoComoDebito: (valor: string) =>
      `valor "${valor}" positivo marcado como débito, mas os outros débitos são negativos`,
    negativoComTipo: (valor: string, tipo: string) =>
      `valor "${valor}" negativo marcado como "${tipo}", mas o arquivo usa valores sem sinal`,
    dataVazia: 'data vazia',
    dataNaoReconhecida: (data: string) => `data "${data}" em formato não reconhecido`,
    dataAmbigua: (data: string) => `data "${data}" ambígua: o arquivo parece usar mês/dia/ano`,
    dataNaoExiste: (data: string) => `data "${data}" não existe`,
    valorNaoReconhecido: (valor: string) => `valor "${valor}" não reconhecido`,
    valorAmbiguo: (valor: string, comoMilhar: string, inteiro: string, decimais: string) =>
      `valor "${valor}" ambíguo: pode ser ${comoMilhar} ou ${inteiro},${decimais}`,
    lancamentoIncompleto: 'lançamento incompleto: o arquivo parece cortado',
    arquivoTerminaAntes: 'o arquivo termina antes do fim: podem faltar lançamentos',
    lancamentoSemData: 'lançamento sem data reconhecida',
    lancamentoSemValor: 'lançamento sem valor',
  },
  importacao: {
    arquivoIlegivel:
      'Não foi possível ler o arquivo selecionado. Verifique se é um arquivo de texto (.csv) e tente novamente.',
    exemploNaoCarregou:
      'Não foi possível carregar o CSV de exemplo automaticamente. Use o link "Baixar CSV de exemplo" abaixo e importe o arquivo baixado.',
    colunasNaoReconhecidas: (faltando: string[]) =>
      `Não foi possível reconhecer as colunas do CSV. Faltou encontrar: ${faltando.join(', ')}.`,
    cabecalhoPrecisa: 'O cabeçalho precisa ter data, descrição e valor (ou débito e crédito separados).',
    faltando: {
      arquivoVazio: 'o arquivo está vazio',
      data: 'data',
      descricao: 'descrição',
      valor: 'valor',
      debito: 'débito',
      credito: 'crédito',
      valorOuDebitoECredito: 'valor (ou débito e crédito separados)',
      semCredito: 'crédito (achei débito, mas falta a coluna de crédito)',
      semDebito: 'débito (achei crédito, mas falta a coluna de débito)',
      duvidoso: (campo: string, colunas: string[]) =>
        `${campo} (há mais de uma coluna possível: ${colunas.map((nome) => `"${nome}"`).join(' e ')}; deixe só a que quer importar)`,
    },
    csvSemLinhas: 'CSV sem linhas de dados válidas para importar.',
    csvVazio:
      'CSV vazio ou sem linhas válidas. Verifique se a primeira linha é o cabeçalho e as demais seguem o formato data,descricao,valor — por exemplo: 2026-01-05,Mercado,-45.90.',
    ofxSemTransacoes:
      'Não foi possível encontrar transações no arquivo OFX. Verifique se é um extrato OFX válido (versão 1.x ou 2.x) e se não está truncado.',
    ofxVazio: 'Arquivo OFX sem transações válidas para importar.',
    lotePuladas: (quantidade: number) =>
      `${quantidade} transação(ões) do lote não entraram de novo: já tinham sido importadas enquanto ele esperava a confirmação.`,
  },
  lote: {
    rotulo: 'Importar vários arquivos de uma vez',
    titulo: 'Importar vários arquivos',
    escolher: 'Escolher arquivos',
    arraste: (limite: number) => `ou arraste até ${limite} arquivos CSV ou OFX para cá`,
    alemDoLimite: (quantidade: number, limite: number) =>
      `${quantidade} arquivo(s) além do limite de ${limite} foram ignorados nesta seleção.`,
    importando: (quantidade: number) => `Importando ${quantidade} arquivo(s)`,
    processando: 'processando…',
    erro: (motivo: string) => `erro — ${motivo}`,
    item: (novas: number, repetidas: number) => `${novas} nova(s), ${repetidas} duplicada(s) ignorada(s)`,
    total: 'Total:',
    novas: invariavel('nova(s),'),
    repetidas: invariavel('duplicada(s) ignorada(s),'),
    comErro: invariavel('arquivo(s) com erro'),
    parecidas: (quantidade: number, destino: 'puladas' | 'mantidas' | null) =>
      `, ${quantidade} parecida(s) com transações já importadas${destino === null ? '' : destino === 'puladas' ? ', pulada(s)' : ', mantida(s): confira'}`,
    ignoradas: (quantidade: number) => `, ${quantidade} linha(s) ignorada(s)`,
    confirmar: 'Confirmar importação do lote',
    arquivoIlegivel: 'Não foi possível ler o arquivo.',
    arquivoCorrompido: 'Não foi possível ler o arquivo. Verifique se não está corrompido.',
    anuncioArquivo: (posicao: number, total: number, nome: string, resultado: string) =>
      `Arquivo ${posicao} de ${total}, ${nome}: ${resultado}.`,
    anuncioErro: (motivo: string) => `erro, ${motivo}`,
    concluido: (novas: number, repetidas: number, erros: number, extras: string) =>
      `Lote concluído: ${novas} nova(s), ${repetidas} duplicada(s) ignorada(s), ${erros} arquivo(s) com erro${extras}.`,
  },
  vazio: {
    titulo: 'Descubra para onde foi o seu dinheiro',
    antesDasColunas: 'Nenhuma transação importada ainda. Importe um CSV com as colunas',
    colunas: 'data,descricao,valor',
    depoisDasColunas: 'ou use os dados de exemplo para ver o fluxo completo.',
    carregarExemplo: 'Carregar dados de exemplo',
    /** Em `public/`. */
    arquivoExemplo: 'dados-exemplo.csv',
    comoFunciona: 'Como funciona',
    passo1: '1. Importe um CSV de extrato',
    passo1Texto: 'Confira o formato detectado antes de confirmar.',
    passo2: '2. Revise as categorias sugeridas',
    passo2Texto: 'Cada correção vira uma regra para as próximas importações.',
    passo3: '3. Exporte o CSV categorizado',
    passo3Texto: 'Nenhum dado sai do seu navegador.',
  },
  resumo: {
    rotulo: 'Resumo do que foi importado',
    saldo: 'Saldo total',
    saldoTexto: (quantidade: number) => `Entradas menos saídas de ${transacoes(quantidade)}.`,
    maiorGasto: 'Maior gasto',
    /** Vem depois do nome da categoria, em destaque. */
    maiorGastoEm: (quantidade: number) => `, em ${transacoes(quantidade)}`,
    nenhumGasto: 'Nenhum gasto no que foi importado.',
  },
  orcamento: {
    tituloMesAtual: (mes: string) => `Quanto ainda posso gastar em ${mes}`,
    titulo: (mes: string) => `Orçamento de ${mes}`,
    semTransacoes: (mes: string) => `Ainda não há transações de ${mes}.`,
    vaoAte: (mes: string) => `As que você importou vão até ${mes}.`,
    importeOExtrato: 'Importe o extrato deste mês para acompanhar o gasto.',
    convite: 'Defina quanto quer gastar por mês e veja aqui quanto ainda sobra.',
    nenhum: 'Nenhum orçamento definido.',
    estourouEm: 'Estourou em',
    aindaDaPraGastar: 'Ainda dá pra gastar',
    sobrou: 'Sobrou',
    gastoAteAgora: 'Gasto até agora',
    gastoNoMes: 'Gasto no mês',
    porDia: 'Por dia até o fim do mês',
    percentualDe: (percentual: string, orcamento: string) => `${percentual}% de ${orcamento}`,
    campo: 'Orçamento mensal total (R$)',
    semOrcamento: 'Sem orçamento',
    semOrcamentoDefinido: 'Sem orçamento definido.',
    barra: (gasto: string, orcamento: string, percentual: string, estado: string) =>
      `Gastou ${gasto} de um orçamento de ${orcamento} (${percentual} por cento). ${estado}.`,
    noAviso: 'o orçamento',
    estados: {
      'sem-orcamento': 'Sem orçamento definido',
      dentro: 'Dentro do orçamento',
      apertado: 'Apertado',
      estourado: 'Estourado',
    },
  },
  metas: {
    titulo: 'Metas por categoria',
    explicacao: (mes: string) =>
      `Quanto você já gastou da meta mensal em ${mes}: o mês escolhido no filtro ou, com todos os meses, o mais recente. Conta o mês inteiro, mesmo com outros filtros ligados. Deixe em branco para não acompanhar.`,
    semMeta: 'Sem meta',
    campo: (categoria: string) => `Meta mensal para ${categoria}`,
    noAviso: (categoria: string) => `a meta de ${categoria}`,
    situacao: (gasto: string, meta: string, percentual: string) => `${gasto} de ${meta} (${percentual}%)`,
    barraSemMeta: (categoria: string) => `${categoria}: sem meta definida.`,
    barra: (categoria: string, gasto: string, mes: string | null, meta: string, percentual: string, estado: string) =>
      `${categoria}: gastou ${gasto}${mes === null ? '' : ` em ${mes}`} de uma meta de ${meta} (${percentual} por cento). ${estado}.`,
    estados: {
      'sem-meta': 'Sem meta definida',
      dentro: 'Dentro da meta',
      perto: 'Perto da meta',
      acima: 'Acima da meta',
    },
  },
  lista: {
    titulo: 'Transações',
    exportarCsv: 'Exportar CSV',
    baixarResumo: 'Baixar resumo',
    resumoParaImpressao: 'Resumo do mês para impressão',
    exportaSoFiltradas: 'Exporta só as transações filtradas, não a lista inteira.',
    csvIncompleto:
      'Divisões, etiquetas, notas e categorias corrigidas não voltam ao importar este CSV. Para guardar tudo, use a cópia de segurança.',
    baixarCopiaDeSeguranca: 'Baixar cópia de segurança',
    exportandoFiltradas: (quantidade: number, total: number) =>
      `Exportando ${quantidade} de ${total} transações (só o recorte filtrado).`,
    exportandoTodas: (quantidade: number) => `Exportando todas as ${quantidade} transações.`,
    arquivoTransacoes: 'transacoes-categorizadas',
    arquivoResumo: 'resumo-mensal-categorias',
    painel: 'Transações importadas',
    nenhumaComFiltros: 'Nenhuma transação encontrada com estes filtros.',
    tabela: 'Lista de transações',
    comoNavegar:
      'Use as setas para cima e para baixo para mover entre as linhas e para os lados para ler cada coluna. Enter edita a linha, Tab anda entre os campos dela e Esc sai da edição.',
    etiquetas: 'Etiquetas',
    nota: 'Nota',
    linha: (data: string, descricao: string, valor: string, categoria: string) =>
      `${data} — ${descricao}, ${valor}, categoria ${categoria}`,
    dividida: 'dividida',
    divididaDescricao: 'dividida: transação em várias categorias',
    editada: 'editada',
    editadaDescricao: 'editada: categoria corrigida manualmente',
    desfazerDivisao: 'Desfazer divisão',
    desfazerDivisaoDe: (descricao: string) => `Desfazer divisão de ${descricao}`,
    dividir: 'Dividir',
    dividirEm: (descricao: string) => `Dividir ${descricao} em categorias`,
    notaDe: (descricao: string) => `Nota de ${descricao}`,
    divisaoNaoAbriu: 'Não foi possível abrir a divisão. Recarregue a página.',
    etiquetasDe: (descricao: string) => `Etiquetas de ${descricao}`,
    novaEtiqueta: '+ etiqueta',
    novaEtiquetaPara: (descricao: string) => `Nova etiqueta para ${descricao}`,
  },
  filtros: {
    painel: 'Buscar e filtrar transações',
    buscar: 'Buscar por descrição',
    exemplo: 'Ex.: uber, mercado...',
    todosOsMeses: 'Todos os meses',
    mais: (comEtiqueta: boolean) => `Filtrar por categoria${comEtiqueta ? ', etiqueta' : ''} e valor`,
    categoria: 'Categoria (uma ou mais; as setas andam entre elas)',
    soSemCategoria: 'Só sem categoria',
    soSemCategoriaDescricao: 'Só sem categoria — mostra só as transações sem categoria (Outros)',
    etiqueta: 'Etiqueta (uma ou mais)',
    valor: 'Valor (saídas são negativas)',
    minimo: 'Mínimo',
    maximo: 'Máximo',
    semMinimo: 'Sem mínimo',
    semMaximo: 'Sem máximo',
    /** Vem antes do saldo. */
    resumo: (quantidade: number) => `${transacoes(quantidade)}, saldo de`,
    limpar: 'Limpar filtros',
    limparDescricao: 'Limpar filtros de busca, categoria, sem categoria, valor e mês',
  },
  divisao: {
    rotulo: (descricao: string) => `Dividir transação: ${descricao}`,
    titulo: (descricao: string) => `Dividir "${descricao}"`,
    valorTotal: 'Valor total:',
    valorDaParte: (numero: number) => `Valor da parte ${numero}`,
    resto: (numero: number) => `Parte ${numero} (resto calculado):`,
    adicionar: '+ Adicionar parte',
    adicionarDescricao: 'Adicionar parte à divisão',
    remover: '- Remover parte',
    removerDescricao: 'Remover parte da divisão (a última)',
    confirmar: 'Confirmar divisão',
    erroValor: 'Informe um valor numérico para cada parte.',
    erroQuantidade: (minimo: number, maximo: number) => `A divisão precisa ter entre ${minimo} e ${maximo} partes.`,
    erroCategoria: 'Escolha uma categoria para cada parte.',
    erroSinal: 'Cada parte precisa de um valor diferente de zero e do mesmo sinal da transação original.',
    erroSoma: 'A soma das partes precisa ser igual ao valor total da transação.',
  },
  ofertaRegra: {
    rotulo: 'Oferta de regra',
    pergunta: (trecho: string, quantidade: number) => `Aplicar a todas com "${trecho}"? (${transacoes(quantidade)})`,
    criar: 'Criar regra',
    agoraNao: 'Agora não',
    anuncio: (trecho: string, quantidade: number) =>
      `Aplicar a todas com "${trecho}"? (${transacoes(quantidade)}). Use o botão "Criar regra" ou "Agora não".`,
  },
  porCategoria: {
    rotulo: 'Resumo por categoria do recorte',
    titulo: 'Resumo por categoria',
    explicacao: 'Do maior valor para o menor, com os mesmos filtros da lista de transações.',
    nenhuma: 'Nenhuma transação neste recorte.',
    verTabela: 'Ver como tabela, com a quantidade',
    legenda:
      'Total, quantidade e percentual por categoria do recorte atual. Atualiza ao corrigir a categoria de uma transação ou ao desfazer uma correção.',
    quantidade: 'Quantidade',
    percentual: '% do recorte',
    graficoVazio: (recorte: string) => `Gráfico de barras por categoria (${recorte}): nenhuma transação neste recorte.`,
    grafico: (recorte: string, partes: string) =>
      `Gráfico de barras por categoria (${recorte}), do maior para o menor. ${partes}.`,
    graficoItem: (categoria: string, valor: string, percentual: string) =>
      `${categoria}: ${valor} (${percentual} por cento do recorte)`,
  },
  evolucao: {
    rotulo: 'Evolução dos últimos meses',
    titulo: 'Últimos meses',
    total: 'Total (todas as categorias)',
    vazio: 'Sem transações importadas para mostrar a evolução.',
    semDados: 'sem dados',
    media: 'Média do período:',
    mesMaisAlto: 'Mês mais alto:',
    verTabela: 'Ver como tabela',
    legenda: 'Valor por mês da evolução dos últimos meses',
    serieTotal: 'total (todas as categorias)',
    graficoVazio: (serie: string) => `Evolução dos últimos meses (${serie}): nenhuma transação importada.`,
    grafico: (serie: string, partes: string) =>
      `Evolução dos últimos meses (${serie}), do mais antigo pro mais recente. ${partes}.`,
  },
  recorrentes: {
    rotulo: 'Cobranças recorrentes',
    titulo: 'Todo mês',
    totalMensal: 'Total mensal:',
    em12Meses: 'Em 12 meses:',
    detalhe: (valor: string, ultimoMes: string, meses: number) =>
      `${valor} em média · último mês ${ultimoMes} · ${meses} ${meses === 1 ? 'mês seguido' : 'meses seguidos'}`,
    subiu: (percentual: string) => `Valor subiu ${percentual}% em relação ao mês anterior.`,
    dispensar: 'Não é recorrente',
    dispensada: (nome: string) => `"${nome}" marcada como não recorrente.`,
  },
  porEtiqueta: {
    titulo: (quantidade: number) => `Por etiqueta (${quantidade})`,
    legenda: 'Valor total e quantidade de transações por etiqueta',
    etiqueta: 'Etiqueta',
    quantidade: 'Qtd.',
    renomear: (etiqueta: string) => `Renomear etiqueta ${etiqueta}`,
    remover: 'Remover',
    removerDescricao: (etiqueta: string) => `Remover etiqueta ${etiqueta} de todas as transações`,
  },
  categorias: {
    explicacao:
      'Crie, renomeie ou arquive categorias. Renomear atualiza automaticamente as transações e regras que já usam o nome antigo. Arquivar some a categoria das opções de novas escolhas, mas mantém o histórico.',
    nova: 'Nova categoria',
    nomeDaNova: 'Nome da nova categoria',
    criar: 'Criar categoria',
    nome: 'Nome',
    status: 'Status',
    nomeDa: (categoria: string) => `Nome da categoria ${categoria}`,
    arquivada: 'arquivada',
    arquivadaDescricao: 'Categoria arquivada',
    ativa: 'ativa',
    ativaDescricao: 'Categoria ativa',
    arquivar: 'Arquivar',
    arquivarDescricao: 'Arquivar categoria',
    desarquivar: 'Desarquivar',
    desarquivarDescricao: 'Desarquivar categoria',
    nomeInvalido: 'Nome de categoria inválido ou já existente.',
    ultimaAtiva: 'Não é possível arquivar: precisa sobrar ao menos uma categoria ativa.',
    criada: (nome: string) => `Categoria "${nome}" criada.`,
    renomeada: (antes: string, depois: string) => `Categoria "${antes}" renomeada para "${depois}".`,
    foiArquivada: (nome: string) => `Categoria "${nome}" arquivada.`,
  },
  regras: {
    rotulo: 'Regras de categorização',
    titulo: 'Regras aprendidas',
    explicacao:
      'Corrigir a categoria de uma transação cria ou atualiza uma regra aqui. A ordem é a prioridade: em caso de duas regras baterem na mesma descrição, a de cima vence.',
    salvar: 'Salvar regras',
    carregar: 'Carregar regras',
    confirmarCarregamentoDeRegras: 'Confirmar carregamento de regras',
    previa: (novas: number, atuais: number) =>
      `${novas} regra(s) serão carregadas do arquivo, substituindo ${atuais} regra(s) atual(is). Esta ação pode ser desfeita com Ctrl+Z.`,
    confirmarCarregamento: 'Confirmar carregamento',
    nenhuma: 'Nenhuma regra ainda. Corrija uma categoria na tabela acima para criar a primeira.',
    prioridade: 'Prioridade',
    textoContem: 'Texto contém',
    textoContemDescricao: (prioridade: number) => `Texto contém, regra de prioridade ${prioridade}`,
    moverParaCima: 'Mover regra para cima',
    moverParaBaixo: 'Mover regra para baixo',
    remover: 'Remover',
    removerDescricao: 'Remover regra',
    removerEsta: 'Remover esta regra?',
    simRemover: 'Sim, remover',
    removida: (padrao: string) => `Regra "${padrao}" removida.`,
    atualizada: (padrao: string) => `Regra "${padrao}" atualizada.`,
    criada: (trecho: string, quantidade: number) =>
      `Regra "${trecho}" criada. ${quantidade} ${quantidade === 1 ? 'transação reclassificada' : 'transações reclassificadas'}.`,
    carregadas: (novas: number, antes: number) =>
      `${novas} regra(s) carregada(s) do arquivo, substituindo ${antes} regra(s) anterior(es).`,
    arquivo: 'regras-categorizacao',
    erroJson: 'Arquivo não é um JSON válido.',
    erroFormato: 'Formato de arquivo não reconhecido: esperado um objeto com "versao" e "regras".',
    erroVersao: (versao: string, minima: number, maxima: number) =>
      `Versão do arquivo (${versao}) não é suportada por esta versão do categorizador. Versões aceitas: ${minima} a ${maxima}.`,
    erroLista: 'Formato de arquivo não reconhecido: "regras" precisa ser uma lista.',
    erroRegra: 'Arquivo contém regra(s) em formato inválido.',
    erroMeta: 'Arquivo contém meta(s) em formato inválido.',
  },
  historico: {
    titulo: 'Histórico de importações',
    explicacao: 'Importou o arquivo errado? Desfaça só aquela importação. O resto da lista fica como está.',
    bloqueado: 'Há uma importação aberta. Confirme ou cancele antes de desfazer outra.',
    semNome: 'arquivo sem nome',
    contagem: (entraram: number, puladas: number) =>
      `${entraram === 0 ? 'nenhuma transação nova' : entraram === 1 ? '1 transação entrou' : `${entraram} transações entraram`}${puladas === 0 ? '' : puladas === 1 ? ' · 1 repetida pulada' : ` · ${puladas} repetidas puladas`}`,
    desfazer: 'Desfazer',
    desfazerDescricao: (arquivo: string, momento: string) => `Desfazer a importação de ${arquivo}, ${momento}`,
    pergunta: (quantidade: number) =>
      `Tirar da lista ${quantidade === 1 ? 'a transação' : `as ${quantidade} transações`} desta importação?`,
    alteradas: (quantidade: number) =>
      `Você mexeu em ${quantidade} delas (categoria, divisão, etiqueta ou nota), e isso sai junto.`,
    puladasDepois:
      'Outro arquivo importado trazia repetidas que podem ser destas. Para tê-las de volta depois, importe aquele arquivo de novo.',
    mudou: 'As alterações desta importação mudaram em outra aba. Nada foi desfeito: confira a pergunta de novo.',
    confirmar: 'Sim, desfazer',
    desfeita: (arquivo: string, quantidade: number) =>
      quantidade === 0
        ? `Importação de ${arquivo} saiu do histórico. Ctrl+Z traz de volta.`
        : `Importação de ${arquivo} desfeita: ${quantidade === 1 ? '1 transação saiu' : `${quantidade} transações saíram`} da lista. Ctrl+Z traz de volta.`,
    antes: 'Antes do histórico',
    antesTexto: (quantidade: number) =>
      `${transacoes(quantidade)} de antes de o app guardar as importações, ou de uma cópia de segurança antiga. Não dá para desfazer em separado.`,
  },
  copia: {
    titulo: 'Seus dados',
    explicacao:
      'Todos os seus dados (transações, regras, metas, categorias e preferências) ficam só neste navegador. Baixe uma cópia para guardar ou levar a outro aparelho, e restaure a cópia quando precisar.',
    baixarDescricao: 'Baixar cópia de todos os dados num arquivo',
    restaurar: 'Restaurar cópia',
    restaurarDescricao: 'Escolher arquivo de cópia para restaurar',
    confirmarRotulo: 'Confirmar restauração da cópia',
    confirme: 'Confirme a restauração',
    oQueFazer: 'O que fazer com os dados atuais',
    juntar: 'Juntar com os dados atuais (sem duplicar o que já existe)',
    substituir: 'Substituir tudo pelo conteúdo do arquivo',
    juntarTransacoes: (novas: number, total: number, repetidas: number) =>
      `${novas} transação(ões) nova(s) de ${total} no arquivo (${repetidas} já existia(m) e não serão duplicadas).`,
    juntarRegras: (novas: number, total: number, repetidas: number) =>
      `${novas} regra(s) nova(s) de ${total} no arquivo (${repetidas} já existia(m)).`,
    juntarCategorias: (novas: number, total: number, repetidas: number) =>
      `${novas} categoria(s) nova(s) de ${total} no arquivo (${repetidas} já existia(m)).`,
    juntarMetas: (novas: number, total: number, repetidas: number) =>
      `${novas} meta(s) nova(s) de ${total} no arquivo (${repetidas} já tinha(m) meta definida e não serão sobrescritas).`,
    orcamentoEntra: 'O orçamento mensal da cópia será usado, porque não há um definido aqui.',
    orcamentoFica: 'O orçamento mensal atual fica como está; o da cópia é diferente e não entra.',
    categoriaRenomeada: (naCopia: string, atual: string) =>
      `O que está em "${naCopia}" na cópia entra em "${atual}", o nome atual dessa categoria.`,
    substituirTransacoes: (novas: number, atuais: number) =>
      `${novas} transação(ões) do arquivo vão substituir ${atuais} transação(ões) atual(is).`,
    substituirRegras: (novas: number, atuais: number) =>
      `${novas} regra(s) do arquivo vão substituir ${atuais} regra(s) atual(is).`,
    substituirCategorias: (novas: number, atuais: number) =>
      `${novas} categoria(s) do arquivo vão substituir ${atuais} categoria(s) atual(is).`,
    substituirMetas: (novas: number, atuais: number) =>
      `${novas} meta(s) do arquivo vão substituir ${atuais} meta(s) atual(is), e as preferências salvas no arquivo também serão aplicadas.`,
    confirmar: 'Confirmar restauração',
    juntou: (transacoes: number, regras: number, categorias: number, metas: number) =>
      `Cópia restaurada: ${transacoes} transação(ões), ${regras} regra(s), ${categorias} categoria(s) e ${metas} meta(s) nova(s) adicionada(s), sem duplicar o que já existia.`,
    juntouParecidas: (quantidade: number, puladas: boolean) =>
      `${quantidade} parecida(s) com as da lista ${puladas ? 'foram puladas' : 'entraram também'}.`,
    substituiu: (transacoes: number, regras: number, categorias: number, metas: number) =>
      `Cópia restaurada substituindo tudo: ${transacoes} transação(ões), ${regras} regra(s), ${categorias} categoria(s) e ${metas} meta(s).`,
    arquivo: 'backup-categorizador-transacoes',
    erroJson: 'Arquivo não é um JSON válido.',
    erroFormato: 'Formato de arquivo não reconhecido: esperado um objeto com "versao" e os dados do backup.',
    erroVersaoNova: (versao: string) =>
      `Este arquivo foi salvo por uma versão mais nova do categorizador (versão ${versao}). Atualize o app antes de restaurar esta cópia.`,
    erroVersaoAntiga: (versao: string) =>
      `Versão do arquivo (${versao}) não é suportada por esta versão do categorizador.`,
    erroCampo: (campo: string) => `Arquivo corrompido: "${campo}" ausente ou em formato inválido.`,
    apagarTudo: 'Apagar tudo',
    apagarPergunta: 'Apagar transações e regras salvas neste navegador?',
    simApagar: 'Sim, apagar tudo',
  },
  impressao: {
    rotulo: 'Resumo mensal para impressão',
    voltar: 'Voltar',
    imprimir: 'Imprimir',
    titulo: 'Resumo do mês',
    semTransacoes: 'Sem transações importadas',
    totalDoMes: 'Total do mês',
    totalPorCategoria: 'Total por categoria',
    porCategoria: 'Por categoria',
    nenhumaNoMes: 'Nenhuma transação neste mês.',
    comparado: 'Comparado ao mês anterior',
    semAnterior: (anterior: string, atual: string) => `Sem transações em ${anterior} para comparar com ${atual}.`,
    maioresAltas: 'Maiores altas',
    maioresQuedas: 'Maiores quedas',
    novaNesteMes: 'nova neste mês',
    nova: 'nova',
    atual: 'Atual',
    anterior: 'Anterior',
    diferenca: 'Diferença',
    sinal: 'Sinal',
    sinais: { subiu: 'subiu', caiu: 'caiu', estavel: 'estável' },
    maioresGastosDoMes: 'Maiores gastos do mês',
    maioresGastos: 'Maiores gastos',
    nenhumGasto: 'Nenhum gasto neste mês.',
    graficoVazio: 'Gráfico de barras por categoria: nenhuma transação neste mês.',
    grafico: (partes: string) => `Gráfico de barras por categoria, do maior para o menor. ${partes}.`,
    graficoItem: (categoria: string, valor: string, percentual: string) =>
      `${categoria}: ${valor} (${percentual} por cento do mês)`,
  },
  correcao: {
    corrigida: (descricao: string, categoria: string) => `Categoria de "${descricao}" corrigida para ${categoria}.`,
    dividida: (descricao: string, partes: number) => `"${descricao}" dividida em ${partes} partes.`,
    divisaoDesfeita: (descricao: string) => `Divisão de "${descricao}" desfeita.`,
    etiquetaAdicionada: (etiqueta: string, descricao: string) => `Etiqueta "${etiqueta}" adicionada a "${descricao}".`,
    etiquetaRemovida: (etiqueta: string, descricao: string) => `Etiqueta "${etiqueta}" removida de "${descricao}".`,
    etiquetaRenomeada: (antes: string, depois: string) =>
      `Etiqueta "${antes}" renomeada para "${depois}" em todas as transações.`,
    etiquetaRemovidaDeTodas: (etiqueta: string) => `Etiqueta "${etiqueta}" removida de todas as transações.`,
    notaAtualizada: (descricao: string) => `Nota de "${descricao}" atualizada.`,
    notaRemovida: (descricao: string) => `Nota de "${descricao}" removida.`,
  },
  desfazer: {
    feito: (acao: string) => `${acao} desfeito.`,
    nadaMudou: (acao: string) => `${acao}: nada a desfazer, o que essa ação fez já tinha mudado depois.`,
    correcao: (descricao: string) => `Correção de categoria de "${descricao}"`,
    divisao: (descricao: string) => `Divisão de "${descricao}"`,
    criarRegra: (trecho: string) => `Criar regra "${trecho}"`,
    removerRegra: (padrao: string) => `Remoção da regra "${padrao}"`,
    editarRegra: (padrao: string) => `Edição da regra "${padrao}"`,
    carregarRegras: 'Carregar regras de arquivo',
    desfazerImportacao: (arquivo: string) => `Remoção da importação de ${arquivo}`,
    adicionarEtiqueta: (etiqueta: string) => `Adicionar etiqueta "${etiqueta}"`,
    removerEtiqueta: (etiqueta: string) => `Remover etiqueta "${etiqueta}"`,
    renomearEtiqueta: (etiqueta: string) => `Renomear etiqueta "${etiqueta}"`,
    removerEtiquetaDeTodas: (etiqueta: string) => `Remover etiqueta "${etiqueta}" de todas as transações`,
    editarNota: (descricao: string) => `Editar nota de "${descricao}"`,
    renomearCategoria: (nome: string) => `Renomear categoria "${nome}"`,
    arquivarCategoria: (nome: string) => `Arquivar categoria "${nome}"`,
  },
};

export type Textos = typeof PT;
