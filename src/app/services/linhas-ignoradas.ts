import { LinhaIgnorada } from './csv-parser.service';

/** Resumo numa frase, para anúncio de leitor de tela e mensagem de erro. Vazio se não houve
 * nenhuma. Cita só as primeiras: a lista completa fica na tela. */
export function resumirIgnoradas(ignoradas: LinhaIgnorada[], citadas = 3): string {
  if (ignoradas.length === 0) {
    return '';
  }
  const total = ignoradas.length === 1 ? '1 linha ignorada' : `${ignoradas.length} linhas ignoradas`;
  const motivos = ignoradas.slice(0, citadas).map(({ linha, motivo }) => `linha ${linha}, ${motivo}`);
  const resto = ignoradas.length - motivos.length;
  return `${total}: ${motivos.join('; ')}${resto > 0 ? `; e mais ${resto}` : ''}.`;
}
