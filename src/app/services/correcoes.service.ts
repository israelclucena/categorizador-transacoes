import { Injectable, inject, signal } from '@angular/core';
import { t } from '../idioma/idioma';
import { RegraCategorizacao } from '../models/rule';
import { Categoria, Transacao } from '../models/transaction';
import { CategoriesService } from './categories.service';
import { CategorizerService } from './categorizer.service';
import { DesfazerService } from './desfazer.service';
import { MensagensService } from './mensagens.service';
import { RulesService, regraVale } from './rules.service';
import { SugestaoRegraService } from './sugestao-regra.service';
import { TransacoesService } from './transacoes.service';

/** Corrigir a categoria de uma transação e o que vem disso: a regra aprendida, a oferta de generalizá-la e
 * a reclassificação quando uma regra muda. */
@Injectable()
export class CorrecoesService {
  private readonly categoriesService = inject(CategoriesService);
  private readonly categorizer = inject(CategorizerService);
  private readonly desfazerService = inject(DesfazerService);
  private readonly mensagens = inject(MensagensService);
  private readonly rulesService = inject(RulesService);
  private readonly sugestaoRegra = inject(SugestaoRegraService);
  private readonly transacoes = inject(TransacoesService);

  /** Oferta discreta, após uma correção manual, de generalizar a regra recém-aprendida para um
   * trecho da descrição sem número de documento/data (ex. "iFood Pedido 4521" -> "iFood Pedido"),
   * o que permite a regra casar com as próximas transações parecidas. Null = nenhuma oferta pendente. */
  readonly ofertaRegra = signal<{
    regraId: string;
    trecho: string;
    categoria: Categoria;
    quantidade: number;
  } | null>(null);
  /** Trechos para os quais o usuário já respondeu "Agora não" nesta sessão -- não insiste de novo
   * para o mesmo trecho (some ao recarregar a página, de propósito: não é persistido). */
  private readonly trechosRecusados = new Set<string>();

  // `change` do md-outlined-select dispara 2x no navegador real pra 1 escolha; o guard no
  // topo do método trata a 2a chamada (um no-op) sem empilhar uma correção duplicada.
  corrigirCategoria(id: string, categoria: Categoria): void {
    const transacao = this.transacoes.lista().find((item) => item.id === id);
    if (!transacao) {
      return;
    }
    if (transacao.categoria === categoria && transacao.categoriaCorrigida) {
      return;
    }
    const transacoesAntes = this.transacoes.lista();
    const regrasAntes = this.rulesService.regras();
    this.transacoes.alterar((lista) =>
      lista.map((item) => (item.id === id ? { ...item, categoria, categoriaCorrigida: true } : item)),
    );
    const regraAprendida = this.rulesService.aprender(transacao.descricao, categoria);
    this.desfazerService.empilharMudanca('correcao', () => t().desfazer.correcao(transacao.descricao), transacoesAntes, regrasAntes);
    this.prepararOfertaRegra(regraAprendida, transacao.descricao, categoria);
    const oferta = this.ofertaRegra();
    this.mensagens.anuncio.set(() => {
      const corrigida = t().correcao.corrigida(transacao.descricao, this.categoriesService.rotulo(categoria));
      return oferta ? `${corrigida} ${t().ofertaRegra.anuncio(oferta.trecho, oferta.quantidade)}` : corrigida;
    });
  }

  /** Decide se vale oferecer generalizar a regra recém-aprendida (padrão = descrição inteira) para
   * um trecho sem número de documento/data.
   * Não oferece se não há o que generalizar (trecho igual à descrição) nem se o usuário já recusou
   * este mesmo trecho nesta sessão, nem se não sobra nenhuma transação pra reclassificar com ele. */
  private prepararOfertaRegra(
    regraAprendida: RegraCategorizacao | null,
    descricao: string,
    categoria: Categoria,
  ): void {
    this.ofertaRegra.set(null);
    if (!regraAprendida) {
      return;
    }
    const trecho = this.sugestaoRegra.sugerirTrecho(descricao);
    const trechoNormalizado = trecho.trim().toLowerCase();
    if (trechoNormalizado === descricao.trim().toLowerCase() || this.trechosRecusados.has(trechoNormalizado)) {
      return;
    }
    const quantidade = this.sugestaoRegra.contarTransacoesParaReclassificar(this.transacoes.lista(), trecho, categoria);
    if (quantidade === 0) {
      return;
    }
    this.ofertaRegra.set({ regraId: regraAprendida.id, trecho, categoria, quantidade });
  }

  /** Aceita a oferta: generaliza a regra recém-aprendida para o trecho (sem número de documento ou
   * data) e reclassifica na hora as transações que casam e ainda não estão na categoria da regra.
   * Desfazível pelo mesmo mecanismo de desfazer (botão/Ctrl+Z) das demais edições de regra. */
  aceitarOfertaRegra(): void {
    const oferta = this.ofertaRegra();
    if (!oferta) {
      return;
    }
    const regrasAntes = this.rulesService.regras();
    const transacoesAntes = this.transacoes.lista();
    this.rulesService.atualizarPadrao(oferta.regraId, oferta.trecho);
    const trechoNormalizado = oferta.trecho.toLowerCase();
    const lista = this.transacoes.lista().map((transacao) =>
      transacao.categoria !== oferta.categoria && transacao.descricao.toLowerCase().includes(trechoNormalizado)
        ? { ...transacao, categoria: oferta.categoria }
        : transacao,
    );
    this.transacoes.gravar(lista);
    this.ofertaRegra.set(null);
    this.mensagens.anuncio.set(() => t().regras.criada(oferta.trecho, oferta.quantidade));
    this.desfazerService.empilharMudanca('regra', () => t().desfazer.criarRegra(oferta.trecho), transacoesAntes, regrasAntes);
  }

  /** Recusa a oferta: fecha o aviso sem criar a regra generalizada e não insiste de novo nesta
   * sessão para o mesmo trecho (a regra exata já aprendida pela correção continua valendo). */
  recusarOfertaRegra(): void {
    const oferta = this.ofertaRegra();
    if (!oferta) {
      return;
    }
    this.trechosRecusados.add(oferta.trecho.toLowerCase());
    this.ofertaRegra.set(null);
  }

  /** Remove a regra, reclassifica as transações que ela governava e empilha o desfazer. */
  removerRegra(id: string): void {
    const regrasAntes = this.rulesService.regras();
    const transacoesAntes = this.transacoes.lista();
    const regraAlvo = regrasAntes.find((regra) => regra.id === id);
    if (!regraAlvo) {
      return;
    }
    this.rulesService.remover(id);
    this.reclassificarTransacoesAfetadas(regraAlvo.padrao, regraAlvo.categoria);
    this.mensagens.anuncio.set(() => t().regras.removida(regraAlvo.padrao));
    this.desfazerService.empilharMudanca('regra', () => t().desfazer.removerRegra(regraAlvo.padrao), transacoesAntes, regrasAntes);
  }

  atualizarPadraoRegra(id: string, padrao: string): void {
    const regrasAntes = this.rulesService.regras();
    const transacoesAntes = this.transacoes.lista();
    const regraAnterior = regrasAntes.find((regra) => regra.id === id);
    this.rulesService.atualizarPadrao(id, padrao);
    if (regraAnterior && this.rulesService.regras() !== regrasAntes) {
      this.reclassificarTransacoesAfetadas(regraAnterior.padrao, regraAnterior.categoria);
    }
    this.empilharEdicaoDeRegra(id, regrasAntes, transacoesAntes);
  }

  atualizarCategoriaRegra(id: string, categoria: Categoria): void {
    const regrasAntes = this.rulesService.regras();
    const transacoesAntes = this.transacoes.lista();
    const regraAnterior = regrasAntes.find((regra) => regra.id === id);
    this.rulesService.atualizarCategoria(id, categoria);
    if (regraAnterior && this.rulesService.regras() !== regrasAntes) {
      this.reclassificarTransacoesAfetadas(regraAnterior.padrao, regraAnterior.categoria);
    }
    this.empilharEdicaoDeRegra(id, regrasAntes, transacoesAntes);
  }

  /** Recalcula a categoria das transações que a regra (no seu padrão e categoria ANTERIORES à edição)
   * governava — ou seja, as que ainda batem no texto antigo e continuam com a categoria antiga. Uma
   * transação corrigida manualmente pra uma categoria diferente da regra não é tocada; ela já venceu
   * a regra antes e continua vencendo. */
  private reclassificarTransacoesAfetadas(padraoAnterior: string, categoriaAnterior: Categoria): void {
    let mudou = false;
    const lista = this.transacoes.lista().map((transacao) => {
      if (transacao.categoria !== categoriaAnterior) {
        return transacao;
      }
      if (!regraVale(padraoAnterior, transacao.descricao)) {
        return transacao;
      }
      const novaCategoria = this.rulesService.sugerir(transacao.descricao) ?? this.categorizer.sugerir(transacao.descricao);
      if (novaCategoria === transacao.categoria) {
        return transacao;
      }
      mudou = true;
      return { ...transacao, categoria: novaCategoria };
    });
    if (!mudou) {
      return;
    }
    this.transacoes.gravar(lista);
  }

  /** Empilha a ação de desfazer para uma edição de regra, só se a edição de fato mudou algo (ignora tentativas inválidas, como padrão vazio). */
  private empilharEdicaoDeRegra(id: string, regrasAntes: RegraCategorizacao[], transacoesAntes: Transacao[]): void {
    if (this.rulesService.regras() === regrasAntes) {
      return;
    }
    const regraAnterior = regrasAntes.find((regra) => regra.id === id);
    this.desfazerService.empilharMudanca('regra', () => t().desfazer.editarRegra(regraAnterior?.padrao ?? id), transacoesAntes, regrasAntes);
    this.mensagens.anuncio.set(() => t().regras.atualizada(regraAnterior?.padrao ?? id));
  }
}
