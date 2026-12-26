import type { Idioma } from './idioma';

/** Textos da ordem das datas na conferência. Só são baixados com ela. */
const PT = {
  legenda: 'Como ler as datas deste arquivo',
  intervalo: (de: string, ate: string) => `Datas lidas: de ${de} a ${ate}.`,
  nenhuma: 'Lidas assim, nenhuma linha tem uma data que existe.',
  mesPrimeiro: (exemplo: string) => `Este arquivo escreve o mês antes do dia: "${exemplo}" só existe assim.`,
  suposta: (exemplo: string) => `"${exemplo}" pode ser lida de mais de um jeito. Confira antes de importar.`,
  ordens: { 'dia-mes': 'dia/mês/ano', 'mes-dia': 'mês/dia/ano', 'ano-mes-dia': 'ano/mês/dia' },
  leitura: (texto: string, data: string) => `"${texto}" é ${data}`,
  naoExiste: (texto: string) => `"${texto}" não existe assim`,
  noLote: (ordem: string, de: string, ate: string) =>
    `Datas lidas como ${ordem}, de ${de} a ${ate}. Para trocar, importe este arquivo sozinho.`,
};

const EN: typeof PT = {
  legenda: 'How to read the dates in this file',
  intervalo: (de, ate) => `Dates read: ${de} to ${ate}.`,
  nenhuma: 'Read this way, no row has a date that exists.',
  mesPrimeiro: (exemplo) => `This file writes the month before the day: “${exemplo}” only exists that way.`,
  suposta: (exemplo) => `“${exemplo}” can be read in more than one way. Check it before importing.`,
  ordens: { 'dia-mes': 'day/month/year', 'mes-dia': 'month/day/year', 'ano-mes-dia': 'year/month/day' },
  leitura: (texto, data) => `“${texto}” is ${data}`,
  naoExiste: (texto) => `“${texto}” does not exist that way`,
  noLote: (ordem, de, ate) => `Dates read as ${ordem}, ${de} to ${ate}. To change it, import this file on its own.`,
};

export const TEXTOS_DATAS: Record<Idioma, typeof PT> = { pt: PT, en: EN };
