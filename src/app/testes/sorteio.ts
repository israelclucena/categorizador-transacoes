/** Gerador mulberry32: mesma semente, mesma sequência, e a falha se repete. */
export function sortear(semente: number) {
  let estado = semente;
  const proximo = () => {
    estado = (estado + 0x6d2b79f5) | 0;
    let t = Math.imul(estado ^ (estado >>> 15), 1 | estado);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const ate = (max: number) => Math.floor(proximo() * max);
  return { ate, um: <T>(itens: readonly T[]): T => itens[ate(itens.length)] };
}

export type Sorteio = ReturnType<typeof sortear>;
