import { TEXTOS_ANO } from '../idioma/textos-ano';
import { TEXTOS_DATAS } from '../idioma/textos-datas';
import { TEXTOS_DIVISAO } from '../idioma/textos-divisao';
import { TEXTOS_IMPRESSAO } from '../idioma/textos-impressao';
import { EN } from '../idioma/textos.en';
import { PT } from '../idioma/textos.pt';

/** Os textos do app inteiro, somando os que só são baixados com a parte deles. */
export const TODOS_PT = { ...PT, ano: TEXTOS_ANO.pt, datas: TEXTOS_DATAS.pt, painelDivisao: TEXTOS_DIVISAO.pt, impressao: TEXTOS_IMPRESSAO.pt };
export const TODOS_EN: typeof TODOS_PT = {
  ...EN,
  ano: TEXTOS_ANO.en,
  datas: TEXTOS_DATAS.en,
  painelDivisao: TEXTOS_DIVISAO.en,
  impressao: TEXTOS_IMPRESSAO.en,
};
