import { Component, ElementRef, input, output, viewChild } from '@angular/core';
import { t } from '../idioma/idioma';
import { ChipComponent } from 'ng-m3';

/**
 * Editor de etiquetas de uma transação, na própria linha da tabela: mostra as etiquetas já
 * aplicadas como chips removíveis e um campo para digitar uma nova (Enter confirma), com
 * sugestão nativa (`datalist`) das etiquetas já usadas em outras transações. Não guarda
 * estado -- recebe a lista atual por input e emite a intenção de adicionar/remover por output,
 * mesmo padrão de `app-filtro-transacoes` (quem decide e persiste é o `App`).
 */
@Component({
  selector: 'app-editor-etiquetas',
  imports: [ChipComponent],
  templateUrl: './editor-etiquetas.html',
  styleUrl: './editor-etiquetas.css',
})
export class EditorEtiquetasComponent {
  protected readonly t = t;
  readonly transacaoId = input.required<string>();
  readonly descricaoTransacao = input.required<string>();
  readonly etiquetas = input.required<string[]>();
  readonly sugestoes = input.required<string[]>();

  readonly adicionar = output<string>();
  readonly remover = output<string>();

  private readonly campoNovaEtiquetaEl = viewChild<ElementRef<HTMLInputElement>>('campoNovaEtiqueta');

  /** Sugestões sem as etiquetas que a transação já tem -- não faz sentido o navegador sugerir
   * de novo uma etiqueta que já está aplicada nesta linha. */
  sugestoesRestantes(): string[] {
    const atuais = new Set(this.etiquetas().map((etiqueta) => etiqueta.toLowerCase()));
    return this.sugestoes().filter((sugestao) => !atuais.has(sugestao.toLowerCase()));
  }

  aoConfirmarNovaEtiqueta(event: Event): void {
    event.preventDefault();
    const campo = this.campoNovaEtiquetaEl()?.nativeElement;
    if (!campo) return;
    const valor = campo.value;
    if (!valor.trim()) return;
    this.adicionar.emit(valor);
    campo.value = '';
  }
}
