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

function semBom(csv: string): string {
  return csv.startsWith('﻿') ? csv.slice(1) : csv;
}

describe('ExportService', () => {
  const service = new ExportService();

  it('gera o cabeçalho correto (separador ;) mesmo sem transações', () => {
    expect(semBom(service.gerarCsv([]))).toBe('data;descricao;valor;categoria;etiquetas;nota;identificador');
  });

  it('inclui o BOM UTF-8 no início do CSV (Excel em pt-BR reconhece acentuação sem assistente)', () => {
    const csv = service.gerarCsv([]);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
  });

  it('gera uma linha simples sem caracteres especiais', () => {
    const csv = service.gerarCsv([transacao({ descricao: 'Uber Trip', valor: -18.4, categoria: 'Transporte' })]);
    expect(semBom(csv)).toBe(
      'data;descricao;valor;categoria;etiquetas;nota;identificador\r\n2026-01-05;Uber Trip;-18,40;Transporte;;;id:1',
    );
  });

  it('exporta etiquetas (unidas por vírgula) e nota em colunas próprias', () => {
    const csv = service.gerarCsv([
      transacao({ descricao: 'Uber Trip', etiquetas: ['viagem', 'reembolsável'], nota: 'cliente X' }),
    ]);
    const linhaDados = semBom(csv).split('\r\n')[1];
    expect(linhaDados).toBe('2026-01-05;Uber Trip;-10,00;Alimentação;viagem,reembolsável;cliente X;id:1');
  });

  it('transação sem etiquetas nem nota exporta os dois campos em branco', () => {
    const csv = service.gerarCsv([transacao({})]);
    const linhaDados = semBom(csv).split('\r\n')[1];
    expect(linhaDados.endsWith(';;;id:1')).toBe(true);
  });

  it('preserva acentuação sem escapar (UTF-8 puro)', () => {
    const csv = service.gerarCsv([transacao({ descricao: 'Padaria São José', categoria: 'Alimentação' })]);
    expect(csv).toContain('Padaria São José');
    expect(csv).toContain('Alimentação');
  });

  it('não escapa mais vírgula dentro da descrição (vírgula deixou de ser o separador)', () => {
    const csv = service.gerarCsv([transacao({ descricao: 'Mercado, loja 2' })]);
    expect(csv).toContain(';Mercado, loja 2;');
  });

  it('coloca entre aspas um campo com ponto e vírgula (separador atual)', () => {
    const csv = service.gerarCsv([transacao({ descricao: 'Mercado; loja 2' })]);
    expect(csv).toContain('"Mercado; loja 2"');
  });

  it('escapa aspas duplas duplicando-as, dentro de aspas externas', () => {
    const csv = service.gerarCsv([transacao({ descricao: 'Restaurante "Sabor"' })]);
    expect(csv).toContain('"Restaurante ""Sabor"""');
  });

  it('coloca entre aspas um campo com ponto e vírgula E acento ao mesmo tempo', () => {
    const csv = service.gerarCsv([transacao({ descricao: 'Padaria; São José' })]);
    expect(csv).toContain('"Padaria; São José"');
  });

  it('trata categoria vazia sem quebrar a linha (campo fica em branco)', () => {
    const t = transacao({ categoria: '' as Transacao['categoria'] });
    const csv = service.gerarCsv([t]);
    const linhaDados = semBom(csv).split('\r\n')[1];
    expect(linhaDados).toBe('2026-01-05;Mercado;-10,00;;;;id:1');
  });

  it('trata descrição vazia sem quebrar a linha', () => {
    const t = transacao({ descricao: '' });
    const csv = service.gerarCsv([t]);
    const linhaDados = semBom(csv).split('\r\n')[1];
    expect(linhaDados).toBe('2026-01-05;;-10,00;Alimentação;;;id:1');
  });

  it('formata valor negativo com duas casas decimais', () => {
    const csv = service.gerarCsv([transacao({ valor: -152.3 })]);
    expect(csv).toContain(';-152,30;');
  });

  it('formata valor positivo com duas casas decimais', () => {
    const csv = service.gerarCsv([transacao({ valor: 4500 })]);
    expect(csv).toContain(';4500,00;');
  });

  it('gera uma linha por transação, na mesma ordem recebida', () => {
    const csv = service.gerarCsv([
      transacao({ id: '1', descricao: 'Uber', categoria: 'Transporte' }),
      transacao({ id: '2', descricao: 'iFood', categoria: 'Alimentação' }),
      transacao({ id: '3', descricao: 'Netflix', categoria: 'Lazer' }),
    ]);
    const linhas = semBom(csv).split('\r\n');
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

  it('não escapa um campo que só tem acento, sem ponto-e-vírgula/aspas', () => {
    const csv = service.gerarCsv([transacao({ categoria: 'Saúde' })]);
    const linhaDados = semBom(csv).split('\r\n')[1];
    expect(linhaDados.endsWith(';Saúde;;;id:1')).toBe(true);
  });

  it('round-trip: cada linha de dados tem exatamente 7 campos lógicos', () => {
    const csv = service.gerarCsv([transacao({ descricao: 'Mercado; com ponto-e-vírgula e "aspas"' })]);
    const linhaDados = semBom(csv).split('\r\n')[1];
    // campo com ; ou aspas fica entre aspas externas -> ainda é 1 campo lógico
    expect(linhaDados.startsWith('2026-01-05;"Mercado; com ponto-e-vírgula e ""aspas"""')).toBe(true);
    expect(linhaDados.endsWith(';Alimentação;;;id:1')).toBe(true);
  });

  it.each(['=1+1', '+351', '-desconto', '@loja', '\tTab', '\rCR'])(
    'texto que uma planilha leria como fórmula (%j) ganha apóstrofo em todas as colunas de texto',
    (texto) => {
      const csv = service.gerarCsv([transacao({ descricao: texto, categoria: texto, etiquetas: [texto], nota: texto })]);
      expect(csv.split(`'${texto}`).length - 1).toBe(4);
    },
  );

  it('o valor negativo nunca ganha apóstrofo', () => {
    expect(service.gerarCsv([transacao({ valor: -10 })])).toContain(';-10,00;');
  });

  it('usa o identificador do extrato quando existe, senão o id da transação', () => {
    const linhas = service.gerarCsv([transacao({ id: 'a', identificador: 'FIT-1' }), transacao({ id: 'b' })]).split('\r\n');
    expect(linhas[1].endsWith(';id:FIT-1')).toBe(true);
    expect(linhas[2].endsWith(';id:b')).toBe(true);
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

    service.baixarCsv('data;descricao;valor;categoria', 'export.csv');

    expect(criarObjectUrl).toHaveBeenCalledTimes(1);
    expect(linkFake.download).toBe('export.csv');
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(revogarObjectUrl).toHaveBeenCalledWith('blob:fake-url');

    createElementSpy.mockRestore();
  });

  it('nomeArquivoExportacao gera o nome com a data informada (aaaa-mm-dd)', () => {
    expect(service.nomeArquivoExportacao(new Date(2026, 0, 5))).toBe('transacoes-categorizadas-2026-01-05.csv');
  });

  it('nomeArquivoExportacao usa hoje por padrão quando nenhuma data é passada', () => {
    const hoje = new Date();
    const aaaa = hoje.getFullYear();
    const mm = String(hoje.getMonth() + 1).padStart(2, '0');
    const dd = String(hoje.getDate()).padStart(2, '0');
    expect(service.nomeArquivoExportacao()).toBe(`transacoes-categorizadas-${aaaa}-${mm}-${dd}.csv`);
  });

  describe('gerarCsvResumoMensal', () => {
    it('gera o cabeçalho correto (mes;categoria;total;quantidade) mesmo sem itens', () => {
      expect(semBom(service.gerarCsvResumoMensal([]))).toBe('mes;categoria;total;quantidade');
    });

    it('inclui o BOM UTF-8 no início, igual ao export de transações', () => {
      expect(service.gerarCsvResumoMensal([]).charCodeAt(0)).toBe(0xfeff);
    });

    it('gera uma linha por item, com valor formatado em duas casas decimais', () => {
      const csv = service.gerarCsvResumoMensal([
        { mes: '2026-01', categoria: 'Alimentação', total: -200.5, quantidade: 3 },
      ]);
      expect(semBom(csv)).toBe('mes;categoria;total;quantidade\r\n2026-01;Alimentação;-200,50;3');
    });

    it('preserva valor positivo com duas casas decimais', () => {
      const csv = service.gerarCsvResumoMensal([{ mes: '2026-01', categoria: 'Salário', total: 4500, quantidade: 1 }]);
      expect(semBom(csv)).toContain(';4500,00;1');
    });

    it('protege categoria que uma planilha leria como fórmula', () => {
      const csv = service.gerarCsvResumoMensal([{ mes: '2026-01', categoria: '=1+1', total: -10, quantidade: 1 }]);
      expect(semBom(csv)).toContain("2026-01;'=1+1;-10,00;1");
    });

    it('coloca entre aspas uma categoria com ponto e vírgula', () => {
      const csv = service.gerarCsvResumoMensal([
        { mes: '2026-01', categoria: 'Lazer; Extra', total: -10, quantidade: 1 },
      ]);
      expect(csv).toContain('"Lazer; Extra"');
    });

    it('usa CRLF entre as linhas (RFC4180), igual ao export de transações', () => {
      const csv = service.gerarCsvResumoMensal([
        { mes: '2026-01', categoria: 'Alimentação', total: -10, quantidade: 1 },
        { mes: '2026-02', categoria: 'Alimentação', total: -20, quantidade: 2 },
      ]);
      expect(csv.includes('\r\n')).toBe(true);
      expect(csv.includes('\n\n')).toBe(false);
    });

    it('mês sem item simplesmente não aparece (quem monta a lista decide o recorte)', () => {
      const csv = service.gerarCsvResumoMensal([{ mes: '2026-01', categoria: 'Alimentação', total: -10, quantidade: 1 }]);
      expect(csv).not.toContain('2026-02');
    });
  });

  it('nomeArquivoResumoMensal gera o nome com a data informada (aaaa-mm-dd)', () => {
    expect(service.nomeArquivoResumoMensal(new Date(2026, 0, 5))).toBe('resumo-mensal-categorias-2026-01-05.csv');
  });

  it('nomeArquivoResumoMensal usa hoje por padrão quando nenhuma data é passada', () => {
    const hoje = new Date();
    const aaaa = hoje.getFullYear();
    const mm = String(hoje.getMonth() + 1).padStart(2, '0');
    const dd = String(hoje.getDate()).padStart(2, '0');
    expect(service.nomeArquivoResumoMensal()).toBe(`resumo-mensal-categorias-${aaaa}-${mm}-${dd}.csv`);
  });
});
