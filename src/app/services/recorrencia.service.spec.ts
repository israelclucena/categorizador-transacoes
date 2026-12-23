import { Transacao } from '../models/transaction';
import { detectarRecorrentes, normalizarDescricaoRecorrente } from './recorrencia.service';

function transacao(parcial: Partial<Transacao> & Pick<Transacao, 'data' | 'descricao' | 'valor'>): Transacao {
  return { id: 'x', categoria: 'Outros', categoriaCorrigida: false, ...parcial };
}

describe('normalizarDescricaoRecorrente', () => {
  it('remove número de parcela, data e código, caixa e espaçamento', () => {
    expect(normalizarDescricaoRecorrente('Netflix.com 4521')).toBe('netflix.com');
    expect(normalizarDescricaoRecorrente('NETFLIX.COM 09/12')).toBe('netflix.com');
    expect(normalizarDescricaoRecorrente('  netflix.com  Parc 02/12  ')).toBe('netflix.com parc');
  });

  it('descrição que é só números/código normaliza pra string vazia', () => {
    expect(normalizarDescricaoRecorrente('4521 09/12')).toBe('');
  });
});

describe('detectarRecorrentes', () => {
  it('3 meses seguidos com mesma descrição e valor exato viram recorrente', () => {
    const transacoes = [
      transacao({ data: '2026-10-05', descricao: 'Netflix.com', valor: -39.9 }),
      transacao({ data: '2026-11-05', descricao: 'Netflix.com', valor: -39.9 }),
      transacao({ data: '2026-12-05', descricao: 'Netflix.com', valor: -39.9 }),
    ];
    const itens = detectarRecorrentes(transacoes, new Set());
    expect(itens).toHaveLength(1);
    expect(itens[0]).toMatchObject({
      chave: 'netflix.com',
      nome: 'Netflix.com',
      valorMedio: -39.9,
      ultimoMes: '2026-12',
      mesesSeguidos: 3,
      subiuMaisDe10: false,
    });
  });

  it('tolerância: variação pequena (≤10%) entre meses continua contando como a mesma assinatura, sem aviso', () => {
    const transacoes = [
      transacao({ data: '2026-11-10', descricao: 'Academia Exemplo', valor: -100 }),
      transacao({ data: '2026-12-10', descricao: 'Academia Exemplo', valor: -108 }), // +8%, dentro da tolerância
    ];
    const itens = detectarRecorrentes(transacoes, new Set());
    expect(itens).toHaveLength(1);
    expect(itens[0].mesesSeguidos).toBe(2);
    expect(itens[0].subiuMaisDe10).toBe(false);
  });

  it('tolerância: mais de uma transição fora de 10% descarta o item (valores não se parecem)', () => {
    const transacoes = [
      transacao({ data: '2026-09-10', descricao: 'Loja Exemplo', valor: -10 }),
      transacao({ data: '2026-10-10', descricao: 'Loja Exemplo', valor: -50 }), // +400%
      transacao({ data: '2026-11-10', descricao: 'Loja Exemplo', valor: -15 }), // -70%
      transacao({ data: '2026-12-10', descricao: 'Loja Exemplo', valor: -90 }), // +500%
    ];
    expect(detectarRecorrentes(transacoes, new Set())).toEqual([]);
  });

  it('mês faltando no meio quebra a cadeia: só conta a sequência contígua até o mês mais recente', () => {
    const transacoes = [
      transacao({ data: '2026-09-15', descricao: 'Spotify', valor: -21.9 }),
      transacao({ data: '2026-10-15', descricao: 'Spotify', valor: -21.9 }),
      // novembro faltando
      transacao({ data: '2026-12-15', descricao: 'Spotify', valor: -21.9 }),
    ];
    // só dezembro na cadeia mais recente (1 mês) -- não vira recorrente ainda.
    expect(detectarRecorrentes(transacoes, new Set())).toEqual([]);
  });

  it('mês faltando no meio: cadeia recente com 2+ meses aparece, mas sem contar os meses antes da lacuna', () => {
    const transacoes = [
      transacao({ data: '2026-08-15', descricao: 'Spotify', valor: -21.9 }),
      transacao({ data: '2026-09-15', descricao: 'Spotify', valor: -21.9 }),
      // outubro faltando
      transacao({ data: '2026-11-15', descricao: 'Spotify', valor: -21.9 }),
      transacao({ data: '2026-12-15', descricao: 'Spotify', valor: -21.9 }),
    ];
    const itens = detectarRecorrentes(transacoes, new Set());
    expect(itens).toHaveLength(1);
    expect(itens[0].mesesSeguidos).toBe(2);
    expect(itens[0].ultimoMes).toBe('2026-12');
  });

  it('valor que sobe mais de 10%: continua recorrente e fica marcado com o aviso de alta', () => {
    const transacoes = [
      transacao({ data: '2026-10-05', descricao: 'Streaming Exemplo', valor: -30 }),
      transacao({ data: '2026-11-05', descricao: 'Streaming Exemplo', valor: -30 }),
      transacao({ data: '2026-12-05', descricao: 'Streaming Exemplo', valor: -36 }), // +20%
    ];
    const itens = detectarRecorrentes(transacoes, new Set());
    expect(itens).toHaveLength(1);
    expect(itens[0].subiuMaisDe10).toBe(true);
    expect(itens[0].percentualVariacao).toBeCloseTo(20, 5);
    expect(itens[0].mesesSeguidos).toBe(3);
  });

  it('item dispensado não aparece mesmo com o padrão de recorrência batendo', () => {
    const transacoes = [
      transacao({ data: '2026-11-05', descricao: 'Academia Exemplo', valor: -100 }),
      transacao({ data: '2026-12-05', descricao: 'Academia Exemplo', valor: -100 }),
    ];
    expect(detectarRecorrentes(transacoes, new Set(['academia exemplo']))).toEqual([]);
  });

  it('receitas (valor positivo) nunca entram na detecção', () => {
    const transacoes = [
      transacao({ data: '2026-11-05', descricao: 'Salario Exemplo', valor: 4000 }),
      transacao({ data: '2026-12-05', descricao: 'Salario Exemplo', valor: 4000 }),
    ];
    expect(detectarRecorrentes(transacoes, new Set())).toEqual([]);
  });

  it('só 1 mês de dado não é recorrente', () => {
    const transacoes = [transacao({ data: '2026-12-05', descricao: 'Netflix.com', valor: -39.9 })];
    expect(detectarRecorrentes(transacoes, new Set())).toEqual([]);
  });

  it('descrições diferentes não se misturam (menos a parte numérica, que é ignorada)', () => {
    const transacoes = [
      transacao({ data: '2026-11-05', descricao: 'Netflix.com 111', valor: -39.9 }),
      transacao({ data: '2026-12-05', descricao: 'Spotify 222', valor: -39.9 }),
    ];
    expect(detectarRecorrentes(transacoes, new Set())).toEqual([]);
  });

  it('assinatura encerrada há mais de um ano fica de fora', () => {
    const transacoes = [
      transacao({ data: '2025-08-10', descricao: 'Academia Exemplo', valor: -100 }),
      transacao({ data: '2025-09-10', descricao: 'Academia Exemplo', valor: -100 }),
      transacao({ data: '2026-12-01', descricao: 'Mercado Exemplo', valor: -80 }),
    ];
    expect(detectarRecorrentes(transacoes, new Set())).toEqual([]);
  });

  it('cobrança no mês anterior ao último importado ainda conta; dois meses antes, não', () => {
    const academia = [
      transacao({ data: '2026-10-10', descricao: 'Academia Exemplo', valor: -100 }),
      transacao({ data: '2026-11-10', descricao: 'Academia Exemplo', valor: -100 }),
    ];
    const receita = (data: string) => transacao({ data, descricao: 'Salario Exemplo', valor: 4000 });
    expect(detectarRecorrentes([...academia, receita('2026-12-01')], new Set())).toHaveLength(1);
    expect(detectarRecorrentes([...academia, receita('2027-01-01')], new Set())).toEqual([]);
  });

  it('duas cobranças de mesma descrição no mês são somadas: 5 + 10 = 15 por mês', () => {
    const transacoes = ['2026-11', '2026-12'].flatMap((mes) => [
      transacao({ data: `${mes}-03`, descricao: 'Google Play', valor: -5 }),
      transacao({ data: `${mes}-20`, descricao: 'Google Play', valor: -10 }),
    ]);
    const itens = detectarRecorrentes(transacoes, new Set());
    expect(itens).toHaveLength(1);
    expect(itens[0].valorMedio).toBe(-15);
    expect(itens[0].subiuMaisDe10).toBe(false);
  });
});
