import { CsvParserService, LinhaCsv } from './csv-parser.service';

interface CasoExtrato {
  arquivo: string;
  caso: string;
  conteudo: string;
  linhas: LinhaCsv[];
  /** Número, no arquivo, de cada linha que deve ser ignorada com aviso. */
  ignoradas: number[];
}

// Um caso por arquivo de fixtures/extratos/, com o mesmo conteúdo (este projeto não lê arquivo do
// disco nos testes unitários). Tudo sintético.
const CASOS: CasoExtrato[] = [
  {
    arquivo: 'aspas-com-virgula.csv',
    caso: 'campo entre aspas com vírgula e com aspas dobradas',
    conteudo:
      'data,descricao,valor\n' +
      '2026-03-01,"Mercado Exemplo, Centro",-45.90\n' +
      '2026-03-02,"Loja ""Boa Compra"" Exemplo",-10.00\n' +
      '2026-03-03,Padaria Exemplo,-5.25\n',
    linhas: [
      { data: '2026-03-01', descricao: 'Mercado Exemplo, Centro', valor: -45.9 },
      { data: '2026-03-02', descricao: 'Loja "Boa Compra" Exemplo', valor: -10 },
      { data: '2026-03-03', descricao: 'Padaria Exemplo', valor: -5.25 },
    ],
    ignoradas: [],
  },
  {
    arquivo: 'tudo-entre-aspas.csv',
    caso: 'arquivo inteiro entre aspas, cabeçalho incluído',
    conteudo:
      '"Data","Descrição","Valor"\n' +
      '"01/03/2026","Farmacia Exemplo","-32,90"\n' +
      '"02/03/2026","Deposito Exemplo","1.500,00"\n',
    linhas: [
      { data: '2026-03-01', descricao: 'Farmacia Exemplo', valor: -32.9 },
      { data: '2026-03-02', descricao: 'Deposito Exemplo', valor: 1500 },
    ],
    ignoradas: [],
  },
  {
    arquivo: 'quebra-de-linha-no-campo.csv',
    caso: 'quebra de linha dentro do campo; a linha ignorada depois dela mantém o número do arquivo',
    conteudo:
      'data;descricao;valor\n' +
      '01/03/2026;"Transferencia\n' +
      'para Fulano Exemplo";-80,00\n' +
      'sem data;Linha solta;-1,00\n' +
      '03/03/2026;Padaria Exemplo;-7,50\n',
    linhas: [
      { data: '2026-03-01', descricao: 'Transferencia para Fulano Exemplo', valor: -80 },
      { data: '2026-03-03', descricao: 'Padaria Exemplo', valor: -7.5 },
    ],
    ignoradas: [4],
  },
  {
    arquivo: 'milhar-virgula-decimal-ponto.csv',
    caso: 'milhar com vírgula e decimal com ponto',
    conteudo:
      'data;descricao;valor\n' +
      '2026-03-01;Aluguel Exemplo;-1,234.56\n' +
      '2026-03-02;Salario Exemplo;2,500.00\n' +
      '2026-03-03;Lanche Exemplo;-12.30\n',
    linhas: [
      { data: '2026-03-01', descricao: 'Aluguel Exemplo', valor: -1234.56 },
      { data: '2026-03-02', descricao: 'Salario Exemplo', valor: 2500 },
      { data: '2026-03-03', descricao: 'Lanche Exemplo', valor: -12.3 },
    ],
    ignoradas: [],
  },
  {
    arquivo: 'milhar-sem-centavos.csv',
    caso: '"-1.234" é milhar quando o resto da coluna usa vírgula decimal',
    conteudo:
      'data;descricao;valor\n' +
      '01/03/2026;Aluguel Exemplo;-1.234\n' +
      '02/03/2026;Mercado Exemplo;-45,90\n',
    linhas: [
      { data: '2026-03-01', descricao: 'Aluguel Exemplo', valor: -1234 },
      { data: '2026-03-02', descricao: 'Mercado Exemplo', valor: -45.9 },
    ],
    ignoradas: [],
  },
  {
    arquivo: 'milhar-ambiguo.csv',
    caso: '"-1.234" sem nenhuma pista na coluna é recusado, não adivinhado',
    conteudo:
      'data;descricao;valor\n' +
      '01/03/2026;Aluguel Exemplo;-1.234\n' +
      '02/03/2026;Mercado Exemplo;-50\n',
    linhas: [{ data: '2026-03-02', descricao: 'Mercado Exemplo', valor: -50 }],
    ignoradas: [2],
  },
  {
    arquivo: 'debito-ja-negativo.csv',
    caso: 'débito que já vem negativo continua sendo despesa',
    conteudo:
      'data;descricao;debito;credito\n' +
      '01/03/2026;Aluguel Exemplo;-1.200,00;\n' +
      '02/03/2026;Salario Exemplo;;4.000,00\n' +
      '03/03/2026;Mercado Exemplo;-45,90;0,00\n',
    linhas: [
      { data: '2026-03-01', descricao: 'Aluguel Exemplo', valor: -1200 },
      { data: '2026-03-02', descricao: 'Salario Exemplo', valor: 4000 },
      { data: '2026-03-03', descricao: 'Mercado Exemplo', valor: -45.9 },
    ],
    ignoradas: [],
  },
  {
    arquivo: 'data-com-hifen.csv',
    caso: 'data dd-mm-aaaa',
    conteudo:
      'data;descricao;valor\n' +
      '05-01-2026;Farmacia Exemplo;-32,90\n' +
      '28-01-2026;Deposito Exemplo;500,00\n',
    linhas: [
      { data: '2026-01-05', descricao: 'Farmacia Exemplo', valor: -32.9 },
      { data: '2026-01-28', descricao: 'Deposito Exemplo', valor: 500 },
    ],
    ignoradas: [],
  },
  {
    arquivo: 'valor-com-moeda.csv',
    caso: 'símbolo de moeda junto do valor',
    conteudo:
      'data;descricao;valor\n' +
      '01/03/2026;Mercado Exemplo;R$ -45,90\n' +
      '02/03/2026;Padaria Exemplo;-R$ 1.010,00\n' +
      '03/03/2026;Deposito Exemplo;R$ 300,00\n' +
      '04/03/2026;Cafe Exemplo;-2,50 €\n',
    linhas: [
      { data: '2026-03-01', descricao: 'Mercado Exemplo', valor: -45.9 },
      { data: '2026-03-02', descricao: 'Padaria Exemplo', valor: -1010 },
      { data: '2026-03-03', descricao: 'Deposito Exemplo', valor: 300 },
      { data: '2026-03-04', descricao: 'Cafe Exemplo', valor: -2.5 },
    ],
    ignoradas: [],
  },
  {
    arquivo: 'milhar-com-espaco.csv',
    caso: 'milhar separado por espaço, comum ou inseparável',
    conteudo:
      'data;descricao;valor\n' +
      '01/03/2026;Aluguel Exemplo;-1 234,56\n' +
      '02/03/2026;Salario Exemplo;12\u00a0500,00\n',
    linhas: [
      { data: '2026-03-01', descricao: 'Aluguel Exemplo', valor: -1234.56 },
      { data: '2026-03-02', descricao: 'Salario Exemplo', valor: 12500 },
    ],
    ignoradas: [],
  },
  {
    arquivo: 'cabecalho-data-mov.csv',
    caso: 'cabeçalho "Data mov." / "Crédito (R$)"',
    conteudo:
      'Data mov.;Data valor;Descrição;Débito (R$);Crédito (R$);Saldo (R$)\n' +
      '01/03/2026;02/03/2026;Aluguel Exemplo;1.200,00;;800,00\n' +
      '03/03/2026;03/03/2026;Salario Exemplo;;4.000,00;4.800,00\n',
    linhas: [
      { data: '2026-03-01', descricao: 'Aluguel Exemplo', valor: -1200 },
      { data: '2026-03-03', descricao: 'Salario Exemplo', valor: 4000 },
    ],
    ignoradas: [],
  },
  {
    arquivo: 'cabecalho-title.csv',
    caso: 'cabeçalho em inglês com "title"',
    conteudo:
      'date,title,amount\n' +
      '2026-03-01,Mercado Exemplo,-45.90\n' +
      '2026-03-02,Estorno Exemplo,20.00\n',
    linhas: [
      { data: '2026-03-01', descricao: 'Mercado Exemplo', valor: -45.9 },
      { data: '2026-03-02', descricao: 'Estorno Exemplo', valor: 20 },
    ],
    ignoradas: [],
  },
  {
    arquivo: 'virgula-decimal-sem-aspas.csv',
    caso: 'vírgula decimal num arquivo separado por vírgula, sem aspas: os centavos caem noutra coluna',
    conteudo:
      'data,descricao,valor\n' +
      '01/03/2026,Mercado Exemplo,-45,90\n' +
      '02/03/2026,Padaria Exemplo,-10\n',
    linhas: [{ data: '2026-03-02', descricao: 'Padaria Exemplo', valor: -10 }],
    ignoradas: [2],
  },
  {
    arquivo: 'duas-linhas-ignoradas.csv',
    caso: 'três linhas boas e duas ignoradas',
    conteudo:
      'data;descricao;valor\n' +
      '01/03/2026;Mercado Exemplo;-45,90\n' +
      '31/02/2026;Data que nao existe;-10,00\n' +
      '03/03/2026;"Loja Exemplo; Filial";-1.234,56\n' +
      '04/03/2026;Valor escrito por extenso;dez reais\n' +
      '05/03/2026;Salario Exemplo;4.000,00\n',
    linhas: [
      { data: '2026-03-01', descricao: 'Mercado Exemplo', valor: -45.9 },
      { data: '2026-03-03', descricao: 'Loja Exemplo; Filial', valor: -1234.56 },
      { data: '2026-03-05', descricao: 'Salario Exemplo', valor: 4000 },
    ],
    ignoradas: [3, 5],
  },
];

describe('CsvParserService: extratos como os bancos exportam', () => {
  const service = new CsvParserService();

  it.each(CASOS)('$arquivo: $caso', ({ conteudo, linhas, ignoradas }) => {
    const leitura = service.ler(conteudo);
    expect(leitura.linhas).toEqual(linhas);
    expect(leitura.ignoradas.map((ignorada) => ignorada.linha)).toEqual(ignoradas);
    expect(service.parse(conteudo)).toEqual(linhas);
  });
});

describe('CsvParserService: aspas, quebras de linha e colunas a mais', () => {
  const service = new CsvParserService();
  const descricoes = (csv: string) => service.ler(csv).linhas.map((linha) => linha.descricao);

  it('BOM antes de cabeçalho entre aspas e quebra de linha do Windows', () => {
    const csv = '\uFEFF"data";"descricao";"valor"\r\n"01/03/2026";"Mercado\r\nExemplo";"-1,50"\r\n';
    expect(service.ler(csv)).toMatchObject({
      linhas: [{ data: '2026-03-01', descricao: 'Mercado Exemplo', valor: -1.5 }],
      ignoradas: [],
    });
  });

  it('aspas no meio do texto não abrem campo', () => {
    const csv = 'data,descricao,valor\n2026-03-01,Loja "Boa",-1.50\n2026-03-02,"Boa" Loja,-2.50';
    expect(descricoes(csv)).toEqual(['Loja "Boa"', '"Boa" Loja']);
  });

  it('aspas abertas e nunca fechadas não juntam duas transações numa só', () => {
    const csv = 'data,descricao,valor\n2026-03-01,"Loja,-1.50\n2026-03-02,Tubo 19",-2.50';
    expect(service.parse(csv).map((linha) => linha.valor)).toEqual([-1.5, -2.5]);
  });

  it('separador dentro das aspas do cabeçalho não confunde a detecção', () => {
    const csv = 'Data,"Descrição",Valor,"Obs; notas"\n01/03/2026,Loja,-1.50,x';
    expect(service.detectarFormato(csv)?.separador).toBe(',');
    expect(service.parse(csv).length).toBe(1);
  });

  it('separador sobrando no fim da linha continua aceito', () => {
    const { linhas, ignoradas } = service.ler('data,descricao,valor\n2026-03-01,Loja,-10.50,,');
    expect(linhas[0].valor).toBe(-10.5);
    expect(ignoradas).toEqual([]);
  });

  it.each([
    ['data,descricao,valor,categoria', '01/03/2026,Mercado,-45,90,Casa'],
    ['data,descricao,valor,saldo', '01/03/2026,Mercado,-45,90,1000,00'],
    ['data,descricao,valor,', '01/03/2026,Mercado,-45,90'],
    ['data,descricao,debito,credito', '01/03/2026,Mercado,45,90,'],
    ['data,descricao,debito,credito', '01/03/2026,Mercado,45,90'],
    ['data,descricao,valor', '01/03/2026,Loja, 24,-10.00'],
  ])('vírgula sem aspas desloca as colunas: "%s" / "%s" é ignorada', (cabecalho, linha) => {
    const { linhas, ignoradas } = service.ler(`${cabecalho}\n${linha}`);
    expect(linhas).toEqual([]);
    expect(ignoradas.map((ignorada) => ignorada.linha)).toEqual([2]);
  });
});

describe('CsvParserService: valor decidido pela coluna inteira', () => {
  const service = new CsvParserService();
  const ler = (...valores: string[]) =>
    service.ler(['data;descricao;valor', ...valores.map((v) => `2026-03-01;Loja;${v}`)].join('\n'));

  it.each<[string[], (number | null)[]]>([
    [
      ['1,234', '10.50'],
      [1234, 10.5],
    ],
    [
      ['1.234', '10,50'],
      [1234, 10.5],
    ],
    [
      ['1.234.567', '1.234'],
      [1234567, 1234],
    ],
    [
      ['1,234', '5'],
      [null, 5],
    ],
    [
      ['1.234', '10.50'],
      [null, 10.5],
    ],
    [
      ['1.234', '0.125'],
      [1.234, 0.125],
    ],
    [
      ['10.50', '1.234,56', '1.234'],
      [10.5, 1234.56, null],
    ],
    [
      ['−45,90', '+10,00', '- 3,00', ',50'],
      [-45.9, 10, -3, 0.5],
    ],
    [['12.34,56', '1 23,00', '1e3', '--1', '10,00 D'], Array(5).fill(null)],
    [
      ['', '0,00'],
      [null, 0],
    ],
  ])('%j -> %j', (textos, esperados) => {
    const { linhas, ignoradas } = ler(...textos);
    expect(linhas.map((linha) => linha.valor)).toEqual(esperados.filter((valor) => valor !== null));
    expect(ignoradas.map((ignorada) => ignorada.linha - 2)).toEqual(
      esperados.flatMap((valor, indice) => (valor === null ? [indice] : [])),
    );
  });

  it('o motivo mostra as duas leituras possíveis', () => {
    expect(ler('-1.234').ignoradas).toEqual([
      { linha: 2, motivo: 'valor "-1.234" ambíguo: pode ser 1234 ou 1,234' },
    ]);
  });

  it('débito e crédito decidem o separador juntos', () => {
    const csv =
      'data;descricao;debito;credito\n01/03/2026;Aluguel;1.234;\n02/03/2026;Salario;;4.000,00';
    expect(service.parse(csv).map((linha) => linha.valor)).toEqual([-1234, 4000]);
  });

  it('débito com os dois sinais na mesma coluna: o negativo é ignorado com aviso', () => {
    const csv = 'data;descricao;debito;credito\n01/03/2026;Loja;45,90;\n02/03/2026;Loja;-10,00;';
    const { linhas, ignoradas } = service.ler(csv);
    expect(linhas.map((linha) => linha.valor)).toEqual([-45.9]);
    expect(ignoradas[0].motivo).toContain('negativo');
  });
});

describe('CsvParserService: datas e nomes de coluna', () => {
  const service = new CsvParserService();

  it('aceita ponto, dia sem zero e hora junto da data', () => {
    const datas = ['05.01.2026', '5/1/2026', '05/01/2026 14:30', '2026-01-05 14:30:00'];
    const csv = ['data;descricao;valor', ...datas.map((data) => `${data};Loja;-1,00`)].join('\n');
    expect(service.parse(csv).map((linha) => linha.data)).toEqual(Array(4).fill('2026-01-05'));
  });

  it('mês antes do dia: lê assim quando uma data prova, e diz qual', () => {
    const csv = 'date,description,amount\n01/02/2026,Store,-1.00\n01/15/2026,Store,-2.00';
    const { linhas, ignoradas, datas } = service.ler(csv);
    expect(linhas.map(({ data }) => data)).toEqual(['2026-01-02', '2026-01-15']);
    expect(ignoradas).toEqual([]);
    expect(datas).toMatchObject({ ordem: 'mes-dia', certeza: 'provada', exemplo: '01/15/2026', de: '2026-01-02', ate: '2026-01-15' });
  });

  it('nome exato ganha de nome aproximado, em qualquer ordem', () => {
    const csv = 'Data valor;Data mov.;Montante;Descrição\n09/03/2026;01/03/2026;-1,00;Loja';
    expect(service.parse(csv)).toEqual([{ data: '2026-03-01', descricao: 'Loja', valor: -1 }]);
  });

  it('duas colunas de valor em moedas diferentes: pede para escolher', () => {
    const csv = 'Data de compra;Descrição;Valor (em US$);Valor (em R$)\n01/03/2026;Loja;1,00;5,00';
    expect(service.detectarFormato(csv)).toBeNull();
    expect(service.diagnosticarColunasFaltando(csv)[0]).toContain(
      '"Valor (em US$)" e "Valor (em R$)"',
    );
  });
});
