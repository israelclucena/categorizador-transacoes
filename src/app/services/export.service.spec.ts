import { vi } from 'vitest';
import { Transacao } from '../models/transaction';
import { ExportService } from './export.service';

function transacao(parcial: Partial<Transacao>): Transacao {
  return {
    id: '1',
    data: '2026-01-05',
    descricao: 'Mercado',
    valor: -10,
    categoria: 'Alimentação',
    categoriaCorrigida: false,
    ...parcial,
  };
}

describe('ExportService', () => {
  const service = new ExportService();

  it('gera o cabeçalho correto mesmo sem transações', () => {
    expect(service.gerarCsv([])).toBe('data,descricao,valor,categoria');
  });

  it('gera uma linha simples sem caracteres especiais', () => {
    const csv = service.gerarCsv([transacao({ descricao: 'Uber Trip', valor: -18.4, categoria: 'Transporte' })]);
    expect(csv).toBe('data,descricao,valor,categoria\r\n2026-01-05,Uber Trip,-18.40,Transporte');
  });

  it('preserva acentuação sem escapar (UTF-8 puro)', () => {
    const csv = service.gerarCsv([transacao({ descricao: 'Padaria São José', categoria: 'Alimentação' })]);
    expect(csv).toContain('Padaria São José');
    expect(csv).toContain('Alimentação');
  });

  it('coloca entre aspas um campo com vírgula', () => {
    const csv = service.gerarCsv([transacao({ descricao: 'Mercado, loja 2' })]);
    expect(csv).toContain('"Mercado, loja 2"');
  });

  it('escapa aspas duplas duplicando-as, dentro de aspas externas', () => {
    const csv = service.gerarCsv([transacao({ descricao: 'Restaurante "Sabor"' })]);
    expect(csv).toContain('"Restaurante ""Sabor"""');
  });

  it('coloca entre aspas um campo com vírgula E acento ao mesmo tempo', () => {
    const csv = service.gerarCsv([transacao({ descricao: 'Padaria, São José' })]);
    expect(csv).toContain('"Padaria, São José"');
  });

  it('trata categoria vazia sem quebrar a linha (campo fica em branco)', () => {
    const t = transacao({ categoria: '' as Transacao['categoria'] });
    const csv = service.gerarCsv([t]);
    const linhaDados = csv.split('\r\n')[1];
    expect(linhaDados).toBe('2026-01-05,Mercado,-10.00,');
  });

  it('trata descrição vazia sem quebrar a linha', () => {
    const t = transacao({ descricao: '' });
    const csv = service.gerarCsv([t]);
    const linhaDados = csv.split('\r\n')[1];
    expect(linhaDados).toBe('2026-01-05,,-10.00,Alimentação');
  });

  it('formata valor negativo com duas casas decimais', () => {
    const csv = service.gerarCsv([transacao({ valor: -152.3 })]);
    expect(csv).toContain(',-152.30,');
  });

  it('formata valor positivo com duas casas decimais', () => {
    const csv = service.gerarCsv([transacao({ valor: 4500 })]);
    expect(csv).toContain(',4500.00,');
  });

  it('gera uma linha por transação, na mesma ordem recebida', () => {
    const csv = service.gerarCsv([
      transacao({ id: '1', descricao: 'Uber', categoria: 'Transporte' }),
      transacao({ id: '2', descricao: 'iFood', categoria: 'Alimentação' }),
      transacao({ id: '3', descricao: 'Netflix', categoria: 'Lazer' }),
    ]);
    const linhas = csv.split('\r\n');
    expect(linhas.length).toBe(4);
    expect(linhas[1]).toContain('Uber');
    expect(linhas[2]).toContain('iFood');
    expect(linhas[3]).toContain('Netflix');
  });

  it('usa CRLF entre as linhas (RFC4180)', () => {
    const csv = service.gerarCsv([transacao({}), transacao({ id: '2' })]);
    expect(csv.includes('\r\n')).toBe(true);
    expect(csv.includes('\n\n')).toBe(false);
  });

  it('não escapa um campo que só tem acento, sem vírgula/aspas', () => {
    const csv = service.gerarCsv([transacao({ categoria: 'Saúde' })]);
    const linhaDados = csv.split('\r\n')[1];
    expect(linhaDados.endsWith(',Saúde')).toBe(true);
  });

  it('round-trip: cada linha de dados tem exatamente 4 campos lógicos', () => {
    const csv = service.gerarCsv([
      transacao({ descricao: 'Mercado, com vírgula e "aspas"' }),
    ]);
    const linhaDados = csv.split('\r\n')[1];
    // campo com vírgula/aspas fica entre aspas externas -> ainda é 1 campo lógico
    expect(linhaDados.startsWith('2026-01-05,"Mercado, com vírgula e ""aspas"""')).toBe(true);
    expect(linhaDados.endsWith(',Alimentação')).toBe(true);
  });

  it('baixarCsv cria um link temporário, aciona o clique e revoga a URL do blob', () => {
    const criarObjectUrl = vi.fn(() => 'blob:fake-url');
    const revogarObjectUrl = vi.fn();
    (URL as unknown as { createObjectURL: typeof criarObjectUrl }).createObjectURL =
      criarObjectUrl;
    (URL as unknown as { revokeObjectURL: typeof revogarObjectUrl }).revokeObjectURL =
      revogarObjectUrl;
    const clickSpy = vi.fn();
    const linkFake = { href: '', download: '', click: clickSpy } as unknown as HTMLAnchorElement;
    const createElementSpy = vi.spyOn(document, 'createElement').mockReturnValue(linkFake);

    service.baixarCsv('data,descricao,valor,categoria', 'export.csv');

    expect(criarObjectUrl).toHaveBeenCalledTimes(1);
    expect(linkFake.download).toBe('export.csv');
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(revogarObjectUrl).toHaveBeenCalledWith('blob:fake-url');

    createElementSpy.mockRestore();
  });
});
