import { Injectable, inject, signal } from '@angular/core';
import { Categoria } from '../models/transaction';
import { PersistenceService } from './persistence.service';

export type MetasPorCategoria = Record<string, number>;

export type EstadoMeta = 'sem-meta' | 'dentro' | 'perto' | 'acima';

export interface ProgressoMeta {
  estado: EstadoMeta;
  /** Quanto do gasto (valor absoluto) a meta já cobriu, em percentual. Null quando não há meta. */
  percentual: number | null;
  /** Largura (0-100) pra barra de progresso -- igual ao percentual, mas nunca passa de 100 (acima da meta enche a barra toda). */
  largura: number;
}

/** A partir de quantos % da meta o estado vira "perto" (dentro de 80%..100% inclusive). Acima de 100% vira "acima". */
const LIMIAR_PERTO = 80;

/** Texto e ícone (caractere, não depende de fonte de ícones) de cada estado da meta --
 * nunca só a cor, pra quem não distingue cor também entender o estado. */
export const ROTULOS_ESTADO_META: Record<EstadoMeta, { texto: string; icone: string }> = {
  'sem-meta': { texto: 'Sem meta definida', icone: '' },
  dentro: { texto: 'Dentro da meta', icone: '✓' },
  perto: { texto: 'Perto da meta', icone: '⚠' },
  acima: { texto: 'Acima da meta', icone: '✕' },
};

/** Calcula o progresso de uma categoria contra a meta definida pra ela. Pura (sem DI), pra ser
 * testada direto. Gasto negativo (despesa) e positivo (receita) usam o valor absoluto -- a meta é
 * "quanto posso gastar", não importa o sinal guardado na transação. Meta zero, negativa, ou ausente
 * (null) viram o estado "sem-meta": meta não configurada não é o mesmo que "gastou 0% dela". */
export function calcularProgressoMeta(gasto: number, meta: number | null): ProgressoMeta {
  if (meta === null || !Number.isFinite(meta) || meta <= 0) {
    return { estado: 'sem-meta', percentual: null, largura: 0 };
  }
  const gastoAbsoluto = Math.abs(gasto);
  const percentual = (gastoAbsoluto / meta) * 100;
  const largura = Math.min(percentual, 100);
  const estado: EstadoMeta = percentual > 100 ? 'acima' : percentual >= LIMIAR_PERTO ? 'perto' : 'dentro';
  return { estado, percentual, largura };
}

/**
 * Metas mensais opcionais por categoria, definidas pelo usuário pra acompanhar quanto já gastou
 * contra o planejado. Uma categoria sem meta definida não aparece aqui (ver `obter`). Persistidas
 * localmente (localStorage) a cada mutação -- igual ao padrão do RulesService/CategoriesService.
 */
@Injectable({ providedIn: 'root' })
export class MetasService {
  private readonly persistence = inject(PersistenceService);
  private readonly _metas = signal<MetasPorCategoria>(this.persistence.carregarMetas());
  readonly metas = this._metas.asReadonly();

  /** Meta da categoria, ou null se não houver uma definida (ou o valor salvo não for válido). */
  obter(categoria: Categoria): number | null {
    const valor = this._metas()[categoria];
    return typeof valor === 'number' && Number.isFinite(valor) && valor > 0 ? valor : null;
  }

  /** Define a meta da categoria. Um valor inválido (<=0, NaN, infinito) remove a meta em vez de salvar
   * um valor sem sentido -- meta é opcional, "apagar o campo" é a forma natural de voltar a "sem meta". */
  definir(categoria: Categoria, valor: number): void {
    if (!Number.isFinite(valor) || valor <= 0) {
      this.remover(categoria);
      return;
    }
    this._metas.update((atual) => ({ ...atual, [categoria]: valor }));
    this.persistir();
  }

  remover(categoria: Categoria): void {
    this._metas.update((atual) => {
      if (!(categoria in atual)) {
        return atual;
      }
      const copia = { ...atual };
      delete copia[categoria];
      return copia;
    });
    this.persistir();
  }

  /** Move a meta da categoria renomeada pro nome novo (usado pelo CategoriesService.renomear). */
  renomearCategoria(nomeAnterior: Categoria, nomeNovo: Categoria): void {
    this._metas.update((atual) => {
      if (!(nomeAnterior in atual)) {
        return atual;
      }
      const copia = { ...atual };
      copia[nomeNovo] = copia[nomeAnterior];
      delete copia[nomeAnterior];
      return copia;
    });
    this.persistir();
  }

  /** Substitui todas as metas por um snapshot anterior (usado para desfazer e para carregar de um arquivo de regras). */
  restaurar(metas: MetasPorCategoria): void {
    this._metas.set(metas);
    this.persistir();
  }

  private persistir(): void {
    this.persistence.salvarMetas(this._metas());
  }
}
