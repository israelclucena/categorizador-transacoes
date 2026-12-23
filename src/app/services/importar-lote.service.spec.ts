import { TestBed } from '@angular/core/testing';
import { ImportarLoteService, LinhaLoteNova } from './importar-lote.service';
import { Transacao } from '../models/transaction';

function transacao(parcial: Partial<Transacao> & Pick<Transacao, 'data' | 'descricao' | 'valor'>): Transacao {
  return { id: 'x', categoria: 'Outros', categoriaCorrigida: false, ...parcial };
}

const CSV_VALIDO = 'data,descricao,valor\n2026-01-05,Mercado,-45.90\n2026-01-06,Uber,-18.50\n';

describe('ImportarLoteService', () => {
  let service: ImportarLoteService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(ImportarLoteService);
  });

  it('processa um CSV válido sozinho: todas as linhas são novas, sem repetidas nem erro', () => {
    const resultado = service.processarArquivo('extrato.csv', CSV_VALIDO, [], []);
    expect(resultado.status).toBe('concluido');
    expect(resultado.novas).toBe(2);
    expect(resultado.repetidas).toBe(0);
    expect(resultado.erro).toBeNull();
    expect(resultado.linhasNovas.every((linha) => linha.origem === 'csv')).toBe(true);
  });

  it('CSV sem colunas reconhecíveis vira item com erro e motivo, sem lançar', () => {
    const resultado = service.processarArquivo('ilegivel.csv', 'coisa,qualquer\n1,2\n', [], []);
    expect(resultado.status).toBe('erro');
    expect(resultado.novas).toBe(0);
    expect(resultado.erro).toContain('colunas');
  });

  it('OFX sem nenhuma transação vira item com erro, sem lançar', () => {
    const ofxVazio = '<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKTRANLIST></BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>';
    const resultado = service.processarArquivo('vazio.ofx', ofxVazio, [], []);
    expect(resultado.status).toBe('erro');
    expect(resultado.erro).toContain('OFX');
  });

  it('1 arquivo inválido no meio do lote não impede o processamento dos outros: cada chamada é independente', () => {
    const r1 = service.processarArquivo('bom-1.csv', CSV_VALIDO, [], []);
    const r2 = service.processarArquivo('ilegivel.csv', 'coisa,qualquer\n1,2\n', [], []);
    const r3 = service.processarArquivo(
      'bom-2.csv',
      'data,descricao,valor\n2026-02-01,Farmacia,-30\n',
      [],
      [],
    );
    expect(r1.status).toBe('concluido');
    expect(r2.status).toBe('erro');
    expect(r3.status).toBe('concluido');
    expect(r1.novas).toBe(2);
    expect(r3.novas).toBe(1);
  });

  it('duplicata entre arquivos do MESMO lote: a 2ª cópia da mesma transação some como repetida, respeitando a ORDEM de processamento', () => {
    const csvA = 'data,descricao,valor\n2026-03-01,Mercado Compras,-100\n2026-03-02,Padaria,-10\n';
    const csvB = 'data,descricao,valor\n2026-03-01,Mercado Compras,-100\n2026-03-03,Uber,-20\n'; // 1ª linha repete a de csvA

    const resultadoA = service.processarArquivo('arquivo-a.csv', csvA, [], []);
    expect(resultadoA.novas).toBe(2);
    expect(resultadoA.repetidas).toBe(0);

    // csvB processado DEPOIS de A, acumulando as linhas de A como "já aceitas no lote".
    const resultadoB = service.processarArquivo('arquivo-b.csv', csvB, [], resultadoA.linhasNovas);
    expect(resultadoB.novas).toBe(1); // só o Uber é novo
    expect(resultadoB.repetidas).toBe(1); // Mercado Compras já tinha entrado via A
    expect(resultadoB.linhasNovas.map((l) => l.descricao)).toEqual(['Uber']);

    // Invertendo a ORDEM (B antes de A), a 1ª cópia aceita muda: agora é a de B que entra e A repete.
    const resultadoBInvertido = service.processarArquivo('arquivo-b.csv', csvB, [], []);
    expect(resultadoBInvertido.novas).toBe(2);
    const resultadoAInvertido = service.processarArquivo('arquivo-a.csv', csvA, [], resultadoBInvertido.linhasNovas);
    expect(resultadoAInvertido.novas).toBe(1); // só a Padaria é nova
    expect(resultadoAInvertido.repetidas).toBe(1);
  });

  it('duplicata contra o que já existia ANTES do lote (não só entre arquivos do lote)', () => {
    const existentes: Transacao[] = [transacao({ data: '2026-04-01', descricao: 'Salario', valor: 3000 })];
    const csv = 'data,descricao,valor\n2026-04-01,Salario,3000\n2026-04-05,Mercado,-80\n';
    const resultado = service.processarArquivo('abril.csv', csv, existentes, []);
    expect(resultado.novas).toBe(1);
    expect(resultado.repetidas).toBe(1);
  });

  it('identificador (FITID) de um OFX processado antes no lote também pega repetição entre arquivos', () => {
    const ofx1 = `<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKTRANLIST>
      <STMTTRN><TRNTYPE>DEBIT</TRNTYPE><DTPOSTED>20260501</DTPOSTED><TRNAMT>-50.00</TRNAMT><FITID>FIT-9</FITID><MEMO>Mercado</MEMO></STMTTRN>
      </BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;
    const ofx2 = `<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKTRANLIST>
      <STMTTRN><TRNTYPE>DEBIT</TRNTYPE><DTPOSTED>20260501</DTPOSTED><TRNAMT>-50.00</TRNAMT><FITID>FIT-9</FITID><MEMO>Mercado LTDA</MEMO></STMTTRN>
      </BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;

    const r1 = service.processarArquivo('conta-1.ofx', ofx1, [], []);
    expect(r1.novas).toBe(1);
    const r2 = service.processarArquivo('conta-1-export-2.ofx', ofx2, [], r1.linhasNovas as LinhaLoteNova[]);
    expect(r2.novas).toBe(0);
    expect(r2.repetidas).toBe(1);
  });

  it('linha parecida com uma da lista entra como nova e é contada para o aviso', () => {
    const ofx = '<OFX><STMTTRN><DTPOSTED>20260105<TRNAMT>-12.00<FITID>FIT-2<NAME>Padaria</STMTTRN></OFX>';
    const existente = transacao({ data: '2026-01-05', descricao: 'Padaria', valor: -12, identificador: 'FIT-1' });
    expect(service.processarArquivo('extrato.ofx', ofx, [existente], [])).toMatchObject({ novas: 1, repetidas: 0, parecidas: 1 });
  });
});
