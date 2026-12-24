import { t } from '../idioma/idioma';
import type { LinhaIgnorada } from './csv-parser.service';

/** O motivo é calculado ao ser lido: se a pessoa troca de idioma com a lista aberta, ela acompanha. */
export function linhaIgnorada(linha: number, motivo: () => string): LinhaIgnorada {
  return {
    linha,
    get motivo() {
      return motivo();
    },
  };
}

/** Resumo numa frase, para anúncio de leitor de tela e mensagem de erro. Vazio se não houve
 * nenhuma. Cita só as primeiras: a lista completa fica na tela. */
export function resumirIgnoradas(ignoradas: LinhaIgnorada[], citadas = 3): string {
  if (ignoradas.length === 0) {
    return '';
  }
  const primeiras = ignoradas.slice(0, citadas);
  return t().ignoradas.resumo(ignoradas.length, primeiras, ignoradas.length - primeiras.length);
}
