import { Pipe, PipeTransform, effect, untracked } from '@angular/core';
import { Idioma, LOCALES, idioma, t } from '../idioma/idioma';
import { arredondarCentavos } from '../services/centavos';

/** Os valores são sempre em reais; o que muda com o idioma é como o número e a data são escritos. */
function formatosDe(locale: string) {
  return {
    reais: new Intl.NumberFormat(locale, { style: 'currency', currency: 'BRL' }),
    decimal: new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
    inteiro: new Intl.NumberFormat(locale),
    percentual: new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }),
    data: new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }),
    dataLonga: new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: 'UTC' }),
    momento: new Intl.DateTimeFormat(locale, { dateStyle: locale === LOCALES.pt ? 'short' : 'medium', timeStyle: 'short' }),
    mesCurto: new Intl.DateTimeFormat(locale, { month: 'short', year: 'numeric', timeZone: 'UTC' }),
    mesLongo: new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' }),
  };
}

const FORMATOS: Record<Idioma, ReturnType<typeof formatosDe>> = {
  pt: formatosDe(LOCALES.pt),
  en: formatosDe(LOCALES.en),
};

/** Só dígitos com milhar e decimal bem colocados, em qualquer das duas convenções: "1e3", "0x10" e
 * "1.23.4,5" não são valores. */
const VALOR_DIGITADO = /^-?(?=[.,]?\d)(?:(?:\d+|\d{1,3}(?:\.\d{3})+)?(?:,\d*)?|(?:\d+|\d{1,3}(?:,\d{3})+)?(?:\.\d*)?)$/;

/** Um resto de conta como -0,001 apareceria como "-R$ 0,00". */
const semZeroNegativo = (valor: number, casas: number): number => (Math.abs(valor) < 0.5 / 10 ** casas ? 0 : valor);

/** 2054.6 -> "R$ 2.054,60" em português, "R$2,054.60" em inglês. */
export function formatarReais(valor: number): string {
  return FORMATOS[idioma()].reais.format(semZeroNegativo(valor, 2));
}

/** 5000 -> "5.000" ou "5,000". */
export function formatarInteiro(valor: number): string {
  return FORMATOS[idioma()].inteiro.format(valor);
}

/** 64.83 -> "64,8" ou "64.8" (até uma casa, sem o sinal de porcento). */
export function formatarPercentual(valor: number): string {
  return FORMATOS[idioma()].percentual.format(semZeroNegativo(valor, 1));
}

/** Valor já salvo, do jeito que a pessoa digitaria num campo: 1000 -> "1.000,00" ou "1,000.00"; null -> "". */
export function formatarParaCampo(valor: number | null, em: Idioma = idioma()): string {
  return valor === null ? '' : FORMATOS[em].decimal.format(valor);
}

/** Meia-noite (UTC) do dia "aaaa-mm-dd" ou do dia 1º do mês "aaaa-mm"; null se não for uma data. */
function lerIso(texto: string): Date | null {
  const partes = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(texto);
  return partes ? new Date(Date.UTC(Number(partes[1]), Number(partes[2]) - 1, Number(partes[3] ?? 1))) : null;
}

/** "2026-01-05" -> "05/01/2026" ou "Jan 5, 2026". */
export function formatarData(data: string): string {
  if (idioma() === 'en') {
    const lida = lerIso(data);
    return lida ? FORMATOS.en.data.format(lida) : data;
  }
  const [ano, mes, dia] = data.split('-');
  return dia ? `${dia}/${mes}/${ano}` : data;
}

/** "2026-04-03" -> "3 de abril de 2026" ou "April 3, 2026": sem dúvida entre dia e mês. */
export function formatarDataLonga(data: string): string {
  const lida = lerIso(data);
  return lida ? FORMATOS[idioma()].dataLonga.format(lida) : data;
}

/** Data e hora em ISO -> "05/01/2026, 14:30" ou "Jan 5, 2026, 2:30 PM", no fuso da pessoa. */
export function formatarMomento(iso: string): string {
  return FORMATOS[idioma()].momento.format(new Date(iso));
}

/** "2026-01" -> "01/2026" ou "Jan 2026". */
export function rotuloMes(mes: string): string {
  if (idioma() === 'en') {
    const lido = lerIso(mes);
    return lido ? FORMATOS.en.mesCurto.format(lido) : mes;
  }
  const [ano, numero] = mes.split('-');
  return `${numero}/${ano}`;
}

/** "2026-01" -> "janeiro de 2026" ou "January 2026". */
export function mesPorExtenso(mes: string): string {
  const lido = lerIso(mes);
  return lido ? FORMATOS[idioma()].mesLongo.format(lido) : mes;
}

/** Troca vírgula por ponto e ponto por vírgula: "1,234.56" -> "1.234,56". */
const trocarSeparadores = (texto: string): string => texto.replace(/[.,]/g, (sinal) => (sinal === ',' ? '.' : ','));

/**
 * Lê um valor digitado num campo. Em português a vírgula é o decimal ("1.234,56") e, sem vírgula, ponto
 * seguido de três dígitos é milhar ("1.500" são mil e quinhentos). Em inglês é o espelho: "1,234.56", e
 * "1,500" são mil e quinhentos. Nos dois, o formato do outro também é aceito quando não deixa dúvida
 * ("333.33" em português, "45,90" em inglês). O valor sai arredondado a centavos, que é o que os campos
 * mostram: "12,345" em português vale 12,35 também na conta. Devolve null quando o campo está vazio ou não
 * é um número.
 */
export function lerDecimal(texto: string, em: Idioma = idioma()): number | null {
  const semMoeda = texto.replace(/R\$|\s/g, '');
  if (!VALOR_DIGITADO.test(semMoeda)) {
    return null;
  }
  const limpo = em === 'en' ? trocarSeparadores(semMoeda) : semMoeda;
  const decimalComVirgula = limpo.lastIndexOf(',') > limpo.lastIndexOf('.');
  const soMilhares = /^-?[1-9]\d{0,2}(\.\d{3})+$/.test(limpo);
  const normalizado = decimalComVirgula || soMilhares ? limpo.replace(/\./g, '').replace(',', '.') : limpo.replace(/,/g, '');
  const valor = Number(normalizado);
  return Number.isFinite(valor) ? arredondarCentavos(valor) : null;
}

/** O que dizer quando `texto` não é um valor e, por isso, o que estava guardado não mudou. */
export function avisoValorInvalido(texto: string, oQue: string, valorAtual: number | null): string {
  return t().comum.valorInvalido(texto.trim().slice(0, 40), oQue, valorAtual === null ? null : formatarReais(valorAtual));
}

/**
 * Chama `acao` quando o idioma muda, com uma função que reescreve no idioma novo um valor digitado no
 * antigo. Sem isso, "1.500" digitado em português continuaria no campo e passaria a valer 1,50 em inglês.
 * Precisa ser chamada na criação de um componente.
 */
export function aoTrocarIdioma(acao: (reescrever: (texto: string) => string) => void): void {
  let anterior = idioma();
  effect(() => {
    const [de, para] = [anterior, idioma()];
    anterior = para;
    if (de !== para) {
      untracked(() =>
        acao((texto) => {
          const valor = lerDecimal(texto, de);
          return valor === null ? texto : formatarParaCampo(valor, para);
        }),
      );
    }
  });
}

/** Refaz a conta só quando o valor ou o idioma mudam. Os pipes abaixo são impuros porque o Angular só
 * chamaria de novo um pipe puro se o valor mudasse, e a troca de idioma não muda o valor. */
abstract class PipeDeFormato<T> {
  private ultimo?: { valor: T; em: Idioma; texto: string };
  protected abstract readonly formatar: (valor: T) => string;

  transform(valor: T): string {
    const em = idioma();
    if (this.ultimo?.valor !== valor || this.ultimo.em !== em) {
      this.ultimo = { valor, em, texto: this.formatar(valor) };
    }
    return this.ultimo!.texto;
  }
}

@Pipe({ name: 'reais', pure: false })
export class ReaisPipe extends PipeDeFormato<number> implements PipeTransform {
  protected readonly formatar = formatarReais;
}

@Pipe({ name: 'percentual', pure: false })
export class PercentualPipe extends PipeDeFormato<number> implements PipeTransform {
  protected readonly formatar = formatarPercentual;
}

@Pipe({ name: 'data', pure: false })
export class DataPipe extends PipeDeFormato<string> implements PipeTransform {
  protected readonly formatar = formatarData;
}

@Pipe({ name: 'momento', pure: false })
export class MomentoPipe extends PipeDeFormato<string> implements PipeTransform {
  protected readonly formatar = formatarMomento;
}
