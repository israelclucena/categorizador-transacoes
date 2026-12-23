import { TestBed } from '@angular/core/testing';
import { Transacao } from '../models/transaction';
import { LIMITE_PILHA_DESFAZER, prepararReversao, UndoService } from './undo.service';

describe('UndoService', () => {
  let service: UndoService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(UndoService);
  });

  it('começa sem nenhuma ação para desfazer', () => {
    expect(service.podeDesfazer()).toBe(false);
    expect(service.desfazer()).toBeNull();
  });

  it('empilhar uma ação habilita desfazer', () => {
    service.empilhar({ tipo: 'correcao', descricao: 'Ação X', restaurar: () => {} });

    expect(service.podeDesfazer()).toBe(true);
  });

  it('desfazer executa a restauração da última ação empilhada e a remove da pilha', () => {
    const restaurar = vi.fn();
    service.empilhar({ tipo: 'correcao', descricao: 'Ação X', restaurar });

    const acao = service.desfazer();

    expect(restaurar).toHaveBeenCalledTimes(1);
    expect(acao?.descricao).toBe('Ação X');
    expect(service.podeDesfazer()).toBe(false);
  });

  it('desfazer múltiplas vezes segue a ordem LIFO (última ação entra, primeira sai)', () => {
    const ordem: string[] = [];
    service.empilhar({ tipo: 'correcao', descricao: 'A', restaurar: () => ordem.push('A') });
    service.empilhar({ tipo: 'regra', descricao: 'B', restaurar: () => ordem.push('B') });
    service.empilhar({ tipo: 'regra', descricao: 'C', restaurar: () => ordem.push('C') });

    service.desfazer();
    service.desfazer();
    service.desfazer();

    expect(ordem).toEqual(['C', 'B', 'A']);
  });

  it('desfazer com a pilha vazia não lança erro e retorna null', () => {
    expect(() => service.desfazer()).not.toThrow();
    expect(service.desfazer()).toBeNull();
  });

  it('limite da pilha: empilhar mais que o limite descarta as ações mais antigas', () => {
    for (let i = 0; i < LIMITE_PILHA_DESFAZER + 5; i++) {
      service.empilhar({ tipo: 'regra', descricao: `ação-${i}`, restaurar: () => {} });
    }

    expect(service.pilha().length).toBe(LIMITE_PILHA_DESFAZER);
    // as 5 mais antigas (0..4) foram descartadas; a pilha começa em ação-5
    expect(service.pilha()[0].descricao).toBe('ação-5');
    expect(service.pilha()[service.pilha().length - 1].descricao).toBe(
      `ação-${LIMITE_PILHA_DESFAZER + 4}`,
    );
  });

  it('limpar() esvazia a pilha sem executar nenhuma restauração', () => {
    const restaurar = vi.fn();
    service.empilhar({ tipo: 'correcao', descricao: 'Ação X', restaurar });

    service.limpar();

    expect(service.podeDesfazer()).toBe(false);
    expect(restaurar).not.toHaveBeenCalled();
  });
});

describe('prepararReversao', () => {
  const base: Transacao = {
    id: 't1',
    data: '2026-01-02',
    descricao: 'Mercado Exemplo',
    valor: -10,
    categoria: 'Alimentação',
    categoriaCorrigida: false,
  };
  const outra: Transacao = { ...base, id: 't2' };

  it('volta só os campos que a ação mudou e mantém outro campo alterado depois', () => {
    const reverter = prepararReversao([base, outra], [{ ...base, categoria: 'Lazer' }, outra]);

    const atual = [{ ...base, categoria: 'Lazer', nota: 'escrita depois' }, outra];

    expect(reverter(atual)).toEqual([{ ...base, nota: 'escrita depois' }, outra]);
  });

  it('campo alterado de novo depois da ação fica com o valor mais recente', () => {
    const reverter = prepararReversao([base], [{ ...base, categoria: 'Lazer' }]);
    const atual = [{ ...base, categoria: 'Saúde' }];

    expect(reverter(atual)).toEqual(atual);
  });

  it('mantém transação que entrou depois e não ressuscita a que saiu', () => {
    const reverter = prepararReversao([base, outra], [{ ...base, nota: 'a' }, { ...outra, nota: 'a' }]);
    const nova: Transacao = { ...base, id: 't3', nota: 'a' };

    expect(reverter([{ ...outra, nota: 'a' }, nova])).toEqual([outra, nova]);
  });
});
