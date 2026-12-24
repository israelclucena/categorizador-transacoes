import { Component, ElementRef, Injector, afterNextRender, inject, input, linkedSignal, output } from '@angular/core';
import { ButtonComponent } from 'ng-m3';
import { MomentoPipe } from '../formato/formato';
import { t } from '../idioma/idioma';
import { Historico, ItemHistorico } from '../services/importacoes.service';

/** Arquivos já importados, cada um com o seu "Desfazer". Não mexe na lista: emite qual importação sai, e
 * quem tira as transações é o `App`. */
@Component({
  selector: 'app-historico-importacoes',
  imports: [ButtonComponent, MomentoPipe],
  templateUrl: './historico-importacoes.html',
  styleUrl: './historico-importacoes.css',
})
export class HistoricoImportacoesComponent {
  protected readonly t = t;
  private readonly elemento = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  readonly historico = input.required<Historico>();
  /** Há uma importação esperando confirmação: ela já foi comparada com a lista de agora. */
  readonly bloqueado = input(false);

  readonly desfazer = output<ItemHistorico>();

  /** Importação com a pergunta de confirmação aberta. Se ela sai da lista, a pergunta sai junto. */
  protected readonly confirmando = linkedSignal<Historico, string | null>({
    source: () => this.historico(),
    computation: ({ itens }, anterior) => itens.find(({ id }) => id === anterior?.value)?.id ?? null,
  });

  protected nome(item: ItemHistorico): string {
    return item.arquivo || t().historico.semNome;
  }

  protected pedir(item: ItemHistorico): void {
    // Fica aberta mesmo quando não precisa perguntar: se outra aba acabou de alterar alguma transação, o
    // `App` não desfaz, e a contagem nova aparece aqui.
    this.confirmando.set(item.id);
    this.focarDepois('.historico-confirmacao');
    if (item.alteradas === 0 && !item.puladasDepois) {
      this.desfazer.emit(item);
    }
  }

  protected cancelar(item: ItemHistorico): void {
    this.confirmando.set(null);
    this.focarDepois(`[data-testid="desfazer-importacao-${item.id}"] .iu-btn`);
  }

  /** O botão do Material recém-criado só aceita foco depois de desenhar o conteúdo dele. */
  private focarDepois(seletor: string): void {
    const focar = async () => {
      const alvo = this.elemento.nativeElement.querySelector<HTMLElement & { updateComplete?: Promise<unknown> }>(seletor);
      await alvo?.updateComplete;
      alvo?.focus();
    };
    afterNextRender({ read: () => void focar() }, { injector: this.injector });
  }
}
