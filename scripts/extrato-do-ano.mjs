// Extrato inventado do resumo do ano, usado pelo e2e e pelos prints do README.

/** Um ano fechado, com estorno em março, e dois meses do ano anterior. Tudo inventado. */
export function csvDeExemplo(meses) {
  const linhas = meses.flatMap((mes, i) => [
    `${mes}-05,Salario Empresa Exemplo,5200.00`,
    `${mes}-06,Aluguel Exemplo,-${(1450 + (i > 6 ? 90 : 0)).toFixed(2)}`,
    `${mes}-10,Mercado Exemplo,-${(612.35 + ((i * 137) % 410)).toFixed(2)}`,
    `${mes}-12,Uber Exemplo,-${(88.4 + ((i * 53) % 190)).toFixed(2)}`,
    ...(i % 3 === 0 ? [`${mes}-15,Farmacia Exemplo,-${(74.9 + i * 11).toFixed(2)}`] : []),
    ...(i % 2 === 0 ? [`${mes}-18,Cinema Exemplo,-${(62 + i * 9).toFixed(2)}`] : []),
    ...(i === 2 ? [`${mes}-20,Mercado Exemplo estorno,45.10`] : []),
    ...(i === 11 ? [`${mes}-20,Loja Exemplo Presentes,-1180.00`] : []),
  ]);
  return ['data,descricao,valor', ...linhas].join('\n');
}
export const DOZE = Array.from({ length: 12 }, (_, i) => `2025-${String(i + 1).padStart(2, '0')}`);
export const CHEIO = csvDeExemplo(['2024-11', '2024-12', ...DOZE]);
