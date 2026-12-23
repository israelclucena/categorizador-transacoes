import { DivisaoService } from './divisao.service';
import { Transacao } from '../models/transaction';

describe('DivisaoService', () => {
  let service: DivisaoService;

  beforeEach(() => {
    service = new DivisaoService();
  });

  function transacao(overrides: Partial<Transacao> = {}): Transacao {
    return {
      id: 't1',
      data: '2026-01-05',
      descricao: 'Mercado Central',
      valor: -45.9,
      categoria: 'Alimentação',
      categoriaCorrigida: false,
      ...overrides,
    };
  }

  describe('validar', () => {
    it('aceita 2 partes cuja soma fecha exatamente com o total', () => {
      const resultado = service.validar(-45.9, [
        { categoria: 'Alimentação', valor: -30 },
        { categoria: 'Saúde', valor: -15.9 },
      ]);
      expect(resultado.ok).toBe(true);
      expect(resultado.erro).toBeNull();
    });

    it('aceita o máximo de 5 partes', () => {
      const resultado = service.validar(-100, [
        { categoria: 'A', valor: -20 },
        { categoria: 'B', valor: -20 },
        { categoria: 'C', valor: -20 },
        { categoria: 'D', valor: -20 },
        { categoria: 'E', valor: -20 },
      ]);
      expect(resultado.ok).toBe(true);
    });

    it('rejeita menos de 2 partes', () => {
      const resultado = service.validar(-45.9, [{ categoria: 'Alimentação', valor: -45.9 }]);
      expect(resultado.ok).toBe(false);
      expect(resultado.erro).toContain('entre 2 e 5');
    });

    it('rejeita mais de 5 partes', () => {
      const partes = Array.from({ length: 6 }, (_, i) => ({ categoria: `Cat${i}`, valor: -10 }));
      const resultado = service.validar(-60, partes);
      expect(resultado.ok).toBe(false);
      expect(resultado.erro).toContain('entre 2 e 5');
    });

    it('rejeita parte sem categoria', () => {
      const resultado = service.validar(-45.9, [
        { categoria: '', valor: -30 },
        { categoria: 'Saúde', valor: -15.9 },
      ]);
      expect(resultado.ok).toBe(false);
      expect(resultado.erro).toContain('categoria');
    });

    it('rejeita parte com valor zero', () => {
      const resultado = service.validar(-45.9, [
        { categoria: 'Alimentação', valor: -45.9 },
        { categoria: 'Saúde', valor: 0 },
      ]);
      expect(resultado.ok).toBe(false);
    });

    it('rejeita parte com sinal oposto ao da transação original', () => {
      const resultado = service.validar(-45.9, [
        { categoria: 'Alimentação', valor: -60 },
        { categoria: 'Saúde', valor: 14.1 },
      ]);
      expect(resultado.ok).toBe(false);
      expect(resultado.erro).toContain('sinal');
    });

    it('rejeita soma que não fecha com o total', () => {
      const resultado = service.validar(-45.9, [
        { categoria: 'Alimentação', valor: -30 },
        { categoria: 'Saúde', valor: -10 },
      ]);
      expect(resultado.ok).toBe(false);
      expect(resultado.erro).toContain('soma');
    });

    it('fecha a soma em centavos mesmo com erro clássico de ponto flutuante (0.1 + 0.2)', () => {
      // 0.1 + 0.2 = 0.30000000000000004 em ponto flutuante puro -- a validação em centavos
      // (Math.round(valor * 100)) tem que considerar isso fechado com 0.3.
      const resultado = service.validar(0.3, [
        { categoria: 'A', valor: 0.1 },
        { categoria: 'B', valor: 0.2 },
      ]);
      expect(resultado.ok).toBe(true);
    });

    it('rejeita diferença de 1 centavo entre a soma e o total', () => {
      const resultado = service.validar(-45.9, [
        { categoria: 'Alimentação', valor: -30 },
        { categoria: 'Saúde', valor: -15.91 },
      ]);
      expect(resultado.ok).toBe(false);
    });
  });

  describe('expandir', () => {
    it('mantém intacta uma transação sem partes', () => {
      const t = transacao();
      const resultado = service.expandir([t]);
      expect(resultado).toEqual([t]);
    });

    it('substitui uma transação dividida pelas suas partes, cada uma com a categoria e valor próprios', () => {
      const t = transacao({
        valor: -45.9,
        categoria: 'Alimentação',
        categoriaCorrigida: true,
        partes: [
          { id: 'p1', categoria: 'Alimentação', valor: -30 },
          { id: 'p2', categoria: 'Saúde', valor: -15.9 },
        ],
      });
      const resultado = service.expandir([t]);
      expect(resultado).toHaveLength(2);
      expect(resultado[0]).toMatchObject({ id: 'p1', categoria: 'Alimentação', valor: -30, data: t.data });
      expect(resultado[1]).toMatchObject({ id: 'p2', categoria: 'Saúde', valor: -15.9, data: t.data });
      expect(resultado[0].partes).toBeUndefined();
    });

    it('a soma das partes expandidas bate com o valor original da transação', () => {
      const t = transacao({
        valor: -45.9,
        partes: [
          { id: 'p1', categoria: 'Alimentação', valor: -30 },
          { id: 'p2', categoria: 'Saúde', valor: -15.9 },
        ],
      });
      const resultado = service.expandir([t]);
      const soma = resultado.reduce((s, item) => s + item.valor, 0);
      expect(Math.round(soma * 100)).toBe(Math.round(t.valor * 100));
    });

    it('mistura transações divididas e normais preservando a ordem relativa', () => {
      const normal = transacao({ id: 'n1' });
      const dividida = transacao({
        id: 'd1',
        partes: [
          { id: 'p1', categoria: 'Alimentação', valor: -30 },
          { id: 'p2', categoria: 'Saúde', valor: -15.9 },
        ],
      });
      const resultado = service.expandir([normal, dividida]);
      expect(resultado.map((item) => item.id)).toEqual(['n1', 'p1', 'p2']);
    });
  });

  describe('criarPartes', () => {
    it('gera uma ParteTransacao com id único por valor informado', () => {
      const partes = service.criarPartes([
        { categoria: 'Alimentação', valor: -30 },
        { categoria: 'Saúde', valor: -15.9 },
      ]);
      expect(partes).toHaveLength(2);
      expect(partes[0].categoria).toBe('Alimentação');
      expect(partes[0].valor).toBe(-30);
      expect(partes[0].id).not.toBe(partes[1].id);
    });
  });
});
