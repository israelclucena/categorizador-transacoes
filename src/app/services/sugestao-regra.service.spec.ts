import { TestBed } from '@angular/core/testing';
import { SugestaoRegraService } from './sugestao-regra.service';
import { Transacao } from '../models/transaction';

describe('SugestaoRegraService', () => {
  let service: SugestaoRegraService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(SugestaoRegraService);
  });

  describe('sugerirTrecho', () => {
    it('remove o número de documento no fim da descrição', () => {
      expect(service.sugerirTrecho('iFood Pedido 4521')).toBe('iFood Pedido');
    });

    it('remove uma data no formato dd/mm/aaaa', () => {
      expect(service.sugerirTrecho('Uber Trip 20/12/2026')).toBe('Uber Trip');
    });

    it('remove data (aaaa-mm-dd) e número de documento, mesmo em posições diferentes', () => {
      expect(service.sugerirTrecho('Pagamento Boleto 2026-01-15 Doc 98765')).toBe('Pagamento Boleto Doc');
    });

    it('remove um número de documento com zeros à esquerda no meio da descrição', () => {
      expect(service.sugerirTrecho('PIX Transferencia 000123456 Joao Silva')).toBe('PIX Transferencia Joao Silva');
    });

    it('descrição sem número nem data fica inalterada', () => {
      expect(service.sugerirTrecho('Mercado Bom Preco')).toBe('Mercado Bom Preco');
    });

    it('descrição feita só de números/datas cai de volta para o texto original (nada sobra)', () => {
      expect(service.sugerirTrecho('12345 20/12/2026')).toBe('12345 20/12/2026');
    });
  });

  describe('contarTransacoesParaReclassificar', () => {
    const transacao = (descricao: string, categoria: string): Transacao => ({
      id: descricao,
      data: '2026-01-01',
      descricao,
      valor: -10,
      categoria,
      categoriaCorrigida: false,
    });

    it('conta só as que casam o trecho e ainda não estão na categoria alvo', () => {
      const transacoes = [
        transacao('iFood Pedido 1111', 'Outros'),
        transacao('iFood Pedido 2222', 'Outros'),
        transacao('iFood Pedido 3333', 'Alimentação'),
        transacao('Mercado Bom Preco', 'Outros'),
      ];

      expect(service.contarTransacoesParaReclassificar(transacoes, 'iFood Pedido', 'Alimentação')).toBe(2);
    });

    it('é case-insensitive no trecho e na descrição', () => {
      const transacoes = [transacao('IFOOD PEDIDO 4444', 'Outros')];

      expect(service.contarTransacoesParaReclassificar(transacoes, 'ifood pedido', 'Alimentação')).toBe(1);
    });

    it('trecho vazio não conta nada', () => {
      const transacoes = [transacao('iFood Pedido 1111', 'Outros')];

      expect(service.contarTransacoesParaReclassificar(transacoes, '   ', 'Alimentação')).toBe(0);
    });
  });
});
