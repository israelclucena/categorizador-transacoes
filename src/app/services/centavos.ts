/** Valor em centavos inteiros, para somar e comparar sem o resto do ponto flutuante (0,1 + 0,2). */
export function emCentavos(valor: number): number {
  return Math.round(Number(valor.toFixed(2)) * 100) + 0;
}

/** 33.335 -> 33.34: o valor que a tela mostra passa a ser também o que se guarda. */
export function arredondarCentavos(valor: number): number {
  return emCentavos(valor) / 100;
}
