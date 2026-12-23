import { RegraCategorizacao } from '../models/rule';
import { Transacao } from '../models/transaction';

/**
 * A primeira versão do leitor de CSV guardava o campo com as aspas do arquivo: `"Livraria Boa"`, e
 * `"Loja ""X"""` com as aspas de dentro dobradas. Devolve o texto que o campo queria dizer. Texto que
 * não é um campo entre aspas inteiro (`"A" e "B"`) fica como está.
 */
export function tirarAspasDeCampo(texto: string): string {
  const conteudo = /^"((?:[^"]|"")*)"$/.exec(texto.trim())?.[1].replace(/""/g, '"').trim();
  return conteudo || texto;
}

/**
 * A mesma versão parava de ler no separador mesmo dentro das aspas: `"Loja A, Lisboa"` na última coluna
 * virou `"Loja A`, com aspa só no começo. Devolve o pedaço que sobrou, ou null se o nome não foi cortado.
 */
function comecoDeNomeCortado(nome: string): string | null {
  const texto = nome.trim();
  const aspas = texto.split('"').length - 1;
  return texto.startsWith('"') && aspas % 2 === 1 ? texto.slice(1).replace(/""/g, '"').trim() || null : null;
}

/** Diz se `inteiro` é o nome de que `cortado` é o começo. Só há certeza quando ele segue com um
 * separador, que é onde o corte acontecia; senão ("Loja A" e "Loja Antiga") fica a dúvida. Os dois
 * textos precisam chegar com a mesma normalização de maiúsculas e espaços. */
export function completaNomeCortado(cortado: string, inteiro: string): 'certeza' | 'duvida' | null {
  const comeco = comecoDeNomeCortado(cortado);
  if (comeco === null || comecoDeNomeCortado(inteiro) !== null || !inteiro.startsWith(comeco)) {
    return null;
  }
  return /^\s*[,;]/.test(inteiro.slice(comeco.length)) ? 'certeza' : 'duvida';
}

export function transacaoSemAspas(transacao: Transacao): Transacao {
  return { ...transacao, descricao: tirarAspasDeCampo(transacao.descricao) };
}

export function regraSemAspas(regra: RegraCategorizacao): RegraCategorizacao {
  return { ...regra, padrao: tirarAspasDeCampo(regra.padrao) };
}

/** A chave de recorrente perde as palavras com número, e com elas às vezes uma das duas aspas. */
export function chaveRecorrenteSemAspas(chave: string): string {
  return chave.replace(/^"|"$/g, '').trim() || chave;
}
