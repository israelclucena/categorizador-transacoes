import type { Idioma } from './idioma';

/** Textos do painel de dividir transação. Ficam fora de `textos.pt.ts` e `textos.en.ts` para só serem
 * baixados com ele: aqueles pesam na abertura do app. */
const PT = {
  rotulo: (descricao: string) => `Dividir transação: ${descricao}`,
  titulo: (descricao: string) => `Dividir "${descricao}"`,
  valorTotal: 'Valor total:',
  valorDaParte: (numero: number) => `Valor da parte ${numero}`,
  resto: (numero: number) => `Parte ${numero} (resto calculado):`,
  adicionar: '+ Adicionar parte',
  adicionarDescricao: 'Adicionar parte à divisão',
  remover: '- Remover parte',
  removerDescricao: 'Remover parte da divisão (a última)',
  confirmar: 'Confirmar divisão',
  erroValor: 'Informe um valor numérico para cada parte.',
};

const EN: typeof PT = {
  rotulo: (descricao) => `Split transaction: ${descricao}`,
  titulo: (descricao) => `Split “${descricao}”`,
  valorTotal: 'Total amount:',
  valorDaParte: (numero) => `Amount of part ${numero}`,
  resto: (numero) => `Part ${numero} (what’s left):`,
  adicionar: '+ Add part',
  adicionarDescricao: 'Add part to the split',
  remover: '- Remove part',
  removerDescricao: 'Remove part from the split (the last one)',
  confirmar: 'Confirm split',
  erroValor: 'Enter an amount for each part.',
};

export const TEXTOS_DIVISAO: Record<Idioma, typeof PT> = { pt: PT, en: EN };
