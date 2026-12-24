import { Injectable, OnDestroy, computed, signal } from '@angular/core';
import { t } from '../idioma/idioma';
import type { Textos } from '../idioma/textos.pt';
import { Categoria, Transacao } from '../models/transaction';
import { Importacao } from '../models/importacao';
import { RegraCategorizacao } from '../models/rule';
import { chaveRecorrenteSemAspas, regraSemAspas, transacaoSemAspas } from './aspas';
import { CategoriaItem, categoriasPadrao } from '../models/category';
import { iguais, juntar, reaproveitar } from './juntar';
import { DadosComCategoria, encontrarCategoria, NomesAntigos, trocarCategorias } from './nomes-categoria';

const PREFIXO = 'categorizador-transacoes:';
/** Marca das chaves que guardam o conteúdo original de um dado que esta versão não soube ler. */
const MARCA_COPIA = ':copia-';

/** Versão do formato do envelope salvo. Dados gravados antes desta versão (array "cru",
 * sem envelope) continuam lidos normalmente — ver `interpretar()`. Só sobe quando o formato
 * do envelope muda de um jeito que exige migração. */
const VERSAO_ATUAL = 1;

/** Tudo que o app guarda, pelo nome da chave (sem o prefixo). */
interface DadosSalvos extends DadosComCategoria {
  categorias: CategoriaItem[];
  'nomes-antigos': NomesAntigos;
  'filtro-mes': string;
  'recorrentes-dispensadas': string[];
  'orcamento-mensal': number | null;
  importacoes: Importacao[];
}
type Dominio = keyof DadosSalvos;

interface Leitura<T> {
  valor: T;
  /** false quando nada pôde ser aproveitado (corrompido, versão futura, outra forma). */
  legivel: boolean;
  /** false quando algo do conteúdo gravado ficou de fora de `valor`: regravar perderia esse resto. */
  completa: boolean;
}

/** O que esta aba sabe de um dado. */
interface Estado<T> {
  /** Texto do disco que esta aba já levou em conta. */
  bruto: string | null;
  /** O mesmo conteúdo, interpretado: ponto de partida para saber o que cada aba mudou. */
  base: T;
  /** O que está na tela; só difere de `base` quando a gravação falhou. */
  atual: T;
  completa: boolean;
}

const VAZIOS: DadosSalvos = {
  transacoes: [],
  regras: [],
  categorias: [],
  'nomes-antigos': {},
  'filtro-mes': 'todos',
  metas: {},
  'recorrentes-dispensadas': [],
  'orcamento-mensal': null,
  importacoes: [],
};
const DOMINIOS = Object.keys(VAZIOS) as Dominio[];
const COM_CATEGORIA: readonly (keyof DadosComCategoria)[] = ['transacoes', 'regras', 'metas'];

/** Sem categoria salva, o app usa a lista de fábrica: é contra ela que se mede o que cada aba mudou. */
function pontoDePartida<D extends Dominio>(dominio: D, valor: DadosSalvos[D]): DadosSalvos[D] {
  return dominio === 'categorias' && (valor as CategoriaItem[]).length === 0 ? (categoriasPadrao() as DadosSalvos[D]) : valor;
}

function temCategoria(dominio: Dominio): dominio is keyof DadosComCategoria {
  return (COM_CATEGORIA as readonly Dominio[]).includes(dominio);
}

/** Qual aviso mostrar; o texto sai no idioma da tela. */
type Aviso = keyof Textos['armazenamento'];

/**
 * Persistência local via localStorage — nenhum dado sai do navegador.
 * Qualquer falha de armazenamento (indisponível, cota excedida, JSON
 * corrompido, item com formato inesperado) é absorvida: o app segue
 * funcionando em memória, apenas sem persistir. Cada falha absorvida fica
 * disponível em `aviso()` para a UI avisar discretamente o usuário.
 *
 * Com o app aberto em mais de uma aba, cada gravação junta o que esta aba mudou
 * com o que está no disco naquele momento, e o evento `storage` traz para a tela
 * o que as outras gravaram. Receber uma mudança nunca grava, então uma aba não
 * fica respondendo à outra.
 *
 * Transações, regras e metas guardam a categoria pelo nome. Todo nome passa por aqui antes de ir
 * para o disco: o que mudou de nome é atualizado e o que não existe na lista de categorias entra
 * nela, então nada fica apontando para uma categoria inexistente.
 */
@Injectable({ providedIn: 'root' })
export class PersistenceService implements OnDestroy {
  private readonly _aviso = signal<Aviso | null>(null);
  private readonly _naoSalvos = signal<ReadonlySet<Dominio>>(new Set());
  private readonly disponivel = this.verificarDisponibilidade();
  private readonly estados = new Map<Dominio, Estado<unknown>>();
  private readonly ouvintes = new Map<Dominio, (valor: unknown) => void>();
  private aoApagarEmOutraAba: () => void = () => undefined;

  /** Último aviso de armazenamento (dado ignorado, cota cheia etc.); null = nada a avisar agora. */
  readonly aviso = computed(() => {
    const aviso = this._aviso();
    return aviso && t().armazenamento[aviso];
  });
  /** A tela tem mudança que não coube no armazenamento: fechar a aba perde essa parte. */
  readonly temMudancaNaoSalva = computed(() => this._naoSalvos().size > 0);

  constructor() {
    window.addEventListener('storage', this.aoMudarStorage);
    document.addEventListener('visibilitychange', this.sincronizarTudo);
  }

  ngOnDestroy(): void {
    window.removeEventListener('storage', this.aoMudarStorage);
    document.removeEventListener('visibilitychange', this.sincronizarTudo);
  }

  get armazenamentoDisponivel(): boolean {
    return this.disponivel;
  }

  /** Avisa quando o valor de um dado mudou por causa de outra aba. */
  acompanhar<D extends Dominio>(dominio: D, ouvinte: (valor: DadosSalvos[D]) => void): void {
    this.ouvintes.set(dominio, ouvinte as (valor: unknown) => void);
  }

  /** Avisa quando outra aba apagou tudo. */
  acompanharApagarTudo(ouvinte: () => void): void {
    this.aoApagarEmOutraAba = ouvinte;
  }

  carregarTransacoes(): Transacao[] {
    return this.carregar('transacoes');
  }

  salvarTransacoes(transacoes: Transacao[]): void {
    this.salvar('transacoes', transacoes);
  }

  carregarRegras(): RegraCategorizacao[] {
    return this.carregar('regras');
  }

  salvarRegras(regras: RegraCategorizacao[]): void {
    this.salvar('regras', regras);
  }

  carregarCategorias(): CategoriaItem[] {
    return this.carregar('categorias');
  }

  salvarCategorias(categorias: CategoriaItem[]): void {
    this.salvar('categorias', categorias);
  }

  /** Nomes que as categorias já tiveram, para reconhecer um dado gravado com o nome antigo. */
  carregarNomesAntigos(): NomesAntigos {
    return this.carregar('nomes-antigos');
  }

  salvarNomesAntigos(nomes: NomesAntigos): void {
    this.salvar('nomes-antigos', nomes);
  }

  /** Mês escolhido no filtro da tela principal ("aaaa-mm" ou "todos"); 'todos' se nunca foi salvo ou o valor é inválido.
   * É a única preferência que não acompanha as outras abas: cada uma pode olhar um mês diferente. */
  carregarFiltroMes(): string {
    return this.carregar('filtro-mes');
  }

  salvarFiltroMes(mes: string): void {
    this.salvar('filtro-mes', mes);
  }

  /** Metas mensais por categoria (nome da categoria -> valor). Entradas com formato inválido
   * (valor não numérico, não finito ou <= 0) são descartadas -- meta é opcional, então um dado
   * ruim vira "sem meta" nessa categoria em vez de quebrar a carga inteira. */
  carregarMetas(): Record<string, number> {
    return this.carregar('metas');
  }

  salvarMetas(metas: Record<string, number>): void {
    this.salvar('metas', metas);
  }

  /** Orçamento mensal total definido pelo usuário (quanto pode gastar no mês, qualquer categoria
   * somada); null quando não há um definido ou o valor salvo não é mais válido (<=0, não numérico) --
   * orçamento é opcional, um dado ruim vira "sem orçamento" em vez de quebrar a carga. */
  carregarOrcamentoMensal(): number | null {
    return this.carregar('orcamento-mensal');
  }

  salvarOrcamentoMensal(valor: number | null): void {
    this.salvar('orcamento-mensal', valor);
  }

  /** Chaves (descrição normalizada) de cobranças recorrentes que o usuário marcou como "Não é
   * recorrente" -- ficam fora do bloco "Todo mês" mesmo que o padrão de detecção continue batendo. */
  carregarRecorrentesDispensadas(): string[] {
    return this.carregar('recorrentes-dispensadas');
  }

  salvarRecorrentesDispensadas(chaves: string[]): void {
    this.salvar('recorrentes-dispensadas', chaves);
  }

  /** Arquivos já importados (ver `ImportacoesService`). */
  carregarImportacoes(): Importacao[] {
    return this.carregar('importacoes');
  }

  salvarImportacoes(importacoes: Importacao[]): void {
    this.salvar('importacoes', importacoes);
  }

  /** Apaga todos os dados persistidos, inclusive as cópias de dado que não pôde ser lido. */
  apagarTudo(): void {
    if (this.disponivel) {
      try {
        const copias = Object.keys(localStorage).filter((chave) => chave.startsWith(PREFIXO) && chave.includes(MARCA_COPIA));
        for (const chave of [...DOMINIOS.map((dominio) => PREFIXO + dominio), ...copias]) {
          localStorage.removeItem(chave);
        }
      } catch {
        // armazenamento ficou indisponível entre a checagem inicial e agora: nada a fazer.
      }
    }
    for (const dominio of DOMINIOS) {
      this.esvaziar(dominio);
    }
  }

  private esvaziar(dominio: Dominio): void {
    const vazio = VAZIOS[dominio];
    if (this.disponivel) {
      this._aviso.set(null);
    }
    const inicial = pontoDePartida(dominio, vazio);
    this.estados.set(dominio, { bruto: null, base: inicial, atual: inicial, completa: true });
    this.marcarSalvo(dominio);
    this.ouvintes.get(dominio)?.(vazio);
  }

  private readonly aoMudarStorage = (evento: StorageEvent): void => {
    if (evento.storageArea !== localStorage) {
      return;
    }
    if (evento.key === null) {
      this.sincronizarTudo();
      return;
    }
    const dominio = DOMINIOS.find((item) => PREFIXO + item === evento.key);
    if (dominio) {
      this.sincronizar(dominio);
    }
  };

  /** Uma aba congelada pelo navegador pode perder eventos: ao trocar de aba, confere tudo de novo. */
  readonly sincronizarTudo = (): void => {
    DOMINIOS.forEach((dominio) => this.sincronizar(dominio));
  };

  /** Traz para esta aba o que outra gravou, sem gravar nada. */
  private sincronizar(dominio: Dominio, gravando?: Dominio): void {
    if (temCategoria(dominio)) {
      this.sincronizarCategorias(dominio);
    }
    const estado = this.estados.get(dominio);
    if (!estado || !this.ouvintes.has(dominio)) {
      return;
    }
    let bruto: string | null;
    try {
      bruto = localStorage.getItem(PREFIXO + dominio);
    } catch {
      return;
    }
    if (bruto === estado.bruto) {
      return;
    }
    if (bruto === null) {
      // Só "Apagar tudo" remove a chave: vale para todas as abas, inclusive para o que não coube salvar nesta.
      this.esvaziar(dominio);
      this.aoApagarEmOutraAba();
      return;
    }
    const lido = this.interpretar(dominio, bruto);
    if (!lido.legivel) {
      return; // a tela fica como está; o conteúdo vai para outra chave se esta aba gravar
    }
    const junto = juntar(estado.base, estado.atual, lido.valor);
    const atual = reaproveitar(estado.atual, temCategoria(dominio) ? this.comNomesAtuais(dominio, junto as never) : junto);
    this.estados.set(dominio, { bruto, base: lido.valor, atual, completa: lido.completa });
    if (atual !== estado.atual) {
      this.ouvintes.get(dominio)?.(atual);
      if (dominio === 'categorias') {
        COM_CATEGORIA.filter((item) => item !== gravando).forEach((item) => this.atualizarNomesNaTela(item));
      }
    }
  }

  /** Lê primeiro os nomes antigos: quem renomeia os grava antes da lista de categorias. */
  private sincronizarCategorias(gravando: Dominio): void {
    this.sincronizar('nomes-antigos');
    this.sincronizar('categorias', gravando);
  }

  /** Ao abrir o app: dado salvo com nome de categoria que não existe mais é acertado na tela, e vai
   * para o disco na próxima gravação. */
  conferirCategorias(): void {
    for (const dominio of COM_CATEGORIA) {
      const estado = this.estados.get(dominio);
      const faltando = estado ? this.categoriasFaltando(dominio, estado.atual as never) : [];
      if (faltando.length > 0) {
        const categorias = this.estados.get('categorias')!;
        const atual = [...this.categorias(), ...faltando];
        this.estados.set('categorias', { ...categorias, atual });
        this.ouvintes.get('categorias')?.(atual);
      }
      this.atualizarNomesNaTela(dominio);
    }
  }

  private atualizarNomesNaTela(dominio: keyof DadosComCategoria): void {
    const estado = this.estados.get(dominio);
    if (!estado) {
      return;
    }
    const atual = this.comNomesAtuais(dominio, estado.atual as never);
    if (atual !== estado.atual) {
      this.estados.set(dominio, { ...estado, atual });
      this.ouvintes.get(dominio)?.(atual);
    }
  }

  private categorias(): CategoriaItem[] {
    const salvas = this.estados.get('categorias')?.atual as CategoriaItem[] | undefined;
    return salvas?.length ? salvas : categoriasPadrao();
  }

  private encontrar(nome: Categoria): CategoriaItem | undefined {
    return encontrarCategoria(nome, this.categorias(), (this.estados.get('nomes-antigos')?.atual ?? {}) as NomesAntigos);
  }

  /** O mesmo dado com o nome atual de cada categoria. Nome que não é de nenhuma fica como está. */
  private comNomesAtuais<D extends keyof DadosComCategoria>(dominio: D, dados: DadosComCategoria[D]): DadosComCategoria[D] {
    return trocarCategorias(dominio, dados, (nome) => this.encontrar(nome)?.nome ?? nome);
  }

  /** Categorias a criar para nomes usados que não são, nem foram, de nenhuma. O id é o próprio nome:
   * duas abas que criem a mesma chegam ao mesmo item. */
  private categoriasFaltando<D extends keyof DadosComCategoria>(dominio: D, dados: DadosComCategoria[D]): CategoriaItem[] {
    const nomes = new Map<string, string>();
    trocarCategorias(dominio, dados, (nome) => {
      if (!this.encontrar(nome) && !nomes.has(nome.toLowerCase())) {
        nomes.set(nome.toLowerCase(), nome);
      }
      return nome;
    });
    return [...nomes.values()].map((nome) => ({ id: nome, nome, arquivada: false }));
  }

  /** Último passo antes de gravar: ver a descrição da classe. */
  private comCategoriasExistentes<D extends Dominio>(dominio: D, valor: DadosSalvos[D]): DadosSalvos[D] {
    if (!temCategoria(dominio) || !this.ouvintes.has('categorias')) {
      return valor;
    }
    this.sincronizarCategorias(dominio);
    const faltando = this.categoriasFaltando(dominio, valor as never);
    const estado = this.estados.get('categorias')!;
    if (faltando.length > 0 || !iguais(estado.base, estado.atual)) {
      const categorias = faltando.length > 0 ? [...this.categorias(), ...faltando] : this.categorias();
      this.salvar('categorias', categorias);
      this.ouvintes.get('categorias')?.(this.categorias());
    }
    return this.comNomesAtuais(dominio, valor as never) as DadosSalvos[D];
  }

  private carregar<D extends Dominio>(dominio: D): DadosSalvos[D] {
    let bruto: string | null = null;
    if (this.disponivel) {
      try {
        bruto = localStorage.getItem(PREFIXO + dominio);
      } catch {
        // leitura bloqueada: segue como se não houvesse nada salvo.
      }
    }
    const { valor, completa } = this.interpretar(dominio, bruto);
    if (!this.estados.has(dominio)) {
      const inicial = pontoDePartida(dominio, valor);
      this.estados.set(dominio, { bruto, base: inicial, atual: inicial, completa });
    }
    return valor;
  }

  /** Lê e desembrulha o texto salvo. Aceita dois formatos: o atual, com envelope
   * `{ versao, semAspas, dados }`, e o legado (array ou string "crus", sem envelope) de antes
   * desta versão existir — assim dados salvos por uma versão anterior do app continuam
   * carregando normalmente em vez de serem tratados como corrompidos. */
  private interpretar<D extends Dominio>(dominio: D, bruto: string | null): Leitura<DadosSalvos[D]> {
    const vazio = VAZIOS[dominio];
    if (!bruto) {
      return { valor: vazio, legivel: true, completa: true };
    }
    const ilegivel = { valor: vazio, legivel: false, completa: false };
    let dados: unknown;
    let semAspas = false;
    try {
      dados = JSON.parse(bruto);
    } catch {
      this._aviso.set('corrompido');
      return ilegivel;
    }
    if (dados && typeof dados === 'object' && 'versao' in dados && 'dados' in dados) {
      if (typeof dados.versao !== 'number' || dados.versao > VERSAO_ATUAL) {
        this._aviso.set('versaoNova');
        return ilegivel;
      }
      semAspas = 'semAspas' in dados && dados.semAspas === true;
      dados = dados.dados;
    }
    const valido = this.validar(dominio, dados) as Omit<Leitura<DadosSalvos[D]>, 'legivel'> | null;
    if (!valido) {
      this._aviso.set('corrompido');
      return ilegivel;
    }
    return { ...valido, valor: semAspas ? valido.valor : this.tirarAspas(dominio, valido.valor), legivel: true };
  }

  /** Acerta o que a primeira versão guardou com as aspas do arquivo. O que esta versão grava leva a
   * marca `semAspas`, então o acerto acontece uma vez só e não mexe em aspas que são do nome. */
  private tirarAspas<D extends Dominio>(dominio: D, valor: DadosSalvos[D]): DadosSalvos[D] {
    const acertos: { [K in Dominio]?: (valor: DadosSalvos[K]) => DadosSalvos[K] } = {
      transacoes: (lista) => lista.map(transacaoSemAspas),
      regras: (lista) => lista.map(regraSemAspas),
      'recorrentes-dispensadas': (lista) => lista.map(chaveRecorrenteSemAspas),
    };
    return acertos[dominio]?.(valor) ?? valor;
  }

  /** Aproveita o que tem o formato esperado; null quando nem a forma geral do dado bate. */
  private validar(dominio: Dominio, dados: unknown): { valor: unknown; completa: boolean } | null {
    switch (dominio) {
      case 'transacoes':
        return this.filtrar(dados, ehTransacaoValida, 'transacoesInvalidas');
      case 'regras':
        return this.filtrar(dados, ehRegraValida, 'regrasInvalidas');
      case 'categorias':
        return this.filtrar(dados, ehCategoriaValida, 'categoriasInvalidas');
      case 'recorrentes-dispensadas':
        return this.filtrar(dados, ehNomeCategoriaValido);
      case 'importacoes':
        // Registro inválido sai sem aviso: as transações dele continuam na lista, sem importação registrada.
        return this.filtrar(dados, ehImportacaoValida);
      case 'nomes-antigos': {
        if (dados === null || typeof dados !== 'object' || Array.isArray(dados)) {
          return null;
        }
        const validos = Object.entries(dados).filter(([, id]) => typeof id === 'string');
        return { valor: Object.fromEntries(validos), completa: validos.length === Object.keys(dados).length };
      }
      case 'metas': {
        if (dados === null || typeof dados !== 'object' || Array.isArray(dados)) {
          return null;
        }
        const validas = this.filtrar(Object.entries(dados), ehMetaValida, 'metasInvalidas');
        return validas && { ...validas, valor: Object.fromEntries(validas.valor) };
      }
      case 'orcamento-mensal':
        return dados === null || (typeof dados === 'number' && Number.isFinite(dados) && dados > 0) ? { valor: dados, completa: true } : null;
      case 'filtro-mes':
        return ehNomeCategoriaValido(dados) ? { valor: dados, completa: true } : null;
    }
  }

  private filtrar<T>(dados: unknown, ehValido: (item: unknown) => item is T, aviso?: Aviso): { valor: T[]; completa: boolean } | null {
    if (!Array.isArray(dados)) {
      return null;
    }
    const valor = dados.filter(ehValido);
    const completa = valor.length === dados.length;
    if (!completa && aviso) {
      this._aviso.set(aviso);
    }
    return { valor, completa };
  }

  /** Grava sobre o estado mais recente do disco: o que outra aba mudou desde a última leitura fica. */
  private salvar<D extends Dominio>(dominio: D, recebido: DadosSalvos[D]): void {
    const valor = this.comCategoriasExistentes(dominio, recebido);
    const chave = PREFIXO + dominio;
    const vazio = VAZIOS[dominio];
    let estado = (this.estados.get(dominio) ?? { bruto: null, base: vazio, atual: vazio, completa: true }) as Estado<DadosSalvos[D]>;
    if (!this.disponivel) {
      this._aviso.set('indisponivelAgora');
      this.marcarNaoSalvo(dominio);
      this.estados.set(dominio, { ...estado, atual: valor });
      if (valor !== recebido) {
        this.ouvintes.get(dominio)?.(valor);
      }
      return;
    }
    let atual = valor;
    try {
      const bruto = localStorage.getItem(chave);
      if (bruto !== estado.bruto) {
        const lido = this.interpretar(dominio, bruto);
        if (lido.legivel && dominio !== 'filtro-mes') {
          atual = this.comCategoriasExistentes(dominio, reaproveitar(valor, juntar(estado.base, lido.valor, valor)));
        }
        estado = { bruto, base: lido.legivel ? lido.valor : estado.base, atual, completa: lido.completa };
      }
      if (bruto !== null && !estado.completa) {
        this.guardarCopia(chave, bruto);
      }
      const novo = JSON.stringify({ versao: VERSAO_ATUAL, semAspas: true, dados: atual });
      localStorage.setItem(chave, novo);
      this.estados.set(dominio, { bruto: novo, base: atual, atual, completa: true });
      this.marcarSalvo(dominio);
    } catch {
      this.estados.set(dominio, { ...estado, atual });
      this._aviso.set('naoSalvo');
      this.marcarNaoSalvo(dominio);
    }
    if (atual !== recebido) {
      this.ouvintes.get(dominio)?.(atual);
    }
    if (!this._naoSalvos().has(dominio)) {
      // Voltou a caber: grava também o que tinha ficado de fora.
      this._naoSalvos().forEach((outro) => this.salvar(outro, this.estados.get(outro)!.atual as never));
    }
  }

  /** Guarda em outra chave o conteúdo que esta versão não soube ler por inteiro. Sem espaço, lança
   * erro -- e aí quem chama também não grava por cima do original. */
  private guardarCopia(chave: string, bruto: string): void {
    for (let numero = 1; ; numero += 1) {
      const chaveCopia = `${chave}${MARCA_COPIA}${numero}`;
      const existente = localStorage.getItem(chaveCopia);
      if (existente === null) {
        localStorage.setItem(chaveCopia, bruto);
        return;
      }
      if (existente === bruto) {
        return;
      }
    }
  }

  private marcarNaoSalvo(dominio: Dominio): void {
    this._naoSalvos.update((atual) => new Set(atual).add(dominio));
  }

  private marcarSalvo(dominio: Dominio): void {
    if (this._naoSalvos().has(dominio)) {
      this._naoSalvos.update((atual) => new Set([...atual].filter((item) => item !== dominio)));
    }
    if (!this.temMudancaNaoSalva() && this._aviso() === 'naoSalvo') {
      this._aviso.set(null);
    }
  }

  private verificarDisponibilidade(): boolean {
    try {
      const chaveTeste = '__categorizador_teste_storage__';
      localStorage.setItem(chaveTeste, '1');
      localStorage.removeItem(chaveTeste);
      return true;
    } catch {
      this._aviso.set('indisponivel');
      return false;
    }
  }
}

/** Nome de categoria válido: string não vazia. Categorias são personalizáveis (criar/renomear/arquivar),
 * então não há mais uma lista fixa contra a qual validar — qualquer texto não vazio é aceito.
 * Exportada (junto das validações abaixo) para o BackupService reusar na validação do arquivo de
 * backup completo, em vez de duplicar as mesmas regras de formato. */
export function ehNomeCategoriaValido(valor: unknown): valor is string {
  return typeof valor === 'string' && valor.trim().length > 0;
}

function ehMetaValida(entrada: unknown): entrada is [string, number] {
  const [nome, valor] = entrada as [unknown, unknown];
  return ehNomeCategoriaValido(nome) && typeof valor === 'number' && Number.isFinite(valor) && valor > 0;
}

/** Parte válida de uma transação dividida: id, categoria e valor numérico finito e não-zero. Não
 * confere aqui se a soma das partes fecha com o total da transação -- isso é responsabilidade de
 * quem cria a divisão (DivisaoService.validar); dado já salvo é aceito mesmo que o cálculo de soma
 * tenha ficado defasado por uma versão antiga, o importante é não travar a leitura. */
function ehParteValida(item: unknown): boolean {
  if (typeof item !== 'object' || item === null) {
    return false;
  }
  const { id, categoria, valor } = item as Record<string, unknown>;
  return typeof id === 'string' && ehNomeCategoriaValido(categoria) && typeof valor === 'number' && Number.isFinite(valor) && valor !== 0;
}

export function ehTransacaoValida(item: unknown): item is Transacao {
  if (typeof item !== 'object' || item === null) {
    return false;
  }
  const { id, data, descricao, valor, categoria, categoriaCorrigida, partes, etiquetas, nota, tambemEm } = item as Record<string, unknown>;
  if (partes !== undefined && (!Array.isArray(partes) || partes.length < 2 || partes.length > 5 || !partes.every(ehParteValida))) {
    return false;
  }
  return (
    typeof id === 'string' &&
    typeof data === 'string' &&
    typeof descricao === 'string' &&
    typeof valor === 'number' &&
    Number.isFinite(valor) &&
    typeof categoriaCorrigida === 'boolean' &&
    ehNomeCategoriaValido(categoria) &&
    [etiquetas, tambemEm].every((lista) => lista === undefined || (Array.isArray(lista) && lista.every((item) => typeof item === 'string'))) &&
    (nota === undefined || typeof nota === 'string')
  );
}

export function ehRegraValida(item: unknown): item is RegraCategorizacao {
  if (typeof item !== 'object' || item === null) {
    return false;
  }
  const { id, padrao, categoria } = item as Record<string, unknown>;
  return typeof id === 'string' && typeof padrao === 'string' && ehNomeCategoriaValido(categoria);
}

export function ehCategoriaValida(item: unknown): item is CategoriaItem {
  if (typeof item !== 'object' || item === null) {
    return false;
  }
  const { id, nome, arquivada } = item as Record<string, unknown>;
  return typeof id === 'string' && ehNomeCategoriaValido(nome) && typeof arquivada === 'boolean';
}

export function ehImportacaoValida(item: unknown): item is Importacao {
  if (typeof item !== 'object' || item === null) {
    return false;
  }
  const { id, momento, arquivo, puladas } = item as Record<string, unknown>;
  return (
    typeof id === 'string' &&
    typeof momento === 'string' &&
    !Number.isNaN(Date.parse(momento)) &&
    typeof arquivo === 'string' &&
    typeof puladas === 'number' &&
    Number.isInteger(puladas) &&
    puladas >= 0
  );
}
