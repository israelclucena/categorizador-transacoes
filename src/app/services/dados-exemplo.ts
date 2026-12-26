/** Os dois arquivos de `public/`, um por idioma. */
const ARQUIVOS_DE_EXEMPLO = ['dados-exemplo.csv', 'sample-data.csv'];

/** Orçamento que vem com o exemplo, para o bloco dele já aparecer preenchido. */
export const ORCAMENTO_DO_EXEMPLO = 3000;

export function ehArquivoDeExemplo(nome: string): boolean {
  return ARQUIVOS_DE_EXEMPLO.includes(nome);
}

/**
 * Traz o extrato de exemplo para hoje: o último mês do arquivo vira o mês corrente e os outros vêm logo antes
 * dele. Assim o orçamento (que fala do mês corrente), a evolução e a comparação com o mês anterior têm o que
 * mostrar em qualquer dia do ano. O que cairia depois de hoje fica de fora, e o dia 31 vira o último dia de um
 * mês mais curto.
 */
export function exemploParaHoje(csv: string, hoje = new Date()): string {
  const [cabecalho, ...linhas] = csv.trim().split(/\r?\n/);
  const partes = linhas.map((linha) => ({ ano: +linha.slice(0, 4), mes: +linha.slice(5, 7), dia: +linha.slice(8, 10), resto: linha.slice(10) }));
  const emMeses = ({ ano, mes }: { ano: number; mes: number }) => ano * 12 + mes - 1;
  const deslocamento = hoje.getFullYear() * 12 + hoje.getMonth() - partes.reduce((ultimo, linha) => Math.max(ultimo, emMeses(linha)), 0);
  const doisDigitos = (numero: number) => String(numero).padStart(2, '0');
  const ateHoje = `${hoje.getFullYear()}-${doisDigitos(hoje.getMonth() + 1)}-${doisDigitos(hoje.getDate())}`;
  const trazidas = partes.map((linha) => {
    const total = emMeses(linha) + deslocamento;
    const [ano, mes] = [Math.floor(total / 12), (total % 12) + 1];
    const ultimoDia = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
    return `${ano}-${doisDigitos(mes)}-${doisDigitos(Math.min(linha.dia, ultimoDia))}${linha.resto}`;
  });
  return [cabecalho, ...trazidas.filter((linha) => linha.slice(0, 10) <= ateHoje)].join('\n');
}
