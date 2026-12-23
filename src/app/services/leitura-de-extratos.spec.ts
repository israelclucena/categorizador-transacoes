import { CsvParserService } from './csv-parser.service';
import { MOTIVO_LINHA_DE_SALDO } from './linha-de-saldo';
import { OfxParserService } from './ofx-parser.service';

const csv = (...linhas: string[]) => new CsvParserService().ler(linhas.join('\n'));
const valores = (...linhas: string[]) => csv(...linhas).linhas.map((linha) => linha.valor);
const ignoradas = (...linhas: string[]) => csv(...linhas).ignoradas;

describe('coluna que diz se o valor é débito ou crédito', () => {
  it.each([
    ['tipo', 'D', 'C'],
    ['D/C', 'D', 'C'],
    ['Tipo de lançamento', 'Débito', 'Crédito'],
    ['Deb_Cred', 'DEB', 'CRED'],
    ['Natureza', 'Saída', 'Entrada'],
  ])('"%s" com %s e %s dá o sinal ao valor sem sinal', (nome, debito, credito) => {
    const linhas = [`data;descricao;valor;${nome}`, `05/01/2026;Mercado;100,00;${debito}`, `06/01/2026;Salario;5000,00;${credito}`];
    expect(valores(...linhas)).toEqual([-100, 5000]);
    expect(new CsvParserService().detectarFormato(linhas.join('\n'))!.colunas.at(-1)).toEqual({ indice: 3, nome, campo: 'tipo' });
  });

  it('valor que já tem sinal não é invertido', () => {
    expect(valores('data;descricao;valor;tipo', '05/01/2026;Mercado;-100,00;D', '06/01/2026;Salario;5000,00;C')).toEqual([-100, 5000]);
  });

  it('coluna "Tipo" com outra coisa (Pix, Boleto) não muda nada', () => {
    const linhas = ['data;descricao;valor;tipo', '05/01/2026;Mercado;-100,00;Pix', '06/01/2026;Salario;5000,00;TED'];
    expect(valores(...linhas)).toEqual([-100, 5000]);
    expect(new CsvParserService().detectarFormato(linhas.join('\n'))!.colunas).toHaveLength(3);
  });

  it.each([
    ['Débito em conta', 'Crédito em conta'],
    ['Débito em conta corrente', 'Recebimento'],
    ['Despesas', 'Receitas'],
  ])('tipo por extenso: "%s" e "%s"', (debito, credito) => {
    const linhas = ['data;descricao;valor;tipo', `05/01/2026;Mercado;100,00;${debito}`, `06/01/2026;Salario;5000,00;${credito}`];
    expect(valores(...linhas)).toEqual([-100, 5000]);
  });

  it('arquivo que só marca o crédito: a linha em branco é recusada, não vira receita', () => {
    const linhas = ['data;descricao;valor;D/C', '05/01/2026;Mercado;100,00;', '06/01/2026;Salario;5000,00;C'];
    expect(valores(...linhas)).toEqual([5000]);
    expect(ignoradas(...linhas)).toEqual([{ linha: 2, motivo: 'tipo "" não diz se o valor é débito ou crédito' }]);
  });

  it('só marca o crédito, mas os débitos têm sinal: vale o sinal, e positivo sem marca é recusado', () => {
    const linhas = ['data;descricao;valor;D/C', '05/01/2026;Mercado;-100,00;', '06/01/2026;Salario;5000,00;C', '07/01/2026;Loja;30,00;'];
    expect(valores(...linhas)).toEqual([-100, 5000]);
    expect(ignoradas(...linhas)).toEqual([{ linha: 4, motivo: 'tipo "" não diz se o valor é débito ou crédito' }]);
  });

  it('tipo que fala de saída sem dar certeza é recusado com o motivo', () => {
    const linhas = [
      'data;descricao;valor;tipo',
      '05/01/2026;Luz;100,00;Débito automático',
      '06/01/2026;Boleto;20,00;Pagamento',
      '07/01/2026;Loja;5,00;Estorno de débito',
    ];
    expect(valores(...linhas)).toEqual([]);
    expect(ignoradas(...linhas).map(({ motivo }) => motivo)).toEqual([
      'tipo "Débito automático" não diz se o valor é débito ou crédito',
      'tipo "Pagamento" não diz se o valor é débito ou crédito',
      'tipo "Estorno de débito" não diz se o valor é débito ou crédito',
    ]);
  });

  it('com sinal nos valores, "Pagamento" ou "Estorno de débito" não atrapalham', () => {
    const linhas = ['data;descricao;valor;tipo', '05/01/2026;Luz;-100,00;Débito automático', '06/01/2026;Fatura;20,00;Pagamento', '07/01/2026;Loja;5,00;Estorno de débito'];
    expect(valores(...linhas)).toEqual([-100, 20, 5]);
  });

  it('D/C misturado com tipo vazio ou desconhecido: só entra o que tem sinal certo', () => {
    const linhas = [
      'data;descricao;valor;tipo',
      '05/01/2026;Mercado;100,00;D',
      '06/01/2026;Estorno;20,00;C',
      '07/01/2026;Loja;5,00;',
      '08/01/2026;Luz;7,00;Débito automático',
    ];
    expect(valores(...linhas)).toEqual([-100, 20]);
    expect(ignoradas(...linhas).map(({ linha }) => linha)).toEqual([4, 5]);
  });

  it('lançamento que lembra linha de saldo continua entrando', () => {
    const linhas = [
      'data;descricao;valor;tipo',
      '05/01/2026;Saldo de férias;100,00;Pix',
      '06/01/2026;Saldo devedor cartão;-50,00;Compra',
      '07/01/2026;Resgate;10,00;Pix',
    ];
    expect(valores(...linhas)).toEqual([100, -50, 10]);
  });

  it('tipo vazio ou contrário ao sinal: a linha é recusada com o motivo, não adivinhada', () => {
    const linhas = ['data;descricao;valor;tipo', '05/01/2026;Mercado;100,00;D', '06/01/2026;Loja;30,00;', '07/01/2026;Estorno;-20,00;C'];
    expect(valores(...linhas)).toEqual([-100]);
    expect(ignoradas(...linhas)).toEqual([
      { linha: 3, motivo: 'tipo "" não diz se o valor é débito ou crédito' },
      { linha: 4, motivo: 'valor "-20,00" negativo marcado como "C", mas o arquivo usa valores sem sinal' },
    ]);
  });
});

describe('vírgula decimal sem aspas em linha a que falta uma coluna', () => {
  it('a linha é recusada em vez de entrar só com os inteiros', () => {
    const linhas = ['data,descricao,valor,categoria', '2026-01-05,Mercado,-45,90', '2026-01-06,Uber,-1.234,5'];
    expect(valores(...linhas)).toEqual([]);
    expect(ignoradas(...linhas).map(({ motivo }) => motivo)).toEqual([
      'valor "-45" seguido de "90": se são os centavos, o valor precisa estar entre aspas',
      'valor "-1.234" seguido de "5": se são os centavos, o valor precisa estar entre aspas',
    ]);
  });

  it('número pequeno de verdade ao lado do valor continua aceito', () => {
    expect(valores('data,descricao,valor,parcela', '2026-01-05,Loja,-45,10')).toEqual([-45]);
    expect(valores('data,descricao,valor,codigo', '2026-01-05,Loja,-45.50,10', '2026-01-06,Loja,-45,11')).toEqual([-45.5, -45]);
  });
});

describe('linhas de saldo do extrato', () => {
  it.each(['SALDO ANTERIOR', 'Saldo do dia', 'SALDO', 'S A L D O', 'Saldo final', 'Saldo disponível', 'SALDO DO DIA 05/01', 'Saldo em 05/01/2026', 'Opening balance'])(
    '"%s" fica de fora, com o motivo',
    (descricao) => {
      const linhas = ['data;lançamento;valor', `04/01/2026;${descricao};1.000,00`, '05/01/2026;Mercado;-100,00'];
      expect(valores(...linhas)).toEqual([-100]);
      expect(ignoradas(...linhas)).toEqual([{ linha: 2, motivo: MOTIVO_LINHA_DE_SALDO }]);
    },
  );

  it.each(['Saldo de férias', 'Pagamento saldo devedor', 'Saldão de Móveis', 'Resgate saldo FGTS'])('"%s" é um lançamento comum', (descricao) => {
    expect(valores('data;descricao;valor', `04/01/2026;${descricao};-50,00`)).toEqual([-50]);
  });
});

describe('OFX com lançamento sem fechamento', () => {
  const lancamento = (dia: string, valor: string, nome: string, fim = '</STMTTRN>') =>
    `<STMTTRN>\n<DTPOSTED>202601${dia}\n<TRNAMT>${valor}\n<FITID>${dia}\n<NAME>${nome}\n${fim}\n`;
  const ler = (conteudo: string) => {
    const { linhas, ignoradas: fora } = new OfxParserService().ler(conteudo);
    return { valores: linhas.map((linha) => linha.valor), fora };
  };

  it('arquivo cortado no meio do último: ele não entra e a prévia avisa', () => {
    expect(ler(`<OFX>\n${lancamento('05', '-10.00', 'Um')}<STMTTRN>\n<DTPOSTED>20260106\n<TRNAMT>-2`)).toEqual({
      valores: [-10],
      fora: [{ linha: 8, motivo: 'lançamento incompleto: o arquivo parece cortado' }],
    });
  });

  it('arquivo cortado entre dois lançamentos também avisa', () => {
    expect(ler(`<OFX>\n${lancamento('05', '-10.00', 'Um')}`)).toEqual({
      valores: [-10],
      fora: [{ linha: 7, motivo: 'o arquivo termina antes do fim: podem faltar lançamentos' }],
    });
  });

  it('sem fechamento no meio, os dois lançamentos entram', () => {
    expect(ler(`<OFX>\n${lancamento('05', '-10.00', 'Um', '')}${lancamento('06', '-20.00', 'Dois')}</OFX>`)).toEqual({ valores: [-10, -20], fora: [] });
  });

  it('linha de saldo dentro do OFX fica de fora', () => {
    expect(ler(`<OFX>${lancamento('05', '900.00', 'SALDO DO DIA')}${lancamento('06', '-20.00', 'Dois')}</OFX>`)).toMatchObject({
      valores: [-20],
      fora: [{ motivo: MOTIVO_LINHA_DE_SALDO }],
    });
  });
});
