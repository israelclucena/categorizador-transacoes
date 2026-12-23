import { TestBed } from '@angular/core/testing';
import { BackupCompleto, BackupService, DadosAtuaisBackup } from './backup.service';
import { Transacao } from '../models/transaction';
import { RegraCategorizacao } from '../models/rule';
import { CategoriaItem } from '../models/category';

describe('BackupService', () => {
  let service: BackupService;

  const transacoesExemplo: Transacao[] = [
    { id: 't1', data: '2026-01-05', descricao: 'Mercado Bom Preco', valor: -45.9, categoria: 'Alimentação', categoriaCorrigida: false },
    { id: 't2', data: '2026-01-06', descricao: 'Uber Trip Centro', valor: -22.5, categoria: 'Transporte', categoriaCorrigida: true },
  ];
  const regrasExemplo: RegraCategorizacao[] = [{ id: 'r1', padrao: 'Uber Trip', categoria: 'Transporte' }];
  const categoriasExemplo: CategoriaItem[] = [
    { id: 'Alimentação', nome: 'Alimentação', arquivada: false },
    { id: 'Transporte', nome: 'Transporte', arquivada: false },
  ];
  const metasExemplo = { Alimentação: 500 };
  const preferenciasExemplo = { filtroMes: '2026-01', tema: 'escuro' as const, orcamentoMensal: null };

  function dadosCompletos(): Omit<BackupCompleto, 'versao'> {
    return {
      transacoes: transacoesExemplo,
      regras: regrasExemplo,
      categorias: categoriasExemplo,
      metas: metasExemplo,
      preferencias: preferenciasExemplo,
    };
  }

  const dadosVazios: DadosAtuaisBackup = { transacoes: [], regras: [], categorias: [], metas: {} };

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(BackupService);
  });

  it('ida e volta completa: validar(gerarJson(dados)) devolve exatamente os mesmos dados', () => {
    const json = service.gerarJson(dadosCompletos());

    const resultado = service.validar(json);

    expect(resultado.ok).toBe(true);
    expect(resultado.dados?.transacoes).toEqual(transacoesExemplo);
    expect(resultado.dados?.regras).toEqual(regrasExemplo);
    expect(resultado.dados?.categorias).toEqual(categoriasExemplo);
    expect(resultado.dados?.metas).toEqual(metasExemplo);
    expect(resultado.dados?.preferencias).toEqual(preferenciasExemplo);
  });

  it('ida e volta com uma transação dividida: as partes sobrevivem ao JSON', () => {
    const dividida: Transacao = {
      id: 't3',
      data: '2026-01-07',
      descricao: 'Mercado + Farmacia',
      valor: -45.9,
      categoria: 'Alimentação',
      categoriaCorrigida: true,
      partes: [
        { id: 'p1', categoria: 'Alimentação', valor: -30 },
        { id: 'p2', categoria: 'Saúde', valor: -15.9 },
      ],
    };
    const json = service.gerarJson({ ...dadosCompletos(), transacoes: [...transacoesExemplo, dividida] });

    const resultado = service.validar(json);

    expect(resultado.ok).toBe(true);
    expect(resultado.dados?.transacoes).toEqual([...transacoesExemplo, dividida]);
    expect(resultado.dados?.transacoes[2].partes).toHaveLength(2);
  });

  it('ida e volta com orçamento mensal definido nas preferências', () => {
    const comOrcamento = { filtroMes: '2026-01', tema: 'escuro' as const, orcamentoMensal: 3000 };
    const json = service.gerarJson({ ...dadosCompletos(), preferencias: comOrcamento });

    const resultado = service.validar(json);

    expect(resultado.ok).toBe(true);
    expect(resultado.dados?.preferencias).toEqual(comOrcamento);
  });

  it('arquivo de backup salvo antes do orçamento mensal existir (sem a chave) continua carregando -- orcamentoMensal vira ausente, não erro', () => {
    const resultado = service.validar(
      JSON.stringify({
        versao: 1,
        ...dadosCompletos(),
        preferencias: { filtroMes: '2026-01', tema: 'escuro' }, // formato legado, sem a chave orcamentoMensal
      }),
    );

    expect(resultado.ok).toBe(true);
    expect(resultado.dados?.preferencias.orcamentoMensal).toBeUndefined();
  });

  it('recusa preferências com orçamento mensal inválido (<=0, não numérico)', () => {
    const invalido = JSON.stringify({
      versao: 1,
      ...dadosCompletos(),
      preferencias: { filtroMes: '2026-01', tema: 'escuro', orcamentoMensal: -5 },
    });

    const resultado = service.validar(invalido);

    expect(resultado.ok).toBe(false);
    expect(resultado.erro).toContain('preferencias');
  });

  it('gerarJson grava a versão atual do formato', () => {
    const json = service.gerarJson(dadosCompletos());
    expect(JSON.parse(json).versao).toBe(1);
  });

  it('nomeArquivo usa a data informada no formato aaaa-mm-dd', () => {
    const nome = service.nomeArquivo(new Date(2026, 11, 20));
    expect(nome).toBe('backup-categorizador-transacoes-2026-12-20.json');
  });

  it('recusa arquivo vazio (string vazia) sem lançar', () => {
    const resultado = service.validar('');

    expect(resultado.ok).toBe(false);
    expect(resultado.erro).toContain('JSON válido');
    expect(resultado.dados).toBeNull();
  });

  it('recusa JSON corrompido (sintaxe inválida), sem lançar', () => {
    const resultado = service.validar('{ isso não é json');

    expect(resultado.ok).toBe(false);
    expect(resultado.erro).toContain('JSON válido');
  });

  it('recusa um arquivo corrompido (campo "transacoes" com formato inválido)', () => {
    const resultado = service.validar(
      JSON.stringify({ versao: 1, transacoes: [{ id: 1 }], regras: [], categorias: [], metas: {}, preferencias: preferenciasExemplo }),
    );

    expect(resultado.ok).toBe(false);
    expect(resultado.erro).toContain('transacoes');
  });

  it('recusa arquivo de versão futura (mais nova que o app conhece), sem mudar nada', () => {
    const resultado = service.validar(JSON.stringify({ ...dadosCompletos(), versao: 999 }));

    expect(resultado.ok).toBe(false);
    expect(resultado.erro).toContain('versão mais nova');
    expect(resultado.dados).toBeNull();
  });

  it('recusa um arquivo que não é um objeto (ex.: array solto)', () => {
    const resultado = service.validar('[1,2,3]');

    expect(resultado.ok).toBe(false);
    expect(resultado.erro).toContain('Formato de arquivo não reconhecido');
  });

  describe('planejarRestauracao', () => {
    it('modo "substituir": troca tudo pelo conteúdo do arquivo, preferências incluídas', () => {
      const backup: BackupCompleto = { versao: 1, ...dadosCompletos() };
      const atual: DadosAtuaisBackup = {
        transacoes: [{ id: 'antiga', data: '2025-01-01', descricao: 'Antiga', valor: -1, categoria: 'Outros', categoriaCorrigida: false }],
        regras: [{ id: 'antiga', padrao: 'Antiga', categoria: 'Outros' }],
        categorias: [{ id: 'Outros', nome: 'Outros', arquivada: false }],
        metas: { Outros: 10 },
      };

      const plano = service.planejarRestauracao(atual, backup, 'substituir');

      expect(plano.transacoes).toEqual(transacoesExemplo);
      expect(plano.regras).toEqual(regrasExemplo);
      expect(plano.categorias).toEqual(categoriasExemplo);
      expect(plano.metas).toEqual(metasExemplo);
      expect(plano.preferencias).toEqual(preferenciasExemplo);
      expect(plano.resumo.transacoesJaExistiam).toBe(1);
    });

    it('modo "juntar": soma transações sem duplicar (mesma data+valor+descrição já existente é pulada)', () => {
      const backup: BackupCompleto = { versao: 1, ...dadosCompletos() };
      const atual: DadosAtuaisBackup = {
        transacoes: [transacoesExemplo[0]], // já existe: mesma data/valor/descrição da primeira do arquivo
        regras: [],
        categorias: [],
        metas: {},
      };

      const plano = service.planejarRestauracao(atual, backup, 'juntar');

      expect(plano.transacoes.length).toBe(2); // a já existente + só a segunda nova
      expect(plano.resumo.transacoesNovas).toBe(1);
      expect(plano.resumo.transacoesJaExistiam).toBe(1);
      expect(plano.preferencias).toBeNull();
    });

    it('modo "juntar": não duplica regra com o mesmo padrão (case-insensitive) já existente', () => {
      const backup: BackupCompleto = { versao: 1, ...dadosCompletos() };
      const atual: DadosAtuaisBackup = {
        transacoes: [],
        regras: [{ id: 'existente', padrao: 'uber trip', categoria: 'Transporte' }],
        categorias: [],
        metas: {},
      };

      const plano = service.planejarRestauracao(atual, backup, 'juntar');

      expect(plano.regras.length).toBe(1);
      expect(plano.regras[0].id).toBe('existente');
      expect(plano.resumo.regrasNovas).toBe(0);
      expect(plano.resumo.regrasJaExistiam).toBe(1);
    });

    it('modo "juntar": não duplica categoria com o mesmo nome já existente', () => {
      const backup: BackupCompleto = { versao: 1, ...dadosCompletos() };
      const atual: DadosAtuaisBackup = {
        transacoes: [],
        regras: [],
        categorias: [{ id: 'existente', nome: 'alimentação', arquivada: false }],
        metas: {},
      };

      const plano = service.planejarRestauracao(atual, backup, 'juntar');

      expect(plano.categorias.length).toBe(2); // já existia "alimentação" + só "Transporte" é nova
      expect(plano.resumo.categoriasNovas).toBe(1);
    });

    it('modo "juntar": meta já definida localmente não é sobrescrita pela do arquivo', () => {
      const backup: BackupCompleto = { versao: 1, ...dadosCompletos() };
      const atual: DadosAtuaisBackup = {
        transacoes: [],
        regras: [],
        categorias: [],
        metas: { Alimentação: 999 },
      };

      const plano = service.planejarRestauracao(atual, backup, 'juntar');

      expect(plano.metas['Alimentação']).toBe(999);
      expect(plano.resumo.metasNovas).toBe(0);
      expect(plano.resumo.metasJaExistiam).toBe(1);
    });

    it('modo "juntar" sobre dados atuais vazios acrescenta tudo do arquivo', () => {
      const backup: BackupCompleto = { versao: 1, ...dadosCompletos() };

      const plano = service.planejarRestauracao(dadosVazios, backup, 'juntar');

      expect(plano.transacoes).toEqual(transacoesExemplo);
      expect(plano.regras).toEqual(regrasExemplo);
      expect(plano.categorias).toEqual(categoriasExemplo);
      expect(plano.metas).toEqual(metasExemplo);
    });
  });
});
