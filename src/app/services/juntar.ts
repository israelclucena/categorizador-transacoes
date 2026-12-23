/**
 * Junta duas versões de um mesmo dado que partiram da mesma `base`: o que só um lado mudou fica, e
 * quando os dois mudaram o mesmo campo vence `recente`. Em lista, apagar vence editar -- o que saiu
 * de um lado não volta pelo outro.
 */
export function juntar<T>(base: T, anterior: T, recente: T): T {
  if (iguais(recente, base)) {
    return anterior;
  }
  if (iguais(anterior, base)) {
    return recente;
  }
  if (Array.isArray(base) && Array.isArray(anterior) && Array.isArray(recente)) {
    return juntarListas(base, anterior, recente) as T;
  }
  if (ehObjeto(anterior) && ehObjeto(recente)) {
    return juntarCampos(ehObjeto(base) ? base : {}, anterior, recente) as T;
  }
  return recente;
}

/**
 * Devolve `novo` reaproveitando as referências de `atual` em tudo que não mudou. Quem compara por
 * identidade (a pilha de desfazer, por exemplo) continua reconhecendo o que ficou igual.
 */
export function reaproveitar<T>(atual: T, novo: T): T {
  if (iguais(atual, novo)) {
    return atual;
  }
  if (Array.isArray(atual) && Array.isArray(novo)) {
    const porChave = indexar(atual);
    return [...indexar(novo)].map(([chave, item]) => (porChave.has(chave) ? reaproveitar(porChave.get(chave), item) : item)) as T;
  }
  if (ehObjeto(atual) && ehObjeto(novo)) {
    return Object.fromEntries(Object.entries(novo).map(([campo, valor]) => [campo, reaproveitar(atual[campo], valor)])) as T;
  }
  return novo;
}

function juntarCampos(base: Objeto, anterior: Objeto, recente: Objeto): Objeto {
  const campos = new Set([...Object.keys(anterior), ...Object.keys(recente)]);
  return Object.fromEntries(
    [...campos]
      .map((campo) => [campo, iguais(recente[campo], base[campo]) ? anterior[campo] : recente[campo]] as const)
      .filter(([, valor]) => valor !== undefined),
  );
}

function juntarListas(base: unknown[], anterior: unknown[], recente: unknown[]): unknown[] {
  const [naBase, noAnterior, noRecente] = [indexar(base), indexar(anterior), indexar(recente)];
  const emComum = (mapa: Map<string, unknown>) =>
    [...mapa.keys()].filter((chave) => naBase.has(chave) && noAnterior.has(chave) && noRecente.has(chave));
  // A ordem é a do lado que reordenou; o que só existe no outro entra logo depois do seu vizinho de cima.
  const recenteReordenou = !iguais(emComum(naBase), emComum(noRecente));
  const [principal, outro] = recenteReordenou ? [noRecente, noAnterior] : [noAnterior, noRecente];
  const depoisDe = new Map<string | null, string[]>();
  let vizinho: string | null = null;
  for (const chave of outro.keys()) {
    if (principal.has(chave)) {
      vizinho = chave;
    } else {
      depoisDe.set(vizinho, [...(depoisDe.get(vizinho) ?? []), chave]);
    }
  }
  const ordem = [...(depoisDe.get(null) ?? []), ...[...principal.keys()].flatMap((chave) => [chave, ...(depoisDe.get(chave) ?? [])])];
  return ordem
    .filter((chave) => !naBase.has(chave) || (noAnterior.has(chave) && noRecente.has(chave)))
    .map((chave) => {
      if (!noAnterior.has(chave) || !noRecente.has(chave)) {
        return noAnterior.get(chave) ?? noRecente.get(chave);
      }
      return juntar(naBase.get(chave), noAnterior.get(chave), noRecente.get(chave));
    });
}

/** Itens pela identidade (`id`, ou o próprio texto). Identidade repetida ganha um número, para nenhum item sumir. */
function indexar(lista: unknown[]): Map<string, unknown> {
  const vezes = new Map<string, number>();
  return new Map(
    lista.map((item) => {
      const id = String(ehObjeto(item) ? item['id'] : item);
      const vez = vezes.get(id) ?? 0;
      vezes.set(id, vez + 1);
      return [`${vez}:${id}`, item];
    }),
  );
}

type Objeto = Record<string, unknown>;

function ehObjeto(valor: unknown): valor is Objeto {
  return typeof valor === 'object' && valor !== null && !Array.isArray(valor);
}

/** Igualdade de dado salvo em JSON: campo `undefined` é o mesmo que campo ausente. */
export function iguais(a: unknown, b: unknown): boolean {
  if (a === b) {
    return true;
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((item, indice) => iguais(item, b[indice]));
  }
  return ehObjeto(a) && ehObjeto(b) && [...new Set([...Object.keys(a), ...Object.keys(b)])].every((campo) => iguais(a[campo], b[campo]));
}
