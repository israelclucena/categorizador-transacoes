import { CUSTOM_ELEMENTS_SCHEMA, Component, ElementRef, afterNextRender, computed, inject, input, output, signal, viewChild } from '@angular/core';
import { ButtonComponent, SelectComponent } from 'ng-m3';
import { ReaisPipe, formatarParaCampo, formatarReais, mesPorExtenso } from '../formato/formato';
import { LOCALES, idioma, t } from '../idioma/idioma';
import { TEXTOS_ANO } from '../idioma/textos-ano';
import { Transacao } from '../models/transaction';
import { CategoriesService } from '../services/categories.service';
import { LinhaDoAno, anosComTransacoes, resumirAno } from './calculo-ano';

interface LinhaNaTela extends LinhaDoAno {
  chave: string;
  nome: string;
  /** Valor positivo é dinheiro que entrou, e ganha a cor de entrada. No gasto, positivo é o normal. */
  comEntrada: boolean;
}

/** O ano inteiro, categoria por mês. Tabela quando há espaço e no papel; no celular, uma lista em que cada
 * categoria abre os seus meses. */
@Component({
  selector: 'app-resumo-ano',
  imports: [ButtonComponent,  ReaisPipe, SelectComponent],
  templateUrl: './resumo-ano.html',
  styleUrl: './resumo-ano.css',
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
})
export class ResumoAnoComponent {
  private readonly categoriesService = inject(CategoriesService);

  /** Todas as transações, com as divididas já abertas em partes. */
  readonly transacoes = input.required<Transacao[]>();
  readonly fechar = output<void>();

  protected readonly t = computed(() => TEXTOS_ANO[idioma()]);
  protected readonly comum = computed(() => t().comum);
  protected readonly mesPorExtenso = mesPorExtenso;

  protected readonly anos = computed(() => anosComTransacoes(this.transacoes()));
  protected readonly anoEscolhido = signal<string | null>(null);
  protected readonly ano = computed(() => this.anos().find((ano) => ano === this.anoEscolhido()) ?? this.anos().at(0) ?? null);
  protected readonly resumo = computed(() => resumirAno(this.transacoes(), this.ano() ?? ''));
  protected readonly umMesSo = computed(() => this.resumo().mesesComDado.length === 1);

  private readonly categorias = computed((): LinhaNaTela[] =>
    this.resumo().categorias.map((linha) => ({
      ...linha,
      chave: `categoria-${linha.categoria}`,
      nome: this.categoriesService.rotulo(linha.categoria),
      comEntrada: true,
    })),
  );
  private readonly gasto = computed((): LinhaNaTela => ({ ...this.resumo().gasto, chave: 'gasto', nome: this.t().gasto, comEntrada: false }));
  private readonly saldo = computed((): LinhaNaTela => ({ ...this.resumo().saldo, chave: 'saldo', nome: this.t().saldo, comEntrada: true }));
  /** Na tabela, os totais fecham embaixo; na lista do celular, o gasto vem primeiro. */
  protected readonly grupos = computed(() => [this.categorias(), [this.gasto(), this.saldo()]]);
  protected readonly lista = computed(() => [this.gasto(), ...this.categorias(), this.saldo()]);

  protected readonly frase = computed(() => {
    const { gasto, maisCaro, mesesComDado } = this.resumo();
    if (this.umMesSo()) {
      return this.t().umMes(mesPorExtenso(mesesComDado[0]));
    }
    const media = this.t().media(formatarReais(gasto.media), mesesComDado.length);
    return maisCaro ? `${media} ${this.t().maisCaro(this.nomeDoMes(maisCaro.mes), formatarReais(maisCaro.valor))}` : media;
  });

  private readonly titulo = viewChild<ElementRef<HTMLElement>>('titulo');

  constructor() {
    // A tela inteira mudou: quem usa teclado ou leitor de tela continua do título dela.
    afterNextRender(() => this.titulo()?.nativeElement.focus());
  }

  /** "2026-03" -> "março" ou, abreviado, "mar". */
  protected nomeDoMes(mes: string, tamanho: 'long' | 'short' = 'long'): string {
    const nome = new Date(`${mes}-01T00:00:00Z`).toLocaleDateString(LOCALES[idioma()], { month: tamanho, timeZone: 'UTC' });
    return nome.replace('.', '');
  }

  /** Sem o "R$", para os 12 meses caberem lado a lado. */
  protected numero(valor: number): string {
    return formatarParaCampo(Math.abs(valor) < 0.005 ? 0 : valor);
  }

  protected imprimir(): void {
    window.print();
  }
}
