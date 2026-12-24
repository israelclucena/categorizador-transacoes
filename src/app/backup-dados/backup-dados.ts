import { Component, computed, inject, input, linkedSignal, output, signal } from '@angular/core';
import { mensagem, t } from '../idioma/idioma';
import { ButtonComponent } from 'ng-m3';
import { AvisoParecidasComponent } from '../aviso-parecidas/aviso-parecidas';
import { NomeCategoriaPipe } from '../nome-categoria/nome-categoria';
import { Transacao } from '../models/transaction';
import { Importacao } from '../models/importacao';
import { RegraCategorizacao } from '../models/rule';
import { CategoriaItem } from '../models/category';
import { Tema } from '../services/tema.service';
import { CategoriesService } from '../services/categories.service';
import { BackupCompleto, BackupService, ModoRestauracao, PlanoRestauracao } from '../services/backup.service';

/**
 * Backup completo dos dados do navegador (transações, regras, metas, categorias e preferências)
 * num único arquivo `.json`, pra levar tudo pra outro aparelho. Dumb component -- não guarda os
 * dados nem decide o que persistir: recebe o estado atual por input, calcula a prévia da
 * restauração (via `BackupService`, que também conhece `DuplicatasService` pra "juntar" sem
 * duplicar transação igual) e emite o plano pronto em `restaurar` -- quem aplica e persiste é o
 * `App`, mesmo padrão de `app-filtro-transacoes`.
 */
@Component({
  selector: 'app-backup-dados',
  imports: [AvisoParecidasComponent, ButtonComponent, NomeCategoriaPipe],
  templateUrl: './backup-dados.html',
  styleUrl: './backup-dados.css',
})
export class BackupDadosComponent {
  protected readonly t = t;
  private readonly backupService = inject(BackupService);
  private readonly categoriesService = inject(CategoriesService);

  readonly transacoes = input.required<Transacao[]>();
  readonly regras = input.required<RegraCategorizacao[]>();
  readonly categorias = input.required<CategoriaItem[]>();
  readonly metas = input.required<Record<string, number>>();
  readonly filtroMes = input.required<string>();
  readonly tema = input.required<Tema>();
  readonly orcamentoMensal = input.required<number | null>();
  readonly recorrentesDispensadas = input.required<ReadonlySet<string>>();
  readonly importacoes = input.required<Importacao[]>();

  readonly restaurar = output<PlanoRestauracao>();

  protected readonly erro = mensagem(null);
  private readonly backupValidado = signal<BackupCompleto | null>(null);
  protected readonly modoEscolhido = signal<ModoRestauracao>('juntar');
  /** O que a pessoa escolheu fazer com as parecidas; null enquanto ela não mexe na opção. */
  protected readonly pularParecidas = signal<boolean | null>(null);

  /** Plano calculado a partir do arquivo validado + modo escolhido; null enquanto não há arquivo
   * válido carregado (nenhuma prévia pra mostrar). */
  protected readonly plano = computed<PlanoRestauracao | null>(() => {
    const backup = this.backupValidado();
    if (!backup) {
      return null;
    }
    return this.backupService.planejarRestauracao(
      {
        transacoes: this.transacoes(),
        regras: this.regras(),
        categorias: this.categorias(),
        metas: this.metas(),
        orcamentoMensal: this.orcamentoMensal(),
        recorrentesDispensadas: [...this.recorrentesDispensadas()],
        importacoes: this.importacoes(),
      },
      backup,
      this.modoEscolhido(),
      this.pularParecidas(),
    );
  });

  /** Aberto enquanto a pessoa ainda não importou nada; depois dá lugar ao resumo e à tabela, e só
   * quem precisa abre. Nunca se fecha com algo pendente dentro. */
  protected readonly aberto = linkedSignal<boolean, boolean>({
    source: () => this.transacoes().length === 0 || this.plano() !== null || this.erro() !== null,
    computation: (precisaAbrir) => precisaAbrir,
  });

  /** Baixa todos os dados atuais (transações, regras, categorias, metas e preferências) como um
   * único arquivo `.json`, com a versão do formato. */
  baixarCopia(): void {
    const conteudo = this.backupService.gerarJson({
      transacoes: this.transacoes(),
      regras: this.regras(),
      categorias: this.categorias(),
      metas: this.metas(),
      preferencias: { filtroMes: this.filtroMes(), tema: this.tema(), orcamentoMensal: this.orcamentoMensal() },
      recorrentesDispensadas: [...this.recorrentesDispensadas()],
      importacoes: this.importacoes(),
    });
    this.backupService.baixarJson(conteudo, this.backupService.nomeArquivo());
  }

  /** Lê e valida o arquivo de backup escolhido. Se válido, só monta a prévia -- a restauração de
   * verdade espera a confirmação em `confirmarRestauracao`. Arquivo inválido mostra uma mensagem
   * clara e não muda nada. */
  async onArquivoSelecionado(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const arquivo = input.files?.[0];
    if (!arquivo) {
      return;
    }
    this.erro.set(null);
    this.backupValidado.set(null);
    this.modoEscolhido.set('juntar');
    this.pularParecidas.set(null);
    try {
      const conteudo = await arquivo.text();
      const resultado = this.backupService.validar(conteudo);
      if (!resultado.ok) {
        this.erro.set(() => resultado.erro ?? t().copia.erroFormato);
        return;
      }
      this.backupValidado.set(resultado.dados);
    } catch {
      this.erro.set(() => t().comum.naoFoiPossivelLer);
    } finally {
      input.value = '';
    }
  }

  /** Categoria do arquivo como aparece na tela: a de fábrica sai no idioma escolhido, mesmo que aqui ela já
   * tenha sido renomeada. */
  protected nomeNaCopia(nome: string): string {
    const item = this.backupValidado()?.categorias.find((categoria) => categoria.nome === nome);
    return item ? this.categoriesService.rotuloDe(item) : nome;
  }

  escolherModo(modo: ModoRestauracao): void {
    this.modoEscolhido.set(modo);
  }

  confirmarRestauracao(): void {
    const plano = this.plano();
    if (!plano) {
      return;
    }
    this.restaurar.emit(plano);
    this.backupValidado.set(null);
  }

  cancelarRestauracao(): void {
    this.backupValidado.set(null);
    this.erro.set(null);
  }
}
