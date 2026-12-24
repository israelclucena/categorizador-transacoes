import { Component, computed, inject, input } from '@angular/core';
import { mensagem, t } from '../idioma/idioma';
import { EstadoOrcamento, ICONES_ESTADO_ORCAMENTO, OrcamentoService, ProgressoOrcamento } from '../services/orcamento.service';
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
  protected readonly t = t;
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
    this.progresso().ehMesAtual ? t().orcamento.tituloMesAtual(this.nomeMes()) : t().orcamento.titulo(this.nomeMes()),
  );
  protected readonly rotuloRestante = computed(() => {
    const { restante, ehMesAtual } = this.progresso();
    if (restante !== null && restante < 0) {
      return t().orcamento.estourouEm;
    }
    return ehMesAtual ? t().orcamento.aindaDaPraGastar : t().orcamento.sobrou;
  });
  protected readonly explicacaoSemDados = computed(() => {
    const ultimo = this.ultimoMesComDados();
    const importados = ultimo ? ` ${t().orcamento.vaoAte(mesPorExtenso(ultimo))}` : '';
    return t().orcamento.semTransacoes(this.nomeMes()) + importados;
  });

  iconeEstado(estado: EstadoOrcamento): string {
    return ICONES_ESTADO_ORCAMENTO[estado];
  }

  /** Texto alternativo da barra de progresso, pra leitor de tela (role="img"). */
  descricaoBarra(): string {
    const p = this.progresso();
    if (p.orcamento === null || p.percentual === null) {
      return t().orcamento.semOrcamentoDefinido;
    }
    return t().orcamento.barra(
      formatarReais(p.gasto),
      formatarReais(p.orcamento),
      formatarPercentual(p.percentual),
      t().orcamento.estados[p.estado],
    );
  }

  /** Por que o último texto digitado não foi aceito. */
  protected readonly avisoCampo = mensagem(null);

  atualizarOrcamento(valorTexto: string): void {
    this.avisoCampo.set(this.orcamentoService.definirPeloTexto(valorTexto));
  }

  /** Reescreve o campo com o que ficou salvo, mesmo quando o valor não mudou ("1000" -> "1.000,00"). */
  protected aoMudarCampo(campo: HTMLInputElement): void {
    this.atualizarOrcamento(campo.value);
    campo.value = this.valorNoCampo();
  }
}
