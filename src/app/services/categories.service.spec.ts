import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { CategoriesService } from './categories.service';
import { CATEGORIAS } from '../models/transaction';

describe('CategoriesService', () => {
  let service: CategoriesService;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({});
    service = TestBed.inject(CategoriesService);
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('semeia a lista com as categorias padrão na primeira execução', () => {
    expect(service.categorias().map((c) => c.nome)).toEqual([...CATEGORIAS]);
    expect(service.categorias().every((c) => !c.arquivada)).toBe(true);
  });

  it('cria uma categoria nova', () => {
    const nova = service.criar('Pets');

    expect(nova).not.toBeNull();
    expect(service.nomesAtivos()).toContain('Pets');
  });

  it('ignora criação com nome vazio', () => {
    const resultado = service.criar('   ');

    expect(resultado).toBeNull();
    expect(service.categorias().length).toBe(CATEGORIAS.length);
  });

  it('não permite criar duas categorias com o mesmo nome (case-insensitive)', () => {
    service.criar('Pets');
    const duplicada = service.criar('pets');

    expect(duplicada).toBeNull();
    expect(service.categorias().filter((c) => c.nome.toLowerCase() === 'pets').length).toBe(1);
  });

  it('renomeia uma categoria existente e retorna o nome anterior', () => {
    const [primeira] = service.categorias();

    const anterior = service.renomear(primeira.id, 'Nova Categoria');

    expect(anterior).toBe(primeira.nome);
    expect(service.categorias()[0].nome).toBe('Nova Categoria');
  });

  it('renomear para um nome já existente é ignorado', () => {
    const [primeira, segunda] = service.categorias();

    const resultado = service.renomear(primeira.id, segunda.nome);

    expect(resultado).toBeNull();
    expect(service.categorias()[0].nome).toBe(primeira.nome);
  });

  it('renomear para o mesmo nome (sem mudança real) é ignorado', () => {
    const [primeira] = service.categorias();

    const resultado = service.renomear(primeira.id, primeira.nome);

    expect(resultado).toBeNull();
  });

  it('renomear com nome vazio é ignorado', () => {
    const [primeira] = service.categorias();

    const resultado = service.renomear(primeira.id, '   ');

    expect(resultado).toBeNull();
    expect(service.categorias()[0].nome).toBe(primeira.nome);
  });

  it('arquivar uma categoria some ela das opções ativas, mas ela continua na lista completa', () => {
    const [primeira] = service.categorias();

    const ok = service.arquivar(primeira.id);

    expect(ok).toBe(true);
    expect(service.nomesAtivos()).not.toContain(primeira.nome);
    expect(service.categorias().some((c) => c.id === primeira.id && c.arquivada)).toBe(true);
  });

  it('não permite arquivar a última categoria ativa restante', () => {
    for (const categoria of service.categorias().slice(1)) {
      service.arquivar(categoria.id);
    }
    const [ultimaAtiva] = service.categoriasAtivas();
    expect(service.categoriasAtivas().length).toBe(1);

    const ok = service.arquivar(ultimaAtiva.id);

    expect(ok).toBe(false);
    expect(service.nomesAtivos()).toContain(ultimaAtiva.nome);
  });

  it('desarquivar devolve a categoria às opções ativas', () => {
    const [primeira] = service.categorias();
    service.arquivar(primeira.id);

    service.desarquivar(primeira.id);

    expect(service.nomesAtivos()).toContain(primeira.nome);
  });

  it('opcoesParaSelecao inclui a categoria atual mesmo arquivada, sem duplicar as ativas', () => {
    const [primeira] = service.categorias();
    service.arquivar(primeira.id);

    const opcoes = service.opcoesParaSelecao(primeira.nome);

    expect(opcoes.filter((nome) => nome === primeira.nome).length).toBe(1);
    expect(opcoes.length).toBe(service.nomesAtivos().length + 1);
  });

  it('opcoesParaSelecao não duplica quando a categoria atual já está ativa', () => {
    const [primeira] = service.categorias();

    const opcoes = service.opcoesParaSelecao(primeira.nome);

    expect(opcoes).toEqual(service.nomesAtivos());
  });

  it('restaurarPadrao descarta categorias personalizadas e arquivamentos, voltando ao seed', () => {
    service.criar('Pets');
    const [primeira] = service.categorias();
    service.arquivar(primeira.id);

    service.restaurarPadrao();

    expect(service.categorias().map((c) => c.nome)).toEqual([...CATEGORIAS]);
    expect(service.categorias().every((c) => !c.arquivada)).toBe(true);
  });

  it('restaurarCategorias substitui a lista inteira (usado por desfazer)', () => {
    const antes = service.categorias();
    service.criar('Pets');

    service.restaurarCategorias(antes);

    expect(service.categorias()).toEqual(antes);
  });
});

describe('CategoriesService — persistência local', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('persiste uma categoria criada: uma nova instância do serviço a recarrega do localStorage', () => {
    TestBed.configureTestingModule({});
    const primeiraInstancia = TestBed.inject(CategoriesService);
    primeiraInstancia.criar('Pets');

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({});
    const segundaInstancia = TestBed.inject(CategoriesService);

    expect(segundaInstancia.nomesAtivos()).toContain('Pets');
  });

  it('persiste uma renomeação: uma nova instância do serviço recarrega o nome novo', () => {
    TestBed.configureTestingModule({});
    const primeiraInstancia = TestBed.inject(CategoriesService);
    const [primeira] = primeiraInstancia.categorias();
    primeiraInstancia.renomear(primeira.id, 'Nova Categoria');

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({});
    const segundaInstancia = TestBed.inject(CategoriesService);

    expect(segundaInstancia.categorias()[0].nome).toBe('Nova Categoria');
  });

  it('armazenamento indisponível (localStorage lança) não impede o serviço de funcionar em memória', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('SecurityError: localStorage bloqueado');
    });
    TestBed.configureTestingModule({});
    const servicoComFalha = TestBed.inject(CategoriesService);

    expect(() => servicoComFalha.criar('Pets')).not.toThrow();
    expect(servicoComFalha.nomesAtivos()).toContain('Pets');

    vi.restoreAllMocks();
  });

  it('armazenamento indisponível na leitura inicial (getItem lança) ainda semeia as categorias padrão', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError: localStorage bloqueado');
    });
    TestBed.configureTestingModule({});
    const servico = TestBed.inject(CategoriesService);

    expect(servico.categorias().map((c) => c.nome)).toEqual([...CATEGORIAS]);

    vi.restoreAllMocks();
  });
});
