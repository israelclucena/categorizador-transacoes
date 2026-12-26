import { Injectable, inject } from '@angular/core';
import { t } from '../idioma/idioma';
import { RegraCategorizacao } from '../models/rule';
import { Transacao } from '../models/transaction';
import { CategoriesService } from './categories.service';
import { iguais } from './juntar';
import { MensagensService } from './mensagens.service';
import { MetasService } from './metas.service';
import { PersistenceService } from './persistence.service';
import { RulesService } from './rules.service';
import { TransacoesService } from './transacoes.service';
import { TipoAcaoDesfazer, UndoService, prepararReversao } from './undo.service';

/** Liga a pilha de desfazer à lista de transações e às regras. Nenhuma reversão devolve a lista antiga
 * inteira: cada uma mexe só no que a sua ação mudou (ver `prepararReversao`). */
@Injectable()
export class DesfazerService {
  private readonly categoriesService = inject(CategoriesService);
  private readonly mensagens = inject(MensagensService);
  private readonly metasService = inject(MetasService);
  private readonly persistence = inject(PersistenceService);
  private readonly rulesService = inject(RulesService);
  private readonly transacoes = inject(TransacoesService);
  private readonly undoService = inject(UndoService);

  /** `descricao` é função para acompanhar a troca de idioma. */
  empilhar(tipo: TipoAcaoDesfazer, descricao: () => string, restaurar: () => void): void {
    this.undoService.empilhar({
      tipo,
      get descricao() {
        return descricao();
      },
      restaurar,
    });
  }

  /** Empilha o desfazer de uma ação que acabou de mudar as transações (e, com `regrasAntes`, as regras). */
  empilharMudanca(tipo: TipoAcaoDesfazer, descricao: () => string, antes: Transacao[], regrasAntes?: RegraCategorizacao[]): void {
    const nomeAtual = this.categoriesService.prepararTradutor();
    const reverter = prepararReversao(antes, this.transacoes.lista(), nomeAtual);
    const reverterRegras = regrasAntes && this.rulesService.prepararReversao(regrasAntes, this.categoriesService.prepararTradutor());
    this.empilhar(tipo, descricao, () => {
      reverterRegras?.();
      this.transacoes.alterar(reverter);
    });
  }

  /** Desfaz a última ação da pilha (botão e Ctrl/Cmd+Z). */
  desfazerUltima(): void {
    this.persistence.sincronizarTudo();
    const dados = () => [this.transacoes.lista(), this.rulesService.regras(), this.categoriesService.categorias(), this.metasService.metas()];
    const antes = dados();
    const acao = this.undoService.desfazer();
    if (!acao) {
      return;
    }
    const nadaMudou = iguais(antes, dados());
    this.mensagens.anuncio.set(() => (nadaMudou ? t().desfazer.nadaMudou(acao.descricao) : t().desfazer.feito(acao.descricao)));
  }
}
