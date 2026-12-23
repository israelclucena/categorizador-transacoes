import { TestBed } from '@angular/core/testing';
import { CategoriesService } from './categories.service';
import { CategorizerService } from './categorizer.service';

describe('CategorizerService', () => {
  let service: CategorizerService;

  beforeEach(() => {
    localStorage.clear();
    service = TestBed.inject(CategorizerService);
  });

  afterEach(() => localStorage.clear());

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

  it('categoria padrão renomeada: sugere o nome novo, mesmo que outra tenha ficado com o antigo', () => {
    const categorias = TestBed.inject(CategoriesService);
    categorias.renomear('Transporte', 'Mobilidade');
    categorias.renomear('Lazer', 'Transporte');

    expect(service.sugerir('Uber Trip 123')).toBe('Mobilidade');
  });
});
