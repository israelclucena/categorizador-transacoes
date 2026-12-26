import { CsvParserService } from './csv-parser.service';
import { ordemDasDatas } from './csv-valores';
import { OfxParserService } from './ofx-parser.service';

const csv = (...linhas: string[]) => new CsvParserService().ler(linhas.join('\n'));
const valores = (...celulas: string[]) => csv('data;descricao;valor', ...celulas.map((valor) => `05/01/2026;Loja;${valor}`));

const lancamento = (campos: string) => `<STMTTRN>${campos}</STMTTRN>`;
const ofx = (...campos: string[]) =>
  new OfxParserService().ler(`OFXHEADER:100\n<OFX><BANKTRANLIST>\n${campos.map(lancamento).join('\n')}\n</BANKTRANLIST></OFX>`);

describe('OFX de banco de verdade', () => {
  it.each(['20261399', '20260230', '20260001', '20260100'])('data impossível (%s) é linha ignorada, com o motivo', (data) => {
    const lido = ofx(`<DTPOSTED>${data}<TRNAMT>-10.00<FITID>1<NAME>Padaria`, '<DTPOSTED>20260105<TRNAMT>-20.00<FITID>2<NAME>Mercado');
    expect(lido.linhas.map(({ descricao }) => descricao)).toEqual(['Mercado']);
    expect(lido.ignoradas).toHaveLength(1);
    expect([lido.ignoradas[0].linha, lido.ignoradas[0].motivo]).toEqual([3, `data "${data}" não existe`]);
  });

  it.each([
    ['Livros &amp; Cia', 'Livros & Cia'],
    ['Livros &amp;amp; Cia', 'Livros & Cia'],
    ['A &lt;B&gt; &quot;C&quot; &apos;D&apos; &#39;E&#39; &#x26; F', `A <B> "C" 'D' 'E' & F`],
    ['Pão&nbsp;Quente', 'Pão Quente'],
    ['Tudo &desconhecido; igual', 'Tudo &desconhecido; igual'],
    ['Fora &#99999999; do Unicode', 'Fora &#99999999; do Unicode'],
  ])('"%s" vira "%s"', (no, texto) => {
    expect(ofx(`<DTPOSTED>20260105<TRNAMT>-10.00<FITID>1<NAME>${no}`).linhas[0].descricao).toBe(texto);
  });

  it('lançamento sem nome nem memo é avisado, como a descrição vazia do CSV', () => {
    const lido = ofx('<DTPOSTED>20260105<TRNAMT>-10.00<FITID>1<NAME><MEMO>', '<DTPOSTED>20260105<TRNAMT>-20.00<FITID>2<NAME><MEMO>Só no memo');
    expect(lido.linhas.map(({ descricao }) => descricao)).toEqual(['Só no memo']);
    expect(lido.ignoradas.map(({ motivo }) => motivo)).toEqual(['descrição vazia']);
  });
});

describe('CSV de banco de verdade', () => {
  it.each([
    ['(20.00)', -20],
    ['(1.234,50)', -1234.5],
    ['(R$ 20,00)', -20],
    ['R$ (20,00)', -20],
    ['30.00-', -30],
    ['R$ 30,00-', -30],
    ['30,00 -', -30],
  ])('valor negativo escrito como %s', (texto, valor) => {
    expect(valores(texto).linhas.map((linha) => linha.valor)).toEqual([valor]);
  });

  it.each(['(20.00', '20.00)', '(-20.00)', '-20.00-', '()', '-', '(20.00)-'])('%s não é valor', (texto) => {
    const lido = valores(texto);
    expect([lido.linhas.length, lido.ignoradas.length]).toEqual([0, 1]);
  });

  it('parênteses contam como sinal ao decidir se a coluna de tipo põe o valor em dúvida', () => {
    const lido = csv('data;descricao;valor;tipo', '05/01/2026;Mercado;(100,00);Pagamento', '06/01/2026;Salario;5000,00;TED');
    expect(lido.linhas.map(({ valor }) => valor)).toEqual([-100, 5000]);
  });

  it('separado por tabulação, com campo vazio, aspas e número com espaço', () => {
    const conteudo = 'Data\tDescrição\tDébito\tCrédito\r\n05/01/2026\t"Loja\tdo Zé"\t1 234,50\t\r\n06/01/2026\tSalário\t\t5 000,00\r\n';
    expect(new CsvParserService().detectarFormato(conteudo)!.separador).toBe('\t');
    expect(csv(conteudo).linhas).toEqual([
      { data: '2026-01-05', descricao: 'Loja\tdo Zé', valor: -1234.5 },
      { data: '2026-01-06', descricao: 'Salário', valor: 5000 },
    ]);
  });

  it.each([
    ['UTF-16 LE com marca', [0xff, 0xfe], true],
    ['UTF-16 BE com marca', [0xfe, 0xff], false],
    ['UTF-16 LE sem marca', [], true],
    ['UTF-16 BE sem marca', [], false],
  ])('%s', (_, marca, menorPrimeiro) => {
    const texto = 'data;descricao;valor\n05/01/2026;Pão & Café;-12,50';
    const bytes = new Uint8Array([
      ...marca,
      ...[...texto].flatMap((letra) => {
        const codigo = letra.charCodeAt(0);
        const par = [codigo & 0xff, codigo >> 8];
        return menorPrimeiro ? par : par.reverse();
      }),
    ]);
    expect(new CsvParserService().decodificarConteudo(bytes.buffer)).toBe(texto);
  });
});

describe('ano com 2 dígitos', () => {
  const hoje = new Date('2026-12-26T12:00:00Z');

  it('05/01/26 e 5-1-26 são de 2026', () => {
    const lido = csv('data;descricao;valor', '05/01/26;Padaria;-10,00', '25/02/26;Mercado;-20,00');
    expect(lido.linhas.map(({ data }) => data)).toEqual(['2026-01-05', '2026-02-25']);
    expect(csv('data;descricao;valor', '5-1-26;Padaria;-10,00', '25-2-26;Mercado;-20,00').linhas.map(({ data }) => data)).toEqual([
      '2026-01-05',
      '2026-02-25',
    ]);
  });

  it('data que não existe continua recusada', () => {
    expect(csv('data;descricao;valor', '31/02/26;Padaria;-10,00').ignoradas[0].motivo).toBe('data "31/02/26" não existe');
  });

  it.each([
    [['26-11-03', '26-11-28', '26-12-05'], 'ano-mes-dia'],
    [['03-11-26', '28-11-26', '05-12-26'], 'dia-mes'],
    [['03/11/2026', '28/11/2026'], 'dia-mes'],
    [['11/28/26', '11/30/26'], 'mes-dia'],
    [['2026-11-03'], 'dia-mes'],
  ])('%j: ordem %s', (textos, ordem) => {
    expect(ordemDasDatas(textos, hoje)).toBe(ordem);
  });

  it('com o ano na frente, a data sai na ordem certa', () => {
    const lido = csv('data;descricao;valor', '26-11-03;Padaria;-10,00', '26-11-28;Mercado;-20,00', '26-12-05;Cinema;-30,00');
    expect(lido.linhas.map(({ data }) => data)).toEqual(['2026-11-03', '2026-11-28', '2026-12-05']);
  });
});
