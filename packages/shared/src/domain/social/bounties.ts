import { weaponByKind } from '../combat/weapons';
import type { CreatureKind } from '../creatures/creature-catalog';
import type { ItemKind } from '../items/item-catalog';
import { DAY_LENGTH_MS } from '../rules/daylight';
import { MURDERER_KILLS } from './reputation';

/**
 * Recompensas: los asesinos tienen precio. El pueblo paga por cada muerte de
 * un inocente (desde las que ponen el nombre en rojo) y las víctimas pueden
 * sumar oro propio. Se le saca la cabeza al cuerpo con algo que corte y se
 * cobra con un capitán de la guardia. Además hay bandidos buscados, con
 * nombre y precio propios, escondidos en caminos y campamentos.
 */

/** Lo que paga el pueblo por cada víctima, y hasta cuánto. */
export const BOUNTY_PER_VICTIM = 500;
export const MAX_TOWN_BOUNTY = 5000;
/** Lo más que puede ofrecer una víctima por su asesino, y cuánto tiempo tiene para decidirlo. */
export const MAX_PLEDGE = 10_000;
export const PLEDGE_MS = 2 * 60 * 1000;
/** La cabeza se pudre a los siete días del juego: queda la calavera, que ya no se cobra. */
export const HEAD_ROT_MS = 7 * DAY_LENGTH_MS;

/** Lo que vale la cabeza de un jugador: lo del pueblo más lo que ofrecieron sus víctimas. */
export function playerBounty(victims: number, pledged: number): number {
  const town =
    victims >= MURDERER_KILLS ? Math.min(MAX_TOWN_BOUNTY, victims * BOUNTY_PER_VICTIM) : 0;
  return town + pledged;
}

/** ¿Sirve para cortar una cabeza? Espadas, hachas y cuchillos (ni mazas ni palos). */
export function cutsHeads(kind: ItemKind): boolean {
  if (kind === 'bokuto') return false;
  return kind === 'dagger' || weaponByKind(kind)?.skill === 'swordsmanship';
}

export interface WantedBandit {
  readonly name: string;
  readonly kind: CreatureKind;
  /** Lo que se paga por su cabeza. */
  readonly price: number;
  /** Cuánto más aguanta que uno cualquiera de los suyos. */
  readonly toughness: number;
  /** Con quién anda. */
  readonly gang: readonly CreatureKind[];
  /** Por qué lo buscan (se lee en el tablón). */
  readonly crime: string;
}

/** Cuántos bandidos buscados hay a la vez, y cuánto tarda en aparecer otro. */
export const WANTED_AT_ONCE = 4;
export const NEXT_BANDIT_MS = 5 * 60 * 1000;

export const WANTED_BANDITS: readonly WantedBandit[] = [
  {
    name: 'Nicanor Dedos Largos',
    kind: 'brigand',
    price: 600,
    toughness: 1.5,
    gang: [],
    crime: 'Le robó la limosna a una capilla. Dos veces. La segunda volvió por el cepillo.',
  },
  {
    name: 'La Tuerta Ramona',
    kind: 'brigand',
    price: 750,
    toughness: 1.8,
    gang: ['brigand'],
    crime: 'Cobra peaje en un camino que no es suyo. El que no paga, sigue descalzo.',
  },
  {
    name: 'Gundemaro el Manco',
    kind: 'barbarian',
    price: 900,
    toughness: 1.6,
    gang: ['brigand'],
    crime: 'Quemó una granja porque el perro le ladró. El perro está bien; la granja, no.',
  },
  {
    name: 'Casilda Tres Dagas',
    kind: 'brigand',
    price: 1000,
    toughness: 2.2,
    gang: ['brigand', 'brigand'],
    crime: 'Asaltó la caravana de la sal y dejó a los carreteros atados una noche de helada.',
  },
  {
    name: 'El Zurdo Baltasar',
    kind: 'pirate',
    price: 1100,
    toughness: 1.8,
    gang: ['pirate'],
    crime: 'Vendió a su propia tripulación por un barril de vino. Ni siquiera era bueno.',
  },
  {
    name: 'Hermenegildo Matafuegos',
    kind: 'barbarian',
    price: 1300,
    toughness: 1.9,
    gang: ['brigand', 'brigand'],
    crime: 'Apagó el faro a propósito y esperó en la playa. Esa noche se perdieron dos barcos.',
  },
  {
    name: 'Petra Cuervo Negro',
    kind: 'brigand',
    price: 1500,
    toughness: 2.8,
    gang: ['brigand', 'brigand', 'brigand'],
    crime: 'Jefa de la banda del Cuervo. Firma cada asalto con una pluma negra.',
  },
  {
    name: 'El Capitán Osorio',
    kind: 'corsair',
    price: 1800,
    toughness: 1.7,
    gang: ['pirate', 'pirate'],
    crime: 'Fue de la guardia. Una noche abrió la puerta desde adentro y se llevó la caja.',
  },
  {
    name: 'Ulfrido Rompehuesos',
    kind: 'barbarian',
    price: 2100,
    toughness: 2.6,
    gang: ['barbarian', 'brigand'],
    crime: 'Mató a tres hombres en una taberna por una silla. Después no se sentó.',
  },
  {
    name: 'Doña Severa Malaparte',
    kind: 'brigand',
    price: 2500,
    toughness: 4.2,
    gang: ['corsair', 'brigand', 'brigand'],
    crime: 'Maneja media docena de bandas y cena con jueces. Nadie declaró nunca contra ella.',
  },
];

/** Dónde se esconden (se usan los que hay en el mapa), además de las encrucijadas. */
export const BANDIT_HAUNTS: readonly string[] = [
  'Guarida de Bandoleros',
  'Campamento Bárbaro',
  'Cala de los Piratas',
  'Granja Quemada',
  'Torre Hueca',
  'Ruinas del Sol',
  'Paso del Cuervo',
  'Capilla Olvidada',
];

/** Alguien por quien se ofrece recompensa, como se ve en el tablón. */
export interface WantedPoster {
  readonly name: string;
  readonly price: number;
  /** Su estampa, si se sabe cómo es. */
  readonly kind?: CreatureKind;
  readonly crime: string;
  /** Por dónde anda («Torre Hueca queda hacia el norte de Roca Alta, lejos.»). */
  readonly where?: string;
  /** Con cuánta gente anda (`camp`: con la del campamento donde se esconde). */
  readonly gang?: number | 'camp';
}
