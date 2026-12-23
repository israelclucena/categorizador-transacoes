import { detectarVersaoOfx, OfxParserService, pareceOfx } from './ofx-parser.service';

const OFX_1X_SGML = `OFXHEADER:100
DATA:OFXSGML
VERSION:102
SECURITY:NONE
ENCODING:USASCII
CHARSET:1252

<OFX>
<BANKMSGSRSV1>
<STMTTRNRS>
<STMTRS>
<BANKTRANLIST>
<STMTTRN>
<TRNTYPE>DEBIT
<DTPOSTED>20260105120000[-3:GMT]
<TRNAMT>-45.90
<FITID>20260105-0001
<NAME>Mercado Compras
</STMTTRN>
<STMTTRN>
<TRNTYPE>CREDIT
<DTPOSTED>20260110
<TRNAMT>3000,00
<FITID>20260110-0002
<MEMO>Salario Mensal
</STMTTRN>
</BANKTRANLIST>
</STMTRS>
</STMTTRNRS>
</BANKMSGSRSV1>
</OFX>`;

const OFX_2X_XML = `<?xml version="1.0" encoding="UTF-8"?>
<?OFX OFXHEADER="200" VERSION="211" SECURITY="NONE" OLDFILEUID="NONE" NEWFILEUID="NONE"?>
<OFX>
  <BANKMSGSRSV1>
    <STMTTRNRS>
      <STMTRS>
        <BANKTRANLIST>
          <STMTTRN>
            <TRNTYPE>DEBIT</TRNTYPE>
            <DTPOSTED>20260215000000.000[-03:EST]</DTPOSTED>
            <TRNAMT>-25.50</TRNAMT>
            <FITID>FIT-9001</FITID>
            <NAME>Uber Corrida</NAME>
            <MEMO>Transporte</MEMO>
          </STMTTRN>
        </BANKTRANLIST>
      </STMTRS>
    </STMTTRNRS>
  </BANKMSGSRSV1>
</OFX>`;

describe('OfxParserService', () => {
  const service = new OfxParserService();

  it('lê OFX 1.x em SGML (tags-folha sem fechamento), convertendo data com fuso e aceitando valor com ponto e com vírgula', () => {
    const linhas = service.parse(OFX_1X_SGML);
    expect(linhas).toEqual([
      { data: '2026-01-05', descricao: 'Mercado Compras', valor: -45.9, identificador: '20260105-0001' },
      { data: '2026-01-10', descricao: 'Salario Mensal', valor: 3000, identificador: '20260110-0002' },
    ]);
  });

  it('lê OFX 2.x em XML bem-formado (tags fechadas), preferindo NAME a MEMO quando os dois existem', () => {
    const linhas = service.parse(OFX_2X_XML);
    expect(linhas).toEqual([
      { data: '2026-02-15', descricao: 'Uber Corrida', valor: -25.5, identificador: 'FIT-9001' },
    ]);
  });

  it('arquivo truncado (STMTTRN sem fechamento) não entra em pane -- só não encontra transações', () => {
    const truncado = OFX_1X_SGML.replace('</STMTTRN>\n</BANKTRANLIST>', '');
    const linhas = service.parse(truncado);
    // o primeiro STMTTRN (fechado) ainda é lido; o segundo (truncado, sem </STMTTRN>) é descartado.
    expect(linhas.length).toBe(1);
    expect(linhas[0].identificador).toBe('20260105-0001');
  });

  it('arquivo sem nenhum STMTTRN retorna lista vazia em vez de lançar erro', () => {
    expect(service.parse('<OFX><BANKMSGSRSV1></BANKMSGSRSV1></OFX>')).toEqual([]);
    expect(service.parse('isso não é um OFX')).toEqual([]);
    expect(service.parse('')).toEqual([]);
  });

  it('bloco sem DTPOSTED ou sem TRNAMT é descartado em vez de virar transação quebrada', () => {
    const semData = `<OFX><STMTTRN><TRNAMT>-10.00<FITID>1<NAME>Sem data</STMTTRN></OFX>`;
    const semValor = `<OFX><STMTTRN><DTPOSTED>20260101<FITID>1<NAME>Sem valor</STMTTRN></OFX>`;
    expect(service.parse(semData)).toEqual([]);
    expect(service.parse(semValor)).toEqual([]);
  });

  it('descrição cai para string vazia quando NAME e MEMO estão ausentes, sem quebrar o parse', () => {
    const semDescricao = `<OFX><STMTTRN><DTPOSTED>20260101<TRNAMT>-10.00<FITID>1</STMTTRN></OFX>`;
    expect(service.parse(semDescricao)).toEqual([{ data: '2026-01-01', descricao: '', valor: -10, identificador: '1' }]);
  });

  it('detectarVersao reconhece 1.x (SGML, sem prólogo XML) e 2.x (prólogo <?xml)', () => {
    expect(detectarVersaoOfx(OFX_1X_SGML)).toBe('1.x');
    expect(detectarVersaoOfx(OFX_2X_XML)).toBe('2.x');
    expect(detectarVersaoOfx('data,descricao,valor\n2026-01-01,Mercado,-10')).toBeNull();
  });

  it('pareceOfx distingue conteúdo OFX de CSV', () => {
    expect(pareceOfx(OFX_1X_SGML)).toBe(true);
    expect(pareceOfx(OFX_2X_XML)).toBe(true);
    expect(pareceOfx('data,descricao,valor\n2026-01-01,Mercado,-10')).toBe(false);
  });

  const comValores = (...valores: string[]) =>
    `<OFX>\n${valores
      .map((valor, i) => `<STMTTRN>\n<DTPOSTED>20260101\n<TRNAMT>${valor}\n<FITID>${i}\n<NAME>Compra\n</STMTTRN>`)
      .join('\n')}\n</OFX>`;

  it.each([
    ['-1,234.56', -1234.56],
    ['-1.234,56', -1234.56],
    ['1,234,567.89', 1234567.89],
    ['-1234.56', -1234.56],
    ['+10,5', 10.5],
  ])('valor %s é lido como %d', (texto, esperado) => {
    expect(service.parse(comValores(texto)).map((linha) => linha.valor)).toEqual([esperado]);
  });

  it('valor que pode ser milhar ou decimal é decidido pelos outros valores do arquivo', () => {
    expect(service.parse(comValores('-1,234', '-45.90')).map((linha) => linha.valor)).toEqual([-1234, -45.9]);
  });

  it('valor em dúvida não é adivinhado: vai para as ignoradas com a linha e o motivo', () => {
    const { linhas, ignoradas } = service.ler(comValores('-1.234', '-50'));
    expect(linhas.map((linha) => linha.valor)).toEqual([-50]);
    expect(ignoradas).toEqual([{ linha: 2, motivo: 'valor "-1.234" ambíguo: pode ser 1234 ou 1,234' }]);
  });
});
