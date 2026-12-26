import { Injectable, computed, inject, signal } from '@angular/core';
import { t } from '../idioma/idioma';
import { ParteTransacao } from '../models/transaction';
import { RenomearEtiquetaEvento } from '../total-por-etiqueta/total-por-etiqueta';
import { CategoriesService } from './categories.service';
import { arredondarCentavos } from './centavos';
import { DesfazerService } from './desfazer.service';
import { DivisaoService } from './divisao.service';
import { FiltrosService } from './filtros.service';
import { MensagensService } from './mensagens.service';
import { TransacoesService } from './transacoes.service';

/** O que a pessoa acrescenta a uma transação: divisão em partes, etiquetas e nota. */
@Injectable()
export class DetalhesService {
  private readonly categoriesService = inject(CategoriesService);
  private readonly desfazerService = inject(DesfazerService);
  private readonly divisaoService = inject(DivisaoService);
  private readonly filtros = inject(FiltrosService);
  private readonly mensagens = inject(MensagensService);
  private readonly transacoes = inject(TransacoesService);

  /** Id da transação com o painel "Dividir" aberto (ação da linha na tabela); null = nenhum. */
  readonly emDivisaoId = signal<string | null>(null);
  /** A própria transação (sempre a versão atual de `transacoes()`, não uma cópia presa no momento
   * em que o painel abriu) -- null quando `emDivisaoId` é null ou a transação sumiu
   * (ex.: "Apagar tudo" com o painel aberto). */
  readonly emDivisao = computed(() => {
    const id = this.emDivisaoId();
    if (!id) {
      return null;
    }
    return this.transacoes.lista().find((transacao) => transacao.id === id) ?? null;
  });
  /** Nomes de categoria oferecidos no painel de divisão -- só as ativas, mesmo padrão do filtro principal. */
  readonly categoriasParaDivisao = computed(() => this.categoriesService.nomesAtivos());

  /** Abre o painel "Dividir" da linha (ação da tabela). */
  abrirDivisao(id: string): void {
    this.emDivisaoId.set(id);
  }

  fecharDivisao(): void {
    this.emDivisaoId.set(null);
  }

  /** Aplica a divisão confirmada no painel (`app-dividir-transacao` já validou; revalida aqui como
   * defesa em profundidade, igual o restante do app não confia cegamente em eventos de filhos).
   * Regras aprendidas NÃO são criadas a partir de transação dividida -- ao contrário de
   * `corrigirCategoria`, não chama `rulesService.aprender` nem oferece generalizar regra. */
  confirmarDivisao(id: string, partes: ParteTransacao[]): void {
    const emCentavosExatos = partes.map((parte) => ({ ...parte, valor: arredondarCentavos(parte.valor) }));
    const transacao = this.transacoes.lista().find((item) => item.id === id);
    if (!transacao) {
      return;
    }
    const resultado = this.divisaoService.validar(
      transacao.valor,
      emCentavosExatos.map((parte) => ({ categoria: parte.categoria, valor: parte.valor })),
    );
    if (!resultado.ok) {
      this.mensagens.erro.set(() => resultado.erro ?? '');
      return;
    }
    this.mensagens.erro.set(null);
    const transacoesAntes = this.transacoes.lista();
    this.transacoes.alterar((lista) => lista.map((item) => (item.id === id ? { ...item, partes: emCentavosExatos } : item)));
    this.fecharDivisao();
    this.desfazerService.empilharMudanca('divisao', () => t().desfazer.divisao(transacao.descricao), transacoesAntes);
    this.mensagens.anuncio.set(() => t().correcao.dividida(transacao.descricao, partes.length));
  }

  /** "Desfazer divisão" da própria linha -- botão dedicado na tabela, além do Ctrl+Z geral (que
   * também funciona, via o mesmo `undoService.empilhar` de `confirmarDivisao`): não depende da
   * pilha de desfazer ainda ter esta divisão no topo. */
  reverterDivisao(id: string): void {
    const transacao = this.transacoes.lista().find((item) => item.id === id);
    if (!transacao?.partes) {
      return;
    }
    const transacoesAntes = this.transacoes.lista();
    this.transacoes.alterar((lista) => lista.map((item) => (item.id === id ? { ...item, partes: undefined } : item)));
    this.desfazerService.empilharMudanca('divisao', () => t().desfazer.removerDivisao(transacao.descricao), transacoesAntes);
    this.mensagens.anuncio.set(() => t().correcao.divisaoDesfeita(transacao.descricao));
  }

  /** Limpa espaços nas pontas e colapsa espaços internos repetidos -- mesma normalização leve de
   * texto usado como etiqueta (não impede acento/maiúscula, só espaço redundante). */
  private normalizarEtiqueta(texto: string): string {
    return texto.trim().replace(/\s+/g, ' ');
  }

  /** Adiciona uma etiqueta à transação (ignora se vazia ou já aplicada, sem diferenciar
   * maiúscula/minúscula). Desfazível (Ctrl+Z). */
  adicionarEtiqueta(id: string, textoBruto: string): void {
    const etiqueta = this.normalizarEtiqueta(textoBruto);
    if (!etiqueta) {
      return;
    }
    const transacao = this.transacoes.lista().find((item) => item.id === id);
    if (!transacao) {
      return;
    }
    const atuais = transacao.etiquetas ?? [];
    if (atuais.some((item) => item.toLowerCase() === etiqueta.toLowerCase())) {
      return;
    }
    const transacoesAntes = this.transacoes.lista();
    this.transacoes.alterar((lista) =>
      lista.map((item) => (item.id === id ? { ...item, etiquetas: [...atuais, etiqueta] } : item)),
    );
    this.mensagens.anuncio.set(() => t().correcao.etiquetaAdicionada(etiqueta, transacao.descricao));
    this.desfazerService.empilharMudanca('etiqueta', () => t().desfazer.adicionarEtiqueta(etiqueta), transacoesAntes);
  }

  /** Remove uma etiqueta só desta transação. Desfazível (Ctrl+Z). */
  removerEtiquetaDaTransacao(id: string, etiqueta: string): void {
    const transacao = this.transacoes.lista().find((item) => item.id === id);
    if (!transacao) {
      return;
    }
    const transacoesAntes = this.transacoes.lista();
    this.transacoes.alterar((lista) =>
      lista.map((item) => (item.id === id ? { ...item, etiquetas: (item.etiquetas ?? []).filter((e) => e !== etiqueta) } : item)),
    );
    this.mensagens.anuncio.set(() => t().correcao.etiquetaRemovida(etiqueta, transacao.descricao));
    this.desfazerService.empilharMudanca('etiqueta', () => t().desfazer.removerEtiqueta(etiqueta), transacoesAntes);
  }

  /** Renomeia uma etiqueta em TODAS as transações que a usam de uma vez (bloco "Por etiqueta" no
   * resumo). Se a transação já tiver a etiqueta nova também (ex.: juntando duas etiquetas em
   * uma), não duplica. Desfazível (Ctrl+Z). */
  renomearEtiquetaGlobal(evento: RenomearEtiquetaEvento): void {
    const nova = this.normalizarEtiqueta(evento.nova);
    if (!nova || nova.toLowerCase() === evento.antiga.toLowerCase()) {
      return;
    }
    const transacoesAntes = this.transacoes.lista();
    this.transacoes.alterar((lista) =>
      lista.map((item) => {
        const atuais = item.etiquetas ?? [];
        if (!atuais.some((e) => e.toLowerCase() === evento.antiga.toLowerCase())) {
          return item;
        }
        const semAntiga = atuais.filter((e) => e.toLowerCase() !== evento.antiga.toLowerCase());
        const jaTemNova = semAntiga.some((e) => e.toLowerCase() === nova.toLowerCase());
        return { ...item, etiquetas: jaTemNova ? semAntiga : [...semAntiga, nova] };
      }),
    );
    this.filtros.trocarEtiqueta(evento.antiga, nova);
    this.mensagens.anuncio.set(() => t().correcao.etiquetaRenomeada(evento.antiga, nova));
    this.desfazerService.empilharMudanca('etiqueta', () => t().desfazer.renomearEtiqueta(evento.antiga), transacoesAntes);
  }

  /** Remove uma etiqueta de TODAS as transações que a usam de uma vez. Desfazível (Ctrl+Z). */
  removerEtiquetaGlobal(etiqueta: string): void {
    const transacoesAntes = this.transacoes.lista();
    this.transacoes.alterar((lista) =>
      lista.map((item) =>
        (item.etiquetas ?? []).includes(etiqueta) ? { ...item, etiquetas: (item.etiquetas ?? []).filter((e) => e !== etiqueta) } : item,
      ),
    );
    this.filtros.trocarEtiqueta(etiqueta, null);
    this.mensagens.anuncio.set(() => t().correcao.etiquetaRemovidaDeTodas(etiqueta));
    this.desfazerService.empilharMudanca('etiqueta', () => t().desfazer.removerEtiquetaDeTodas(etiqueta), transacoesAntes);
  }

  /** Atualiza (ou apaga, se vazia) a nota curta de uma transação, limitada a 280 caracteres. Desfazível (Ctrl+Z). */
  atualizarNota(id: string, notaBruta: string): void {
    const nota = notaBruta.trim().slice(0, 280);
    const transacao = this.transacoes.lista().find((item) => item.id === id);
    if (!transacao) {
      return;
    }
    if ((transacao.nota ?? '') === nota) {
      return;
    }
    const transacoesAntes = this.transacoes.lista();
    this.transacoes.alterar((lista) => lista.map((item) => (item.id === id ? { ...item, nota: nota || undefined } : item)));
    this.mensagens.anuncio.set(() => (nota ? t().correcao.notaAtualizada(transacao.descricao) : t().correcao.notaRemovida(transacao.descricao)));
    this.desfazerService.empilharMudanca('nota', () => t().desfazer.editarNota(transacao.descricao), transacoesAntes);
  }
}
