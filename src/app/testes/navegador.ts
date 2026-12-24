import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { App } from '../app';
import { BackupDadosComponent } from '../backup-dados/backup-dados';
import { Transacao } from '../models/transaction';
import { BackupService, ModoRestauracao, PlanoRestauracao } from '../services/backup.service';

/** Abre o app com o que houver no armazenamento, como ao recarregar a página. */
export function abrir(): App {
  TestBed.resetTestingModule();
  return TestBed.createComponent(App).componentInstance;
}

/** Abre o app sem nada salvo, como em outro aparelho. */
export function outroNavegador(): App {
  localStorage.clear();
  return abrir();
}

export const lista = (app: App): Transacao[] => app['transacoes']();
export const saldo = (app: App): number => Math.round(app['totalGeral']() * 100) / 100;
export const achar = (app: App, descricao: string): Transacao => lista(app).find((t) => t.descricao === descricao)!;

export function ofx(...itens: [data: string, valor: string, id: string, nome: string][]): string {
  const lancamentos = itens.map(
    ([data, valor, id, nome]) => `<STMTTRN>\n<DTPOSTED>${data}\n<TRNAMT>${valor}\n<FITID>${id}\n<NAME>${nome}\n</STMTTRN>`,
  );
  return `<OFX>${lancamentos.join('\n')}</OFX>`;
}

export function abrirPrevia(app: App, conteudo: string): void {
  if (conteudo.includes('<OFX')) {
    app.prepararImportacaoOfx(conteudo);
  } else {
    app.prepararImportacao(conteudo);
  }
}

/** Importa pela prévia, sem mudar nenhuma opção dela, e devolve o que ela avisou. */
export function importar(app: App, conteudo: string) {
  abrirPrevia(app, conteudo);
  const previa = app['previaImportacao']();
  app.confirmarImportacao();
  return previa && { repetidas: previa.totalRepetidas, parecidas: previa.totalParecidas, ignoradas: previa.ignoradas };
}

export function exportarCsv(app: App): string {
  const baixar = vi.spyOn(app['exportService'], 'baixarCsv').mockImplementation(() => undefined);
  app.exportarCsv();
  return baixar.mock.lastCall![0];
}

/** Painel "Seus dados" ligado ao mesmo estado que a tela principal lhe passa. */
export function painelDeCopia(app: App) {
  const fixture = TestBed.createComponent(BackupDadosComponent);
  const entradas = {
    transacoes: lista(app),
    regras: app['regras'](),
    categorias: app['categorias'](),
    metas: app['metas'](),
    filtroMes: app['filtroMes'](),
    tema: app['tema'](),
    orcamentoMensal: app['orcamentoMensal'](),
    recorrentesDispensadas: app['recorrentesDispensadas'](),
    importacoes: app['importacoes'](),
  };
  Object.entries(entradas).forEach(([nome, valor]) => fixture.componentRef.setInput(nome, valor));
  return fixture;
}

export function baixarCopia(app: App): string {
  const baixar = vi.spyOn(TestBed.inject(BackupService), 'baixarJson').mockImplementation(() => undefined);
  painelDeCopia(app).componentInstance.baixarCopia();
  return baixar.mock.lastCall![0];
}

/** Restaura pelo painel e devolve o texto que a prévia mostrou. */
export async function restaurarCopia(app: App, json: string, modo: ModoRestauracao): Promise<string> {
  const fixture = painelDeCopia(app);
  const painel = fixture.componentInstance;
  painel.restaurar.subscribe((plano: PlanoRestauracao) => app.restaurarBackup(plano));
  const arquivo = { text: () => Promise.resolve(json) } as File;
  await painel.onArquivoSelecionado({ target: { files: [arquivo], value: '' } } as unknown as Event);
  painel.escolherModo(modo);
  fixture.detectChanges();
  const previa = (fixture.nativeElement as HTMLElement).textContent!.replace(/\s+/g, ' ');
  painel.confirmarRestauracao();
  return previa;
}
