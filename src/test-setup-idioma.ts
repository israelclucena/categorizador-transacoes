import { usarTextos } from './app/idioma/idioma';
import { PT } from './app/idioma/textos.pt';

// Os testes montam as telas direto, sem passar pelo carregamento do idioma. Sem escolha, é português.
usarTextos('pt', PT);
