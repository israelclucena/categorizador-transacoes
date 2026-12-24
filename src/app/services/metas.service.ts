import { Injectable, inject, signal } from '@angular/core';
import { Categoria } from '../models/transaction';
import { avisoValorInvalido, lerDecimal } from '../formato/formato';
import { t } from '../idioma/idioma';
import { emCentavos } from './centavos';
import { juntar } from './juntar';
import { trocarCategorias } from './nomes-categoria';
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

/** Ícone (caractere, não depende de fonte de ícones) de cada estado da meta. Sempre acompanha o texto de
 * `t().metas.estados` -- nunca só a cor, pra quem não distingue cor também entender o estado. */
export const ICONES_ESTADO_META: Record<EstadoMeta, string> = { 'sem-meta': '', dentro: '✓', perto: '⚠', acima: '✕' };

/** Calcula o progresso de uma categoria contra a meta definida pra ela. Pura (sem DI), pra ser
 * testada direto. Gasto negativo (despesa) e positivo (receita) usam o valor absoluto -- a meta é
 * "quanto posso gastar", e quem chama já deixou a receita de fora (ver `gastoPorCategoria`). Compara em
 * centavos: 0,1 + 0,2 não estoura uma meta de 0,30. Meta zero, negativa, ou ausente
 * (null) viram o estado "sem-meta": meta não configurada não é o mesmo que "gastou 0% dela". */
export function calcularProgressoMeta(gasto: number, meta: number | null): ProgressoMeta {
  const metaCentavos = meta === null || !Number.isFinite(meta) ? 0 : emCentavos(meta);
  if (metaCentavos <= 0) {
    return { estado: 'sem-meta', percentual: null, largura: 0 };
  }
  const percentual = (Math.abs(emCentavos(gasto)) / metaCentavos) * 100;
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

  constructor() {
    this.persistence.acompanhar('metas', (metas) => this._metas.set(metas));
  }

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

  /** Define a meta pelo que foi digitado no campo; vazio ou zero a remove. Texto que não é um valor não
   * muda nada: devolve o porquê, para a tela dizer com o nome que a categoria tem nela (`rotulo`). */
  definirPeloTexto(categoria: Categoria, texto: string, rotulo = (): string => categoria): (() => string) | null {
    const valor = lerDecimal(texto);
    if (valor === null && texto.trim() !== '') {
      const atual = this.obter(categoria);
      return () => avisoValorInvalido(texto, t().metas.noAviso(rotulo()), atual);
    }
    this.definir(categoria, valor ?? 0);
    return null;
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

  /** Mesmo papel de `RulesService.prepararReversao`: desfaz só o que a ação mudou desde `antes`. */
  prepararReversao(antes: MetasPorCategoria, nomeAtual: (nome: Categoria) => Categoria = (nome) => nome): () => void {
    const depois = this._metas();
    const hoje = (metas: MetasPorCategoria) => trocarCategorias('metas', metas, nomeAtual);
    return () => this.restaurar(juntar(hoje(depois), hoje(antes), this._metas()));
  }

  /** Substitui todas as metas (restaurar cópia, carregar de um arquivo de regras). */
  restaurar(metas: MetasPorCategoria): void {
    this._metas.set(metas);
    this.persistir();
  }

  private persistir(): void {
    this.persistence.salvarMetas(this._metas());
  }
}
