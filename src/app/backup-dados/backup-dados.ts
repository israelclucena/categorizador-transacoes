import { Component, computed, inject, input, output, signal } from '@angular/core';
import { ButtonComponent } from 'ng-m3';
import { Transacao } from '../models/transaction';
import { RegraCategorizacao } from '../models/rule';
import { CategoriaItem } from '../models/category';
import { Tema } from '../services/tema.service';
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
  imports: [ButtonComponent],
  templateUrl: './backup-dados.html',
  styleUrl: './backup-dados.css',
})
export class BackupDadosComponent {
  private readonly backupService = inject(BackupService);

  readonly transacoes = input.required<Transacao[]>();
  readonly regras = input.required<RegraCategorizacao[]>();
  readonly categorias = input.required<CategoriaItem[]>();
  readonly metas = input.required<Record<string, number>>();
  readonly filtroMes = input.required<string>();
  readonly tema = input.required<Tema>();

  readonly restaurar = output<PlanoRestauracao>();

  protected readonly erro = signal<string | null>(null);
  private readonly backupValidado = signal<BackupCompleto | null>(null);
  protected readonly modoEscolhido = signal<ModoRestauracao>('juntar');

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
      },
      backup,
      this.modoEscolhido(),
    );
  });

  /** Baixa todos os dados atuais (transações, regras, categorias, metas e preferências) como um
   * único arquivo `.json`, com a versão do formato. */
  baixarCopia(): void {
    const conteudo = this.backupService.gerarJson({
      transacoes: this.transacoes(),
      regras: this.regras(),
      categorias: this.categorias(),
      metas: this.metas(),
      preferencias: { filtroMes: this.filtroMes(), tema: this.tema() },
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
    try {
      const conteudo = await arquivo.text();
      const resultado = this.backupService.validar(conteudo);
      if (!resultado.ok) {
        this.erro.set(resultado.erro ?? 'Arquivo de backup inválido.');
        return;
      }
      this.backupValidado.set(resultado.dados);
    } catch {
      this.erro.set('Não foi possível ler o arquivo selecionado.');
    } finally {
      input.value = '';
    }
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
