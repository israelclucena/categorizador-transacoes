import { CsvParserService } from './csv-parser.service';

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
