import { AMOSTRA_CEGA, INGLES, INGLES_EM_EXTRATO_PORTUGUES, PORTUGUES } from '../testes/descricoes-coladas-e-ambiguas';
import { Descricoes, EM_INGLES, EM_PORTUGUES } from '../testes/descricoes-de-extrato';
import { categoriaPelasPalavras, normalizar, PALAVRAS_PADRAO } from './palavras-padrao';

/** As palavras e a busca de antes, por pedaço solto de texto: servem de régua para o português não piorar. */
const ANTES: [string, string[]][] = [
  ['Transporte', ['uber', '99app', 'posto', 'combustivel', 'combustível', 'metro', 'metrô', 'onibus', 'ônibus']],
  ['Alimentação', ['mercado', 'restaurante', 'ifood', 'padaria', 'lanchonete', 'supermercado']],
  ['Moradia', ['aluguel', 'condominio', 'condomínio', 'energia', 'água', 'agua', 'internet']],
  ['Lazer', ['cinema', 'netflix', 'spotify', 'ingresso', 'show', 'streaming']],
  ['Saúde', ['farmacia', 'farmácia', 'hospital', 'clinica', 'clínica', 'plano de saude', 'plano de saúde']],
  ['Salário', ['salario', 'salário', 'pagamento folha', 'provento']],
];
const antes = (descricao: string) =>
  ANTES.find(([, palavras]) => palavras.some((palavra) => descricao.toLowerCase().includes(palavra)))?.[0] ?? 'Outros';
const agora = (descricao: string) => categoriaPelasPalavras(descricao) ?? 'Outros';

function conferir(tabela: Descricoes) {
  const casos = Object.entries(tabela).flatMap(([certa, descricoes]) => descricoes.map((descricao) => ({ descricao, certa })));
  return {
    casos,
    antes: casos.filter(({ descricao, certa }) => antes(descricao) === certa).length,
    erros: casos.filter(({ descricao, certa }) => agora(descricao) !== certa).map(({ descricao }) => `${descricao} -> ${agora(descricao)}`),
    pioraram: casos
      .filter(({ descricao, certa }) => antes(descricao) === certa && agora(descricao) !== certa)
      .map(({ descricao }) => descricao),
  };
}

describe('palavras das categorias de fábrica', () => {
  for (const [idioma, tabela] of [
    ['português', EM_PORTUGUES],
    ['inglês', EM_INGLES],
  ] as const) {
    it(`extrato em ${idioma}: acerta pelo menos 90% e nada que acertava antes piora`, () => {
      const { casos, antes: acertosAntes, erros, pioraram } = conferir(tabela);
      const acertos = casos.length - erros.length;

      expect(casos.length).toBeGreaterThanOrEqual(60);
      expect(pioraram).toEqual([]);
      expect(acertos, 'acertos antes e agora').toBeGreaterThan(acertosAntes);
      expect(acertos / casos.length, `erros: ${erros.join('; ')}`).toBeGreaterThanOrEqual(0.9);
    });

    it(`extrato em ${idioma}: o que é "Outros" não entra em nenhuma categoria por engano`, () => {
      expect(tabela['Outros'].map((descricao) => [descricao, agora(descricao)]).filter(([, categoria]) => categoria !== 'Outros')).toEqual([]);
    });
  }

  it.each([
    ['português', PORTUGUES, 221, []],
    ['palavras inglesas em extrato português', INGLES_EM_EXTRATO_PORTUGUES, 7, []],
    ['inglês', INGLES, 66, []],
    ['mais descrições em português', AMOSTRA_CEGA, 83, []],
  ] as const)('palavra colada, cortada ou ambígua (%s): o acerto não cai e nada piora', (_, tabela, minimo, conhecidas) => {
    const { casos, erros, pioraram } = conferir(tabela);
    expect(casos.length - erros.length, erros.join('; ')).toBeGreaterThanOrEqual(minimo);
    expect(pioraram).toEqual(conhecidas);
  });

  it.each([
    ['COMPRA MB PINGO DOCE ALVALADE', 'Alimentação'],
    ['AUCHAN AMADORA', 'Alimentação'],
    ['PARAFARMACIA CONTINENTE', 'Saúde'],
    ['TRF TRANSCONTINENTE CARGAS', 'Outros'],
    ['CARRIS LISBOA', 'Transporte'],
    ['GALP A5 OEIRAS', 'Transporte'],
    ['GALP ENERGIA DD', 'Moradia'],
    ['EDP COMERCIAL DD', 'Moradia'],
    ['DROGASIL 1234', 'Saúde'],
    ['CAFE CARRISSIMA', 'Alimentação'],
  ])('marca conhecida: %s é %s', (descricao, certa) => {
    expect(agora(descricao)).toBe(certa);
  });

  it('o que o banco cola na frente não esconde nem a palavra curta', () => {
    for (const [descricao, certa] of [
      ['PAGUBER', 'Transporte'],
      ['COMPRAPOSTO SOL', 'Transporte'],
      ['PIXMERCADO', 'Alimentação'],
      ['CONTAINTERNET', 'Moradia'],
      ['DMNETFLIX', 'Lazer'],
      ['TEDSALARIO', 'Salário'],
    ]) {
      expect([descricao, agora(descricao)]).toEqual([descricao, certa]);
    }
  });

  it('palavra curta não casa com um pedaço no meio de outra', () => {
    for (const descricao of ['IMPOSTO', 'COMPOSTO', 'DEPOSTO', 'TERMOMETRO', 'METROPOLE', 'SHOWROOM', 'PG E-COMMERCE', 'PIT STOP SHOP', 'MARIA H E B', 'IMPOSTO DO SELO', 'HUBER & FILHOS', 'EXUBERANTE MODAS', 'TRENTON', 'CURRENT ACCOUNT', 'BUSINESS CHECKING', 'PUBLISHERS LTD']) {
      expect([descricao, agora(descricao)]).toEqual([descricao, 'Outros']);
    }
  });

  it('acento, maiúscula, pontuação, apóstrofo e número colado não atrapalham', () => {
    expect(normalizar("  McDonald's  F1234*Café/SÃO ")).toBe(' mcdonalds f 1234 cafe sao ');
    expect(normalizar('PG&E H-E-B')).toBe(' pg & e heb ');
    for (const descricao of ['Metrô', 'METRO', 'metro.sp', 'SHELL1234', 'PG&E', 'posto-shell']) {
      expect([descricao, agora(descricao)]).not.toEqual([descricao, 'Outros']);
    }
  });

  it('o nome que é outra coisa não esconde o resto da descrição', () => {
    expect(agora('MERCADO LIVRE')).toBe('Outros');
    expect(agora('MERCADO PAGO*PADARIA CENTRAL')).toBe('Alimentação');
    expect(agora('METRO BANK UBER TRIP')).toBe('Transporte');
  });

  it('toda palavra está escrita como a descrição normalizada, e nenhuma se repete na mesma categoria', () => {
    for (const { palavras } of PALAVRAS_PADRAO) {
      expect(palavras.filter((palavra) => normalizar(palavra.replace('#', '1')).trim() !== palavra.replace(/\*/g, '').replace('#', '1'))).toEqual([]);
      expect(new Set(palavras).size).toBe(palavras.length);
    }
  });
});
