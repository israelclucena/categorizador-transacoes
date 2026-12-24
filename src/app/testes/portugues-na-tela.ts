/** Procura português que tenha sobrado na tela em inglês. Usado nos testes de unidade e, no navegador de
 * verdade, por `scripts/e2e-idioma.mjs` (por isso não importa nada e não usa sintaxe que o Node não tire). */

type No = string | number | boolean | null | ((...argumentos: never[]) => unknown) | { [chave: string]: No };

/** Argumentos de exemplo para os textos que não aceitam qualquer coisa no lugar do valor. */
const EXEMPLOS: Record<string, unknown[][]> = {
  'importacao.colunasNaoReconhecidas': [[['X1']]],
  'importacao.faltando.duvidoso': [['X1', ['X2', 'X3']]],
  'ignoradas.resumo': [
    [1, [{ linha: 2, motivo: 'X1' }], 0],
    [9, [{ linha: 2, motivo: 'X1' }], 8],
  ],
};
/** Cobrem o singular, o plural, o zero, o texto ausente e as opções por extenso. */
const GERAIS: unknown[][] = [
  [1, 1, 1, 1, 1, 1],
  [0, 0, 0, 0, 0, 0],
  [7, 7, 7, 7, 7, 7],
  ['X1', 'puladas', null, 'X4', 'X5', 'X6'],
  ['X1', 'mantidas', 'X3', 'X4', 'X5', 'X6'],
  ['X1', null, null, 'X4', 'X5', 'X6'],
];

/** Todas as frases de um arquivo de textos, com o caminho da chave; as que recebem valor saem preenchidas. */
export function frases(textos: object, prefixo = ''): { chave: string; tipo: string; textos: string[] }[] {
  return Object.entries(textos as Record<string, No>).flatMap(([nome, valor]) => {
    const chave = prefixo + nome;
    if (typeof valor === 'object' && valor !== null) {
      return frases(valor, `${chave}.`);
    }
    if (typeof valor !== 'function') {
      return [{ chave, tipo: typeof valor, textos: [String(valor)] }];
    }
    const preencher = valor as (...argumentos: unknown[]) => unknown;
    return [{ chave, tipo: 'function', textos: (EXEMPLOS[chave] ?? GERAIS).map((exemplo) => String(preencher(...exemplo))) }];
  });
}

const palavras = (texto: string): string[] => texto.toLowerCase().match(/\p{L}{2,}/gu) ?? [];

/** Palavras que só existem nos textos em português. */
export function palavrasSoDoPortugues(pt: object, en: object): Set<string> {
  const todas = (textos: object) => frases(textos).flatMap((frase) => frase.textos.flatMap(palavras));
  const doIngles = new Set(todas(en));
  return new Set(todas(pt).filter((palavra) => !doIngles.has(palavra)));
}

/** Trechos com alguma palavra em português ou alguma letra acentuada, depois de tirar o que é da pessoa
 * (descrições, etiquetas, nomes de arquivo). */
export function acharPortugues(trechos: string[], soDoPortugues: ReadonlySet<string>, dados: string[]): string[] {
  const doMaiorParaOMenor = [...dados].sort((a, b) => b.length - a.length);
  return trechos.filter((trecho) => {
    const resto = doMaiorParaOMenor.reduce((texto, dado) => texto.replaceAll(dado, ' '), trecho);
    return /[à-öø-ÿ]/i.test(resto) || palavras(resto).some((palavra) => soDoPortugues.has(palavra));
  });
}

/** Tudo o que a pessoa lê ou o leitor de tela fala, inclusive dentro dos componentes do Material. Pula o
 * que se declara em outro idioma (`lang`), como o nome "Português" no seletor. Roda também no navegador. */
export function lerTela(raiz: Element = document.body): string[] {
  const trechos: string[] = [];
  const visitar = (no: Node): void => {
    if (no.nodeType === 3) {
      trechos.push(no.textContent ?? '');
      return;
    }
    if (no instanceof Element) {
      if (['SCRIPT', 'STYLE'].includes(no.tagName) || (no.getAttribute('lang') ?? 'en').startsWith('pt')) {
        return;
      }
      for (const atributo of ['aria-label', 'aria-description', 'aria-valuetext', 'title', 'alt', 'placeholder', 'data-label']) {
        trechos.push(no.getAttribute(atributo) ?? '');
      }
      if (no instanceof HTMLInputElement && no.type === 'text') {
        trechos.push(no.value);
      }
      no.shadowRoot?.childNodes.forEach(visitar);
    }
    no.childNodes.forEach(visitar);
  };
  visitar(raiz);
  return [...new Set(trechos.map((trecho) => trecho.replace(/\s+/g, ' ').trim()).filter(Boolean))];
}
