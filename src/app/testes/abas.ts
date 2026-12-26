import { ComponentRef, EnvironmentInjector, createComponent, createEnvironmentInjector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { App } from '../app';
import { CategoriesService } from '../services/categories.service';
import { CategorizerService } from '../services/categorizer.service';
import { ImportacoesService } from '../services/importacoes.service';
import { MetasService } from '../services/metas.service';
import { PersistenceService } from '../services/persistence.service';
import { RulesService } from '../services/rules.service';
import { UndoService } from '../services/undo.service';

export const PREFIXO = 'categorizador-transacoes:';
const SERVICOS = [PersistenceService, RulesService, CategoriesService, CategorizerService, MetasService, ImportacoesService, UndoService];
let injetores: EnvironmentInjector[] = [];
let telas: ComponentRef<App>[] = [];

/** Uma aba: o app com serviços próprios sobre o mesmo localStorage. */
export function abrirAba(): App {
  const injetor = createEnvironmentInjector(
    SERVICOS.map((servico) => ({ provide: servico as never, useClass: servico as never })),
    TestBed.inject(EnvironmentInjector),
  );
  injetores.push(injetor);
  const tela = createComponent(App, { environmentInjector: injetor });
  telas.push(tela);
  return tela.instance;
}

/** Destrói também as telas: uma esquecida continuaria ouvindo o teclado do documento nos testes seguintes. */
export function fecharAbas(): void {
  telas.forEach((tela) => tela.destroy());
  telas = [];
  injetores.forEach((injetor) => injetor.destroy());
  injetores = [];
}

/** O aviso que o navegador dá a uma aba quando outra grava. */
export function avisarAbas(): void {
  for (const dominio of ['transacoes', 'regras', 'nomes-antigos', 'categorias', 'metas', 'importacoes', 'filtro-mes']) {
    window.dispatchEvent(new StorageEvent('storage', { key: PREFIXO + dominio, storageArea: localStorage }));
  }
}
