import { Component, computed, inject, input, signal } from '@angular/core';
import { EstadoOrcamento, OrcamentoService, ProgressoOrcamento, ROTULOS_ESTADO_ORCAMENTO } from '../services/orcamento.service';
import { PercentualPipe, ReaisPipe, formatarParaCampo, formatarPercentual, formatarReais, mesPorExtenso } from '../formato/formato';

/**
 * Bloco "quanto ainda posso gastar no mês": orçamento mensal total (opcional, definido pelo
 * usuário), gasto até agora, quanto falta e quanto dá por dia até o fim do mês, com uma barra de
 * progresso cujo estado é sempre texto + ícone, nunca só a cor. Usado em dois lugares com o mesmo
 * cálculo (`ProgressoOrcamento` já vem pronto de `calcularProgressoOrcamento`, em `app.ts`): na
 * tela principal (`editavel=true`, pode definir/mudar o orçamento) e no resumo de impressão
 * (`editavel=false`, só leitura -- a edição não faz sentido numa folha pra imprimir).
 */
@Component({
  selector: 'app-orcamento-mes',
  imports: [PercentualPipe, ReaisPipe],
  templateUrl: './orcamento-mes.html',
  styleUrl: './orcamento-mes.css',
})
export class OrcamentoMesComponent {
  private readonly orcamentoService = inject(OrcamentoService);

  readonly progresso = input.required<ProgressoOrcamento>();
  readonly editavel = input<boolean>(false);
  /** Mês ("aaaa-mm") a que `progresso` se refere, sempre dito no título. */
  readonly mes = input.required<string>();
  /** Mês mais recente com transação importada; null sem nenhuma. */
  readonly ultimoMesComDados = input<string | null>(null);
  /** Há transação importada em `mes`: sem nenhuma, "gastou R$ 0,00" seria um número inventado. */
  readonly temDadosNoMes = input<boolean>(true);

  protected readonly valorNoCampo = computed(() => formatarParaCampo(this.progresso().orcamento));
  protected readonly nomeMes = computed(() => mesPorExtenso(this.mes()));
  protected readonly titulo = computed(() =>
    this.progresso().ehMesAtual ? `Quanto ainda posso gastar em ${this.nomeMes()}` : `Orçamento de ${this.nomeMes()}`,
  );
  protected readonly rotuloRestante = computed(() => {
    const { restante, ehMesAtual } = this.progresso();
    if (restante !== null && restante < 0) {
      return 'Estourou em';
    }
    return ehMesAtual ? 'Ainda dá pra gastar' : 'Sobrou';
  });
  protected readonly explicacaoSemDados = computed(() => {
    const ultimo = this.ultimoMesComDados();
    const importados = ultimo ? ` As que você importou vão até ${mesPorExtenso(ultimo)}.` : '';
    return `Ainda não há transações de ${this.nomeMes()}.${importados}`;
  });

  rotuloEstado(estado: EstadoOrcamento): string {
    return ROTULOS_ESTADO_ORCAMENTO[estado].texto;
  }

  iconeEstado(estado: EstadoOrcamento): string {
    return ROTULOS_ESTADO_ORCAMENTO[estado].icone;
  }

  /** Texto alternativo da barra de progresso, pra leitor de tela (role="img"). */
  descricaoBarra(): string {
    const p = this.progresso();
    if (p.orcamento === null || p.percentual === null) {
      return 'Sem orçamento definido.';
    }
    return (
      `Gastou ${formatarReais(p.gasto)} de um orçamento de ${formatarReais(p.orcamento)}` +
      ` (${formatarPercentual(p.percentual)} por cento). ${this.rotuloEstado(p.estado)}.`
    );
  }

  /** Por que o último texto digitado não foi aceito. */
  protected readonly avisoCampo = signal<string | null>(null);

  atualizarOrcamento(valorTexto: string): void {
    this.avisoCampo.set(this.orcamentoService.definirPeloTexto(valorTexto));
  }

  /** Reescreve o campo com o que ficou salvo, mesmo quando o valor não mudou ("1000" -> "1.000,00"). */
  protected aoMudarCampo(campo: HTMLInputElement): void {
    this.atualizarOrcamento(campo.value);
    campo.value = this.valorNoCampo();
  }
}
