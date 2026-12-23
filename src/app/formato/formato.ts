import { Pipe, PipeTransform } from '@angular/core';
import { arredondarCentavos } from '../services/centavos';

const REAIS = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const DECIMAL = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const PERCENTUAL = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });
const MES_POR_EXTENSO = new Intl.DateTimeFormat('pt-BR', { month: 'long', timeZone: 'UTC' });

/** Só dígitos com milhar e decimal bem colocados, em qualquer das duas convenções: "1e3", "0x10" e
 * "1.23.4,5" não são valores. */
const VALOR_DIGITADO = /^-?(?=[.,]?\d)(?:(?:\d+|\d{1,3}(?:\.\d{3})+)?(?:,\d*)?|(?:\d+|\d{1,3}(?:,\d{3})+)?(?:\.\d*)?)$/;

/** Um resto de conta como -0,001 apareceria como "-R$ 0,00". */
const semZeroNegativo = (valor: number, casas: number): number => (Math.abs(valor) < 0.5 / 10 ** casas ? 0 : valor);

/** 2054.6 -> "R$ 2.054,60"; -90 -> "-R$ 90,00". */
export function formatarReais(valor: number): string {
  return REAIS.format(semZeroNegativo(valor, 2));
}

/** 64.83 -> "64,8" (até uma casa, sem o sinal de porcento). */
export function formatarPercentual(valor: number): string {
  return PERCENTUAL.format(semZeroNegativo(valor, 1));
}

/** Valor já salvo, do jeito que a pessoa digitaria num campo: 1000 -> "1.000,00"; null -> "". */
export function formatarParaCampo(valor: number | null): string {
  return valor === null ? '' : DECIMAL.format(valor);
}

/** "2026-01-05" -> "05/01/2026". */
export function formatarData(data: string): string {
  const [ano, mes, dia] = data.split('-');
  return dia ? `${dia}/${mes}/${ano}` : data;
}

/** "2026-01" -> "janeiro de 2026". */
export function mesPorExtenso(mes: string): string {
  const [ano, numero] = mes.split('-').map(Number);
  return `${MES_POR_EXTENSO.format(new Date(Date.UTC(ano, numero - 1, 1)))} de ${ano}`;
}

/**
 * Lê um valor digitado num campo, com vírgula decimal ("1.234,56") ou ponto ("1234.56"). Sem
 * vírgula, ponto seguido de três dígitos é milhar ("1.500" são mil e quinhentos). O valor sai
 * arredondado a centavos, que é o que os campos mostram: "12,345" vale 12,35 também na conta. Devolve
 * null quando o campo está vazio ou não é um número.
 */
export function lerDecimal(texto: string): number | null {
  const limpo = texto.replace(/R\$|\s/g, '');
  if (!VALOR_DIGITADO.test(limpo)) {
    return null;
  }
  const decimalComVirgula = limpo.lastIndexOf(',') > limpo.lastIndexOf('.');
  const soMilhares = /^-?[1-9]\d{0,2}(\.\d{3})+$/.test(limpo);
  const normalizado = decimalComVirgula || soMilhares ? limpo.replace(/\./g, '').replace(',', '.') : limpo.replace(/,/g, '');
  const valor = Number(normalizado);
  return Number.isFinite(valor) ? arredondarCentavos(valor) : null;
}

/** O que dizer quando `texto` não é um valor e, por isso, o que estava guardado não mudou. */
export function avisoValorInvalido(texto: string, oQue: string, atual: number | null): string {
  const continua = atual === null ? 'continua sem valor' : `continua em ${formatarReais(atual)}`;
  return `"${texto.trim().slice(0, 40)}" não é um valor em reais, então ${oQue} ${continua}. Escreva só o número, como 1.234,56.`;
}

@Pipe({ name: 'reais' })
export class ReaisPipe implements PipeTransform {
  transform = formatarReais;
}

@Pipe({ name: 'percentual' })
export class PercentualPipe implements PipeTransform {
  transform = formatarPercentual;
}

@Pipe({ name: 'dataBr' })
export class DataBrPipe implements PipeTransform {
  transform = formatarData;
}
