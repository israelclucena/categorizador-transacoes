import { CsvParserService } from './csv-parser.service';
import { ExportService } from './export.service';

// Conteúdo idêntico aos arquivos em fixtures/extratos/ (fonte sintética versionada, usada
// também pelo e2e e pelo eval do card) -- embutido aqui porque este projeto não tem
// `@types/node` configurado para o bundle de specs (Angular/Vite), então o spec não lê o
// arquivo do disco diretamente; o conteúdo abaixo é mantido em sincronia manualmente.
function paraBufferLatin1(texto: string): ArrayBuffer {
  return Uint8Array.from(texto, (caractere) => caractere.charCodeAt(0)).buffer;
}

describe('CsvParserService', () => {
  const service = new CsvParserService();

  it('faz parse de CSV válido ignorando o cabeçalho', () => {
    const csv = 'data,descricao,valor\n2026-01-05,Uber Trip,-23.50\n2026-01-06,iFood,-45.90';
    const linhas = service.parse(csv);
    expect(linhas.length).toBe(2);
    expect(linhas[0]).toEqual({ data: '2026-01-05', descricao: 'Uber Trip', valor: -23.5 });
  });

  it('descarta linhas malformadas sem derrubar o parse', () => {
    const csv = 'data,descricao,valor\n2026-01-05,Uber Trip,-23.50\nlinha,incompleta\n2026-01-07,Mercado,-100.00';
    const linhas = service.parse(csv);
    expect(linhas.length).toBe(2);
  });

  it('aceita valores positivos e negativos com ponto decimal', () => {
    const csv = 'data,descricao,valor\n2026-01-10,Salario,3000.00\n2026-01-11,Posto Combustivel,-80.25';
    const linhas = service.parse(csv);
    expect(linhas[0].valor).toBe(3000);
    expect(linhas[1].valor).toBe(-80.25);
  });

  it('retorna lista vazia para CSV vazio', () => {
    expect(service.parse('')).toEqual([]);
  });

  it('retorna lista vazia quando só há cabeçalho', () => {
    expect(service.parse('data,descricao,valor')).toEqual([]);
  });
});

describe('CsvParserService — formato com separador ; data dd/mm/aaaa e vírgula decimal', () => {
  const service = new CsvParserService();
  const csv =
    'data;descricao;valor\n15/01/2026;Supermercado Dia a Dia;-210,15\n20/01/2026;Pagamento Salario;4500,00';

  it('detecta separador ; e as três colunas', () => {
    const formato = service.detectarFormato(csv);
    expect(formato?.separador).toBe(';');
    expect(formato?.colunas.map((c) => c.campo)).toEqual(['data', 'descricao', 'valor']);
  });

  it('normaliza data dd/mm/aaaa para aaaa-mm-dd', () => {
    const linhas = service.parse(csv);
    expect(linhas[0].data).toBe('2026-01-15');
    expect(linhas[1].data).toBe('2026-01-20');
  });

  it('converte vírgula decimal (negativo) para number', () => {
    const linhas = service.parse(csv);
    expect(linhas[0].valor).toBe(-210.15);
  });

  it('converte vírgula decimal (positivo) para number', () => {
    const linhas = service.parse(csv);
    expect(linhas[1].valor).toBe(4500);
  });

  it('trata milhar com ponto + decimal com vírgula (1.234,56)', () => {
    const csvComMilhar = 'data;descricao;valor\n01/02/2026;Transferencia;-1.234,56';
    const linhas = service.parse(csvComMilhar);
    expect(linhas[0].valor).toBe(-1234.56);
  });

  it('cabeçalho acentuado ("Descrição") também é reconhecido', () => {
    const csvAcentuado = 'Data;Descrição;Valor\n01/03/2026;Farmacia;-28,75';
    const linhas = service.parse(csvAcentuado);
    expect(linhas.length).toBe(1);
    expect(linhas[0].descricao).toBe('Farmacia');
  });
});

describe('CsvParserService — formato com colunas débito/crédito separadas', () => {
  const service = new CsvParserService();

  it('detecta colunas debito e credito quando não há coluna valor', () => {
    const csv = 'data,descricao,debito,credito\n2026-01-05,Aluguel,1200.00,';
    const formato = service.detectarFormato(csv);
    expect(formato?.colunas.map((c) => c.campo)).toEqual(['data', 'descricao', 'debito', 'credito']);
  });

  it('débito preenchido e crédito vazio gera valor negativo', () => {
    const csv = 'data,descricao,debito,credito\n2026-01-05,Aluguel Apartamento,1200.00,';
    const linhas = service.parse(csv);
    expect(linhas[0].valor).toBe(-1200);
  });

  it('crédito preenchido e débito vazio gera valor positivo', () => {
    const csv = 'data,descricao,debito,credito\n2026-01-10,Pagamento Folha Salario,,4500.00';
    const linhas = service.parse(csv);
    expect(linhas[0].valor).toBe(4500);
  });

  it('débito/crédito também funciona com separador ; e vírgula decimal', () => {
    const csv =
      'data;descricao;debito;credito\n15/01/2026;Supermercado Dia a Dia;210,15;\n20/01/2026;Pagamento Salario;;4500,00';
    const linhas = service.parse(csv);
    expect(linhas[0].valor).toBe(-210.15);
    expect(linhas[1].valor).toBe(4500);
  });
});

describe('CsvParserService — arquivo inválido', () => {
  const service = new CsvParserService();

  it('detectarFormato retorna null para conteúdo vazio', () => {
    expect(service.detectarFormato('')).toBeNull();
  });

  it('detectarFormato retorna null quando faltam colunas obrigatórias', () => {
    expect(service.detectarFormato('coluna_qualquer,outra_coluna\nx,y')).toBeNull();
  });

  it('detectarFormato retorna null com só data+descricao (sem valor nem debito/credito)', () => {
    expect(service.detectarFormato('data,descricao\n2026-01-01,Teste')).toBeNull();
  });

  it('parse retorna lista vazia (não lança) para cabeçalho não reconhecido', () => {
    expect(() => service.parse('foo,bar,baz\n1,2,3')).not.toThrow();
    expect(service.parse('foo,bar,baz\n1,2,3')).toEqual([]);
  });

  it('parse descarta linha com data em formato não reconhecido', () => {
    const csv = 'data,descricao,valor\n2026/01/05,Uber,-10.00';
    expect(service.parse(csv)).toEqual([]);
  });
});

// Fixtures sintéticas em fixtures/extratos/ — 1 por variação de formato comum de extrato de
// banco, + 1 arquivo ilegível. Nenhum dado real: valores, nomes e datas são todos inventados.
describe('CsvParserService — fixtures de formatos comuns de extrato', () => {
  const service = new CsvParserService();

  const CSV_SEPARADOR_PONTO_E_VIRGULA =
    'data;descricao;valor\n2026-02-01;Mercado Exemplo;-85.40\n2026-02-03;Pagamento Recebido;1200.00\n';
  const CSV_DATA_FORMATO_BR = 'data,descricao,valor\n05/02/2026,Farmacia Exemplo,-32.90\n07/02/2026,Deposito Exemplo,500.00\n';
  const CSV_VALOR_VIRGULA_DECIMAL =
    'data;descricao;valor\n2026-02-10;Posto Combustivel Exemplo;-120,75\n2026-02-12;Restituicao Exemplo;1.350,00\n';
  const CSV_DEBITO_CREDITO =
    'data,descricao,debito,credito\n2026-02-01,Aluguel Exemplo,1500.00,\n2026-02-05,Salario Exemplo,,4000.00\n';
  const CSV_CABECALHO_COM_PREAMBULO =
    'Banco Exemplo S.A.\nExtrato gerado em 20/12/2026\nPeriodo: 01/02/2026 a 28/02/2026\n' +
    'data,descricao,valor\n2026-02-01,Mercado Exemplo,-60.00\n2026-02-02,Transferencia Recebida,800.00\n';
  const TEXTO_LATIN1 =
    'data;descrição;valor\n2026-02-15;Supermercado Exemplo Ltda - Seção Padaria;-45,30\n' +
    '2026-02-18;Devolução de Compra Não Efetivada;120,00\n';
  const CSV_ILEGIVEL = 'nome,idade,cidade\nFulano de Tal,30,Sao Paulo\nCiclano da Silva,45,Rio de Janeiro\n';

  it('separador ; (fixtures/extratos/separador-ponto-e-virgula.csv)', () => {
    const linhas = service.parse(CSV_SEPARADOR_PONTO_E_VIRGULA);
    expect(linhas.length).toBe(2);
    expect(linhas[0]).toEqual({ data: '2026-02-01', descricao: 'Mercado Exemplo', valor: -85.4 });
    expect(linhas[1].valor).toBe(1200);
  });

  it('data dd/mm/aaaa (fixtures/extratos/data-formato-br.csv)', () => {
    const linhas = service.parse(CSV_DATA_FORMATO_BR);
    expect(linhas.length).toBe(2);
    expect(linhas[0].data).toBe('2026-02-05');
    expect(linhas[1].data).toBe('2026-02-07');
  });

  it('valor com vírgula decimal e milhar (fixtures/extratos/valor-virgula-decimal.csv)', () => {
    const linhas = service.parse(CSV_VALOR_VIRGULA_DECIMAL);
    expect(linhas.length).toBe(2);
    expect(linhas[0].valor).toBe(-120.75);
    expect(linhas[1].valor).toBe(1350);
  });

  it('colunas débito/crédito separadas (fixtures/extratos/debito-credito-separados.csv)', () => {
    const linhas = service.parse(CSV_DEBITO_CREDITO);
    expect(linhas.length).toBe(2);
    expect(linhas[0].valor).toBe(-1500);
    expect(linhas[1].valor).toBe(4000);
  });

  it('cabeçalho com linhas de preâmbulo antes da tabela (fixtures/extratos/cabecalho-com-linhas-extras.csv)', () => {
    const formato = service.detectarFormato(CSV_CABECALHO_COM_PREAMBULO);
    expect(formato?.indiceCabecalho).toBe(3);
    const linhas = service.parse(CSV_CABECALHO_COM_PREAMBULO);
    expect(linhas.length).toBe(2);
    expect(linhas[0].descricao).toBe('Mercado Exemplo');
    expect(linhas[1].valor).toBe(800);
  });

  it('codificação Latin-1 (fixtures/extratos/codificacao-latin1.csv): decodificarConteudo detecta e corrige', () => {
    const buffer = paraBufferLatin1(TEXTO_LATIN1);
    const conteudo = service.decodificarConteudo(buffer);
    expect(conteudo).toContain('descrição');
    expect(conteudo).toContain('Seção Padaria');
    const linhas = service.parse(conteudo);
    expect(linhas.length).toBe(2);
    expect(linhas[0].descricao).toBe('Supermercado Exemplo Ltda - Seção Padaria');
    expect(linhas[0].valor).toBe(-45.3);
  });

  it('decodificarConteudo mantém UTF-8 intacto quando o arquivo já é UTF-8 válido', () => {
    const buffer = new TextEncoder().encode(CSV_SEPARADOR_PONTO_E_VIRGULA).buffer;
    expect(service.decodificarConteudo(buffer)).toBe(CSV_SEPARADOR_PONTO_E_VIRGULA);
  });

  it('arquivo ilegível (fixtures/extratos/ilegivel.csv): detectarFormato retorna null', () => {
    expect(service.detectarFormato(CSV_ILEGIVEL)).toBeNull();
  });

  it('arquivo ilegível (fixtures/extratos/ilegivel.csv): diagnosticarColunasFaltando nomeia as colunas que faltaram', () => {
    const faltando = service.diagnosticarColunasFaltando(CSV_ILEGIVEL);
    expect(faltando).toContain('data');
    expect(faltando).toContain('descrição');
    expect(faltando.some((item) => item.startsWith('valor'))).toBe(true);
  });

  it('diagnosticarColunasFaltando nomeia só a coluna específica que falta quando débito ou crédito está sozinho', () => {
    const faltaCredito = service.diagnosticarColunasFaltando('data,descricao,debito\n2026-01-01,Teste,10.00');
    expect(faltaCredito.some((item) => item.startsWith('crédito'))).toBe(true);
    expect(faltaCredito).not.toContain('data');

    const faltaDebito = service.diagnosticarColunasFaltando('data,descricao,credito\n2026-01-01,Teste,10.00');
    expect(faltaDebito.some((item) => item.startsWith('débito'))).toBe(true);
  });
});

describe('CsvParserService — arquivos exportados pelo próprio app', () => {
  const service = new CsvParserService();
  const exportador = new ExportService();

  it.each([
    '=1+1',
    '+351',
    '-desconto',
    '@loja',
    '\tTab',
    '\rCR',
    "'=já tinha apóstrofo",
    "'texto comum",
    'Loja; filial "2"',
    '=SOMA(1;2)',
    'duas\r\nlinhas',
    '',
  ])('descrição %j volta igual', (descricao) => {
    const csv = exportador.gerarCsv([
      { id: 't1', data: '2026-01-05', descricao, valor: -1234.56, categoria: 'Outros', categoriaCorrigida: false },
      { id: 't2', data: '2026-01-06', descricao: 'Outra', valor: 10, categoria: 'Outros', categoriaCorrigida: false },
    ]);
    expect(service.parse(csv)).toEqual([
      { data: '2026-01-05', descricao, valor: -1234.56, identificadorOriginal: 't1' },
      { data: '2026-01-06', descricao: 'Outra', valor: 10, identificadorOriginal: 't2' },
    ]);
  });

  it('arquivo exportado por uma versão anterior (ponto decimal, sem identificador) importa como antes', () => {
    const antigo =
      '\uFEFFdata;descricao;valor;categoria;etiquetas;nota\r\n2026-01-05;=1+1;-1234.50;Outros;;\r\n' +
      "2026-01-06;'=2;80.25;Saúde;viagem,casa;nota";
    expect(service.parse(antigo)).toEqual([
      { data: '2026-01-05', descricao: '=1+1', valor: -1234.5 },
      { data: '2026-01-06', descricao: "'=2", valor: 80.25 },
    ]);
  });

  it('linha com o identificador apagado na planilha ainda é importada', () => {
    const csv = exportador.gerarCsv([]) + '\r\n05/01/2026;Mercado;-1.234,50;Outros;;;';
    expect(service.parse(csv)).toEqual([{ data: '2026-01-05', descricao: 'Mercado', valor: -1234.5 }]);
  });

  it('extrato de banco com coluna "Identificador" não é confundido com arquivo do app', () => {
    const banco = "Data,Valor,Identificador,Descrição\n05/01/2026,-10.00,abc,'=1";
    expect(service.parse(banco)).toEqual([{ data: '2026-01-05', descricao: "'=1", valor: -10 }]);
  });
});
