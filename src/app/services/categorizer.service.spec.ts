import { CategorizerService } from './categorizer.service';

describe('CategorizerService', () => {
  const service = new CategorizerService();

  it('categoriza transporte por palavra-chave', () => {
    expect(service.sugerir('Uber Trip 123')).toBe('Transporte');
  });

  it('categoriza alimentação por palavra-chave', () => {
    expect(service.sugerir('iFood Restaurante X')).toBe('Alimentação');
  });

  it('categoriza moradia por palavra-chave', () => {
    expect(service.sugerir('Pagamento Aluguel Dezembro')).toBe('Moradia');
  });

  it('é case-insensitive', () => {
    expect(service.sugerir('NETFLIX.COM')).toBe('Lazer');
  });

  it('cai em Outros quando não reconhece', () => {
    expect(service.sugerir('Transferência Diversos ABC')).toBe('Outros');
  });
});
