import { Component, computed, input, output } from '@angular/core';
import { formatarDataLonga } from '../formato/formato';
import { idioma } from '../idioma/idioma';
import { TEXTOS_DATAS } from '../idioma/textos-datas';
import { DatasLidas, OrdemDaData, lerData } from '../services/csv-valores';

/** Na conferência de um CSV com datas como 03/04/2026: mostra como elas foram lidas e deixa trocar a ordem. */
@Component({
  selector: 'app-ordem-das-datas',
  templateUrl: './ordem-das-datas.html',
  styleUrl: './ordem-das-datas.css',
})
export class OrdemDasDatasComponent {
  readonly datas = input.required<DatasLidas>();
  readonly trocar = output<OrdemDaData>();

  protected readonly textos = computed(() => TEXTOS_DATAS[idioma()]);
  protected readonly intervalo = computed(() => {
    const { de, ate } = this.datas();
    return de && ate
      ? this.textos().intervalo(formatarDataLonga(de), formatarDataLonga(ate))
      : this.textos().nenhuma;
  });
  protected readonly aviso = computed(() => {
    const { certeza, ordem, exemplo } = this.datas();
    if (certeza === 'suposta') {
      return this.textos().suposta(exemplo);
    }
    return certeza === 'provada' && ordem === 'mes-dia' ? this.textos().mesPrimeiro(exemplo) : null;
  });
  protected readonly opcoes = computed(() => {
    const { opcoes, exemplo } = this.datas();
    return opcoes.map((ordem) => {
      const lida = lerData(exemplo, ordem);
      const { ordens, leitura, naoExiste } = this.textos();
      return {
        ordem,
        nome: ordens[ordem],
        exemplo:
          'valor' in lida ? leitura(exemplo, formatarDataLonga(lida.valor)) : naoExiste(exemplo),
      };
    });
  });
}
