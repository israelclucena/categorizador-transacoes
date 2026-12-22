import { TestBed } from '@angular/core/testing';
import { RulesFileService } from './rules-file.service';
import { RegraCategorizacao } from '../models/rule';

describe('RulesFileService', () => {
  let service: RulesFileService;

  const regrasExemplo: RegraCategorizacao[] = [
    { id: 'r1', padrao: 'Posto Shell', categoria: 'Transporte' },
    { id: 'r2', padrao: 'Netflix', categoria: 'Lazer' },
  ];

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(RulesFileService);
  });

  it('ida e volta: validar(gerarJson(regras)) devolve as mesmas regras', () => {
    const json = service.gerarJson(regrasExemplo);

    const resultado = service.validar(json);

    expect(resultado.ok).toBe(true);
    expect(resultado.regras).toEqual(regrasExemplo);
  });

  it('ida e volta com lista vazia', () => {
    const json = service.gerarJson([]);

    const resultado = service.validar(json);

    expect(resultado.ok).toBe(true);
    expect(resultado.regras).toEqual([]);
  });

  it('recusa JSON quebrado (sintaxe inválida), sem lançar', () => {
    const resultado = service.validar('{ isso não é json');

    expect(resultado.ok).toBe(false);
    expect(resultado.erro).toContain('JSON válido');
    expect(resultado.regras).toEqual([]);
  });

  it('recusa um arquivo que não é um objeto (ex.: array solto)', () => {
    const resultado = service.validar('[1,2,3]');

    expect(resultado.ok).toBe(false);
    expect(resultado.erro).toContain('Formato de arquivo não reconhecido');
  });

  it('recusa versão de formato desconhecida', () => {
    const resultado = service.validar(JSON.stringify({ versao: 999, regras: regrasExemplo }));

    expect(resultado.ok).toBe(false);
    expect(resultado.erro).toContain('não é suportada');
  });

  it('recusa quando "versao" está ausente', () => {
    const resultado = service.validar(JSON.stringify({ regras: regrasExemplo }));

    expect(resultado.ok).toBe(false);
  });

  it('recusa quando "regras" não é uma lista', () => {
    const resultado = service.validar(JSON.stringify({ versao: 1, regras: 'não é lista' }));

    expect(resultado.ok).toBe(false);
    expect(resultado.erro).toContain('precisa ser uma lista');
  });

  it('recusa regra sem "padrao"', () => {
    const resultado = service.validar(JSON.stringify({ versao: 1, regras: [{ id: 'r1', categoria: 'Outros' }] }));

    expect(resultado.ok).toBe(false);
    expect(resultado.erro).toContain('formato inválido');
  });

  it('recusa regra com categoria vazia', () => {
    const resultado = service.validar(
      JSON.stringify({ versao: 1, regras: [{ id: 'r1', padrao: 'Shell', categoria: '   ' }] }),
    );

    expect(resultado.ok).toBe(false);
  });

  it('nomeArquivo usa a data informada no formato aaaa-mm-dd', () => {
    const nome = service.nomeArquivo(new Date(2026, 11, 20));

    expect(nome).toBe('regras-categorizacao-2026-12-20.json');
  });

  it('gerarJson grava a versão atual do formato', () => {
    const json = service.gerarJson(regrasExemplo);

    expect(JSON.parse(json).versao).toBe(2);
  });

  it('ida e volta: validar(gerarJson(regras, metas)) devolve as mesmas regras e metas', () => {
    const metasExemplo = { Transporte: 300, Lazer: 150 };
    const json = service.gerarJson(regrasExemplo, metasExemplo);

    const resultado = service.validar(json);

    expect(resultado.ok).toBe(true);
    expect(resultado.regras).toEqual(regrasExemplo);
    expect(resultado.metas).toEqual(metasExemplo);
  });

  it('arquivo antigo (versão 1, sem "metas") continua carregando -- metas vem null, não erro', () => {
    const resultado = service.validar(JSON.stringify({ versao: 1, regras: regrasExemplo }));

    expect(resultado.ok).toBe(true);
    expect(resultado.regras).toEqual(regrasExemplo);
    expect(resultado.metas).toBeNull();
  });

  it('recusa "metas" em formato inválido (valor não numérico)', () => {
    const resultado = service.validar(
      JSON.stringify({ versao: 2, regras: regrasExemplo, metas: { Transporte: 'muito' } }),
    );

    expect(resultado.ok).toBe(false);
    expect(resultado.erro).toContain('meta(s) em formato inválido');
  });

  it('recusa "metas" com valor <= 0', () => {
    const resultado = service.validar(JSON.stringify({ versao: 2, regras: regrasExemplo, metas: { Transporte: 0 } }));

    expect(resultado.ok).toBe(false);
  });
});
