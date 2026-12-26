import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { App } from './app/app';
import { iniciarIdioma } from './app/idioma/idioma';
import { corrigirOpcoesDoSeletor } from './app/opcoes-do-seletor';

void corrigirOpcoesDoSeletor();

iniciarIdioma()
  .then(() => bootstrapApplication(App, appConfig))
  .catch((err) => console.error(err));
