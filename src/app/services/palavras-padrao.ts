import type { Categoria } from '../models/transaction';

const lista = (palavras: string): string[] => palavras.split(',').map((palavra) => palavra.trim());

/**
 * Palavras que indicam cada categoria de fábrica, em português e em inglês (Estados Unidos, Reino Unido e
 * Irlanda). Valem sempre as duas línguas: o idioma da tela não diz de onde é o extrato.
 *
 * Escritas sem acento nem pontuação, como `normalizar` deixa a descrição. O asterisco diz como cada uma casa:
 *
 * - `metro`: a palavra inteira. Para as curtas e as comuns, que aparecem dentro de outras (termometro).
 * - `posto*`: o começo de uma palavra (postos, posto-shell).
 * - `*internet`: o fim de uma palavra (vivointernet).
 * - `*farmacia*`: em qualquer lugar. Só para as longas e distintivas: os bancos colam uma palavra na outra
 *   (PARAFARMACIA, HOSPITALDALUZ, CREDSALARIO).
 * - `boots #`: `#` é um número. Loja inglesa de nome comum só vale com o número da filial ou outro contexto.
 *
 * O que o banco cola na frente (`COLADO_NA_FRENTE`) nunca atrapalha: PAGUBER é "uber". Vence a primeira lista
 * que casar: o que é mais específico vem antes ("uber eats" é comida; "uber", transporte).
 */
export const PALAVRAS_PADRAO: { categoria: Categoria; palavras: string[] }[] = [
  {
    categoria: 'Salário',
    palavras: lista(`*salario*, pagamento folha, *provento*, ordenado,
      payroll, salary, wages, paycheck, direct deposit, direct dep, dir dep, net pay`),
  },
  {
    categoria: 'Alimentação',
    palavras: lista(`uber eats, ubereats*, bolt food, subway restaurant*, metro diner,
      red bull, monster energy, energy drink*, # hour energy`),
  },
  { categoria: 'Saúde', palavras: lista('posto de saude, posto medico, *farmacia*') },
  // A Galp vende luz e gás em casa, além do combustível.
  { categoria: 'Moradia', palavras: lista('galp energia, galp gas, galp power') },
  {
    categoria: 'Transporte',
    palavras: lista(`uber*, 99app*, 99 app, posto*, autoposto*, superposto*, eletroposto*, *combustive*, *onibus*,
      metro, metrodo*, metrode*, metrolis*, metroporto*, metrorio*, metrosp*, metrobh*, metrofor*, metrorec*,
      estacionamento*, pedagio*, portagem, portagens,
      carris, fertagus, comboios de portugal, cp comboios, rede expressos, flixbus*, via verde, emel, galp*, repsol*, cepsa*,
      petrobras*, posto ipiranga, sem parar, conectcar, veloe,
      lyft*, taxi*, yellow cab, cabify*, freenow*, bolt eu, bolt ride*, bolt trip*, bolt operations*,
      tfl, lul ticket*, oyster card, leap card, mta nyct, mta metro*, mta vending, metrocard, metrolink, metrorail, subway fare,
      nj transit, wmata, caltrain, septa, amtrak, greyhound, megabus, national express, stagecoach, arriva,
      bus, dublin bus, aircoach, luas ticket*, luas top*, transdev*, translink,
      trainline*, train ticket*, trains, rail, railway*, railcard*, irish rail, scotrail, thameslink, lner, avanti west coast,
      gas station, gasoline, petrol, fuel #, fuel station, fuel stop, pay at pump, tesco pfs, asda pfs, costco gas,
      shell, esso, exxon*, mobil, chevron, texaco, conoco, sunoco, valero, speedway, circle k, applegreen, maxol, marathon petro*,
      bp connect, bp fuel, bp products, bp service*, bp oil,
      parking, car park, q park, parkmobile*, ringgo*, paybyphone*, justpark*, ezpass*, e zpass*, fastrak, sunpass, eflow,
      toll road*, toll plaza, tolls, rent a car, rent car, car rental, car hire, movida rent*, localiza rent*, unidas rent*,
      enterprise rent*, hertz, zipcar*, ryanair*, easyjet*, aer lingus, airlines, air lines, airways, delta air`),
  },
  {
    categoria: 'Alimentação',
    palavras: lista(`mercado*, *mercado, *supermercado*, *hipermercado*, *minimercado*, mercadinho*, mercearia*,
      *restaurante*, *ifood*, *padaria*, *lanchonete*, pastelaria*, confeitaria*, acougue*,
      pingo doce*, pingodoce*, auchan*, continente, continente online, continente modelo, continente bom dia, minipreco*, intermarche*,
      carrefour*, assai atacadista, atacadao*, pao de acucar, glovo*, telepizza*,
      supermarket*, grocery, groceries, farmers market, whole foods, wholefds, trader joe*, safeway, kroger*, publix,
      aldi, lidl, wegmans, albertsons, food lion, giant eagle, stop & shop, heb, meijer, winco, costco*, sams club,
      walmart*, wal mart, wm supercenter, harris teeter, instacart*, 7 eleven, tesco*, sainsbury*, asda, morrisons, waitrose, ocado, iceland foods,
      co op food, co op group food, coop food, m & s simply food, dunnes, supervalu*, centra #, centra dublin, spar, londis,
      restaurant*, cafe, cafes, cafeteria*, cafetaria*, coffee, starbucks*, dunkin*, pret a manger, greggs, mcdonald*, burger*, kfc,
      subway, pizza*, dominos, papa johns, taco bell, chipotle, tim hortons, olive garden, taqueria, panera*, chick fil a, wendys, five guys, nandos,
      wagamama, supermacs, deliveroo*, just eat, justeat*, doordash*, grubhub*, bakery, deli, diner, bistro, steakhouse,
      sushi, ramen, noodle*, grill, bbq, takeaway, takeout, pub, tavern, brewery, wetherspoon*, butchers, greengrocer*,
      breakfast, lunch, dinner`),
  },
  {
    categoria: 'Moradia',
    palavras: lista(`*aluguel*, *condominio*, *energia*, agua, aguas, aguasd*, *internet, renda casa,
      edp comercial, edp, endesa*, epal, iberdrola*, sabesp, cemig, copel, enel, vodafone*, meo,
      rent payment*, rent jan*, rent feb*, rent mar*, rent apr*, rent may, rent jun*, rent jul*, rent aug*, rent sep*,
      rent oct*, rent nov*, rent dec*, rent due, rent to, rent for, monthly rent, house rent, flat rent, flat # rent, apt # rent,
      room rent, apartment rent, office rent, rent flat, rent apartment, rent and,
      mortgage, landlord, lettings, letting agent*, tenancy, property management, apartments, hoa, homeowners assoc*, council tax,
      octopus energy, ovo energy, bulb energy, eon energy, edf energy, utilita energy, duke energy, dominion energy, reliant energy,
      direct energy, txu energy, constellation energy, xcel energy, dte energy, sse energy, energy bill*,
      electricity, electric ireland, electric co, electric company, electric bill, pacific gas, pg & e, con edison, coned,
      georgia power, national grid, british gas, bord gais, scottish power, scottishpower, eon next, e on next, sse airtricity,
      thames water, anglian water, irish water, uisce eireann, severn trent, united utilities,
      water bill, water utility, water dept, water department, water services, utilities, utility, sewer,
      broadband, comcast, xfinity, spectrum #, spectrum tv, spectrum cable, charter comm*, virgin media, talktalk, verizon fios,
      cox comm*, centurylink`),
  },
  {
    categoria: 'Lazer',
    palavras: lista(`*cinema*, *netflix*, *spotify*, *ingresso*, *show, *shows, *streaming*, teatro*,
      hulu*, disney*, hbo*, paramount plus, peacock, prime video, youtube*, apple tv, apple music, audible*, twitch*,
      steam games, steamgames*, steam purchase, steampowered*, playstation*, xbox*, nintendo*,
      cineworld, odeon, amc theat*, amc online, movie, movies, fandango, theatre*, theater*,
      ticketmaster*, stubhub, eventbrite*, live nation, concert, concerts, museum*, bowling, golf club, golf course, zoo,
      theme park, six flags`),
  },
  {
    categoria: 'Saúde',
    palavras: lista(`*hospital*, *clinica*, plano de saude, drogaria*, drogasil*, droga raia, drogaraia*, cuf, dentista*, fisioterapia*, odonto*,
      pharmacy, pharmacies, lloydspharmacy, cvs, walgreens, rite aid, superdrug, chemist*, clinic, clinics,
      boots #, boots the chemist*, boots pharmacy, boots uk, boots com, boots optician*, boots london, boots dublin,
      dental, dentist*, orthodont*, doctors, doctor visit*, medical cent*, medical group, medical practice, medical clinic, physio*,
      optical, opticians, optometr*, specsavers, vision express, urgent care, kaiser permanente, quest diagnostics, labcorp,
      healthcare, health insurance, health center, health centre, bupa, vhi, nhs, prescription*,
      gym, puregym*, fitness club*, fitness cent*, planet fitness, anytime fitness, la fitness, # hour fitness, fitness first`),
  },
  // "Metropolitano" também é nome de hospital e de teatro: sozinho, só vale se nada acima casou.
  { categoria: 'Transporte', palavras: lista('metropolitano') },
];

/** Nomes que contêm uma das palavras acima e são outra coisa: saem da descrição antes da busca. */
const OUTRA_COISA = lista(`mercado livre, mercadolivre*, mercado libre, mercadolibre*, mercado pago, mercadopago*, mercado bitcoin,
  mercado de capitais, mercado financeiro, mercadoria*, uberlandia, uberaba, postoffice*, *showroom, show me, hospitalidade*,
  hospitality*, hospitaleir*, internet banking, internet bkg, internet transfer, internet payment, internet purchase,
  transf internet, transferencia internet, trf internet, ted internet, pix internet, compra internet, saque internet,
  metro bank, metro pcs, metro by t mobile, tesco mobile, tesco bank, sainsburys bank, animal hospital, pet hospital, pet clinic,
  coffee table*, shell script`);

/** Abreviações que os bancos escrevem coladas na palavra seguinte. */
const COLADO_NA_FRENTE = 'compra|pagamento|pagto|pgto|pag|debito|deb|credito|cred|conta|taxa|pix|ted|trf|transf|liq|mp|dl|dm';

/** Minúsculas, sem acento e com um espaço em volta de cada palavra. O apóstrofo some ("Sainsbury's"), o `&`
 * fica ("PG&E" não é "PG E-COMMERCE") e o número colado no fim se separa ("SHELL1234"). */
export function normalizar(descricao: string): string {
  const palavras = descricao
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f'’]/g, '')
    .replace(/\bh-e-b\b/g, 'heb')
    .replace(/&/g, ' & ')
    .replace(/[^a-z0-9&]+/g, ' ')
    .replace(/([a-z])(?=\d)/g, '$1 ')
    .trim();
  return ` ${palavras} `;
}

/** Expressão que acha qualquer uma das palavras num texto normalizado, sem levar o espaço do fim. */
function expressao(palavras: string[]): RegExp {
  const partes = palavras.map((palavra) => {
    const inicio = palavra.startsWith('*') ? '[^ ]*' : `(?:${COLADO_NA_FRENTE})?`;
    const fim = palavra.endsWith('*') ? '[^ ]*' : '';
    return ` ${inicio}${palavra.replace(/^\*|\*$/g, '').replace('#', '\\d+')}${fim}(?= )`;
  });
  return new RegExp(partes.join('|'), 'g');
}

const BUSCAS = PALAVRAS_PADRAO.map(({ categoria, palavras }) => ({ categoria, busca: expressao(palavras) }));
const BUSCA_OUTRA_COISA = expressao(OUTRA_COISA);

/** Categoria de fábrica que a descrição indica, ou null se nenhuma palavra casar. */
export function categoriaPelasPalavras(descricao: string): Categoria | null {
  const texto = normalizar(descricao).replace(BUSCA_OUTRA_COISA, ' |');
  return BUSCAS.find(({ busca }) => texto.search(busca) !== -1)?.categoria ?? null;
}
