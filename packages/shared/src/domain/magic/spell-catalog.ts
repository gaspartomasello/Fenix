import type { BaseItemKind } from '../items/item-catalog';
import type { CreatureKind } from '../creatures/creature-catalog';
import type { AttributeKey } from './effects';

export const SPELL_KEYS = [
  // Primer círculo
  'clumsy',
  'create-food',
  'feeblemind',
  'heal',
  'magic-arrow',
  'light',
  'weaken',
  'reactive-armor',
  // Segundo círculo
  'agility',
  'cunning',
  'cure',
  'harm',
  'protection',
  'strength',
  'magic-trap',
  'magic-untrap',
  // Tercer círculo
  'bless',
  'fireball',
  'poison',
  'teleport',
  'wall-of-stone',
  'magic-lock',
  'telekinesis',
  'unlock',
  // Cuarto círculo
  'curse',
  'greater-heal',
  'lightning',
  'mana-drain',
  'recall',
  'arch-cure',
  'arch-protection',
  'fire-field',
  // Quinto círculo
  'mind-blast',
  'paralyze',
  'poison-field',
  'blade-spirits',
  'dispel-field',
  'incognito',
  'magic-reflection',
  'summon-creature',
  // Sexto círculo
  'energy-bolt',
  'explosion',
  'mark',
  'invisibility',
  'reveal',
  'mass-curse',
  'paralyze-field',
  'dispel',
  // Séptimo círculo
  'flamestrike',
  'mana-vampire',
  'gate-travel',
  'chain-lightning',
  'meteor-swarm',
  'energy-field',
  'mass-dispel',
  'polymorph',
  // Octavo círculo
  'earthquake',
  'energy-vortex',
  'resurrection',
  'air-elemental',
  'earth-elemental',
  'fire-elemental',
  'water-elemental',
  'summon-daemon',
] as const;
export type SpellKey = (typeof SPELL_KEYS)[number];

export const SPELL_CIRCLES = [1, 2, 3, 4, 5, 6, 7, 8] as const;
export type SpellCircle = (typeof SPELL_CIRCLES)[number];

/** Muros y campos mágicos: cada uno deja un objeto fijo en el suelo por un rato. */
export const FIELD_KINDS = ['stone', 'fire', 'poison', 'paralyze', 'energy'] as const;
export type FieldKind = (typeof FIELD_KINDS)[number];

/** Cuánto dura cada campo, y si cierra el paso (piedra y energía) o hace algo al pisarlo. */
export const FIELDS: Readonly<
  Record<
    FieldKind,
    { readonly item: BaseItemKind; readonly durationMs: number; readonly barrier: boolean }
  >
> = {
  stone: { item: 'field-stone', durationMs: 10_000, barrier: true },
  fire: { item: 'field-fire', durationMs: 15_000, barrier: false },
  poison: { item: 'field-poison', durationMs: 15_000, barrier: false },
  paralyze: { item: 'field-paralyze', durationMs: 12_000, barrier: false },
  energy: { item: 'field-energy', durationMs: 20_000, barrier: true },
};
/** Largo de un muro o campo, en tiles. */
export const FIELD_LENGTH = 5;
/** Daño de una trampa mágica al abrir el cofre. */
export const TRAP_DAMAGE: readonly [number, number] = [10, 22];

export const CIRCLE_NAMES: Readonly<Record<SpellCircle, string>> = {
  1: 'Primer círculo',
  2: 'Segundo círculo',
  3: 'Tercer círculo',
  4: 'Cuarto círculo',
  5: 'Quinto círculo',
  6: 'Sexto círculo',
  7: 'Séptimo círculo',
  8: 'Octavo círculo',
};

/** Maná y Magia mínima (en décimas) de cada círculo. */
const CIRCLE_MANA: Readonly<Record<SpellCircle, number>> = {
  1: 4,
  2: 6,
  3: 9,
  4: 11,
  5: 14,
  6: 20,
  7: 40,
  8: 50,
};
const CIRCLE_MIN_SKILL: Readonly<Record<SpellCircle, number>> = {
  1: 0,
  2: 100,
  3: 250,
  4: 400,
  5: 550,
  6: 650,
  7: 750,
  8: 850,
};

/**
 * A quién se lanza: a uno mismo, a otro para ayudarlo (o a uno mismo), a
 * otro para dañarlo, a un lugar del suelo o a una runa de la mochila (viajes).
 */
export type SpellTarget = 'self' | 'beneficial' | 'harmful' | 'location' | 'rune';

/** Qué hace el hechizo al salir. */
export type SpellEffect =
  | { readonly kind: 'damage'; readonly power: readonly [number, number] }
  | { readonly kind: 'heal'; readonly power: readonly [number, number] }
  /** Sube (signo +1) o baja (−1) atributos por un tiempo. */
  | {
      readonly kind: 'attribute';
      readonly attributes: readonly AttributeKey[];
      readonly sign: 1 | -1;
    }
  | { readonly kind: 'cure' }
  | { readonly kind: 'poison' }
  | { readonly kind: 'paralyze' }
  | { readonly kind: 'teleport' }
  | { readonly kind: 'create-food' }
  /** Quita maná; con `steal`, el lanzador se queda con lo que quita. */
  | {
      readonly kind: 'mana-drain';
      readonly power: readonly [number, number];
      readonly steal: boolean;
    }
  | { readonly kind: 'protection' }
  | { readonly kind: 'night-sight' }
  /** Viajes con runas: grabar el lugar, ir hasta él o abrir un portal para todos. */
  /** Esconde al objetivo un rato (como Esconderse). */
  | { readonly kind: 'invisibility' }
  /** Descubre a los escondidos alrededor de un lugar. */
  | { readonly kind: 'reveal' }
  | { readonly kind: 'mark' }
  | { readonly kind: 'recall' }
  | { readonly kind: 'gate' }
  /** Daña a todos los que estén cerca del lanzador (menos a él y a su grupo). */
  | {
      readonly kind: 'area-damage';
      readonly power: readonly [number, number];
      readonly radius: number;
    }
  /** Levanta una pared de 5 tiles frente al lanzador (de piedra, fuego, veneno, parálisis o energía). */
  | { readonly kind: 'field'; readonly field: FieldKind }
  /** Cura el veneno (o protege) a los aliados alrededor del lanzador. */
  | { readonly kind: 'area-cure'; readonly radius: number }
  | { readonly kind: 'area-protection'; readonly radius: number }
  /** Daña al objetivo y a los que están a su alrededor (cadena de rayos, meteoritos). */
  | {
      readonly kind: 'burst';
      readonly power: readonly [number, number];
      readonly radius: number;
    }
  /** Maldice al objetivo y a los que están a su alrededor. */
  | { readonly kind: 'burst-curse'; readonly radius: number }
  /** Pone (o saca) una trampa en un cofre del mundo. */
  | { readonly kind: 'trap'; readonly armed: boolean }
  /** Devuelve la vida a un fantasma. */
  | { readonly kind: 'resurrect' }
  /**
   * Invoca una criatura que pelea para el lanzador por un tiempo. Con
   * `choices`, sale una al azar de esas (Invocar criatura).
   */
  | {
      readonly kind: 'summon';
      readonly creature: CreatureKind;
      readonly choices?: readonly CreatureKind[];
    }
  /** Absorbe parte de los golpes cuerpo a cuerpo y se la devuelve a quien pega. */
  | { readonly kind: 'reactive-armor' }
  /** Devuelve el próximo hechizo dañino a quien lo lanzó. */
  | { readonly kind: 'magic-reflection' }
  /** Cierra con magia (o abre) la cerradura de un cofre o mueble. */
  | { readonly kind: 'lock'; readonly locked: boolean }
  /** Mueve desde lejos: abre o cierra una puerta, o hace saltar la trampa de un mueble. */
  | { readonly kind: 'telekinesis' }
  /** Deshace un tile de un muro o campo mágico. */
  | { readonly kind: 'dispel-field' }
  /** Hace desaparecer a una criatura invocada (o a todas las de alrededor del lugar). */
  | { readonly kind: 'dispel' }
  | { readonly kind: 'mass-dispel'; readonly radius: number }
  /** Otra cara y otro nombre por un rato: nadie sabe quién es. */
  | { readonly kind: 'incognito' }
  /** Toma la forma de un animal o una criatura por un rato. */
  | { readonly kind: 'polymorph' };

export interface Reagent {
  readonly kind: BaseItemKind;
  readonly amount: number;
}

export interface SpellDefinition {
  readonly key: SpellKey;
  readonly name: string;
  readonly circle: SpellCircle;
  /** Palabras que dice el personaje al lanzarlo (inventadas para Fenix). */
  readonly words: string;
  readonly mana: number;
  readonly reagents: readonly Reagent[];
  /** Magia mínima (en décimas) para poder intentarlo. */
  readonly minSkill: number;
  readonly target: SpellTarget;
  readonly castMs: number;
  readonly effect: SpellEffect;
  readonly description: string;
  /**
   * Hechizos que tardan en caer después de lanzados (la Explosión, como en
   * Fénix): el maná se gasta al lanzar y el efecto llega `delayMs` después. Mientras
   * tanto se puede lanzar otro, y con buena mano caen los dos juntos.
   */
  readonly delayMs?: number;
}

type ReagentKey = 'BP' | 'BM' | 'GA' | 'GI' | 'MR' | 'NS' | 'SS' | 'SA';
const REAGENT: Readonly<Record<ReagentKey, BaseItemKind>> = {
  BP: 'black-pearl',
  BM: 'blood-moss',
  GA: 'garlic',
  GI: 'ginseng',
  MR: 'mandrake-root',
  NS: 'nightshade',
  SS: 'spiders-silk',
  SA: 'sulfurous-ash',
};

/**
 * Cuánto tarda en estallar la Explosión después de lanzada: un poco más que
 * lo que tarda en lanzarse la Columna de fuego (2,25 s), así lanzándola
 * enseguida caen las dos juntas.
 */
export const EXPLOSION_DELAY_MS = 2500;

function spell(
  key: SpellKey,
  circle: SpellCircle,
  name: string,
  words: string,
  reagents: readonly ReagentKey[],
  target: SpellTarget,
  effect: SpellEffect,
  description: string,
  extra: Pick<SpellDefinition, 'delayMs'> = {},
): SpellDefinition {
  return {
    ...extra,
    key,
    name,
    circle,
    words,
    mana: CIRCLE_MANA[circle],
    reagents: reagents.map((r) => ({ kind: REAGENT[r], amount: 1 })),
    minSkill: CIRCLE_MIN_SKILL[circle],
    target,
    castMs: 500 + 250 * circle,
    effect,
    description,
  };
}

/** Animales que puede traer Invocar criatura. */
export const SUMMONED_BEASTS: readonly CreatureKind[] = [
  'wolf',
  'brown-bear',
  'gorilla',
  'giant-spider',
  'cougar',
  'alligator',
];

/**
 * Formas que se pueden tomar con Transformación. Hecho caballo, se corre
 * como montado.
 */
export const POLYMORPH_FORMS = [
  'horse-chestnut',
  'wolf',
  'panther',
  'gorilla',
  'black-bear',
  'grizzly',
  'polar-bear',
  'orc',
  'lizardman',
  'troll',
  'skeleton',
] as const satisfies readonly CreatureKind[];
export type PolymorphForm = (typeof POLYMORPH_FORMS)[number];

export function isPolymorphForm(value: unknown): value is PolymorphForm {
  return typeof value === 'string' && (POLYMORPH_FORMS as readonly string[]).includes(value);
}

/** Probabilidad de que Disipar haga desaparecer una invocación: 30 % sin práctica, segura con la Magia al máximo. */
export function dispelChance(magery: number): number {
  return Math.max(0.3, Math.min(1, 0.3 + (magery / 1000) * 0.7));
}

/** Cuánto daño absorbe la Armadura reactiva antes de gastarse: de 10 a 30 según la Magia. */
export function reactiveArmorPool(magery: number): number {
  return 10 + Math.floor(magery / 50);
}

/** Dificultad máxima de cerradura que abre Abrir cerradura (la de una ganzúa con la misma habilidad). */
export function unlockReach(magery: number): number {
  return Math.floor(magery * 0.8);
}

const ALL_ATTRIBUTES: readonly AttributeKey[] = ['strength', 'dexterity', 'intelligence'];

const LIST: readonly SpellDefinition[] = [
  spell(
    'clumsy',
    1,
    'Torpeza',
    'Manus Gravis',
    ['BM', 'NS'],
    'harmful',
    { kind: 'attribute', attributes: ['dexterity'], sign: -1 },
    'Baja la destreza del objetivo por un rato.',
  ),
  spell(
    'create-food',
    1,
    'Crear comida',
    'Panis Fiat',
    ['GA', 'GI', 'MR'],
    'self',
    { kind: 'create-food' },
    'Hace aparecer algo de comer en la mochila.',
  ),
  spell(
    'feeblemind',
    1,
    'Mente débil',
    'Mens Tenuis',
    ['GI', 'NS'],
    'harmful',
    { kind: 'attribute', attributes: ['intelligence'], sign: -1 },
    'Baja la inteligencia del objetivo por un rato.',
  ),
  spell(
    'heal',
    1,
    'Curar',
    'Sana Vulnus',
    ['GA', 'GI', 'SS'],
    'beneficial',
    { kind: 'heal', power: [5, 10] },
    'Cierra algunas heridas.',
  ),
  spell(
    'magic-arrow',
    1,
    'Flecha mágica',
    'Sagitta Arcana',
    ['SA'],
    'harmful',
    { kind: 'damage', power: [4, 8] },
    'Una flecha de fuego que nunca falla.',
  ),
  spell(
    'light',
    1,
    'Visión nocturna',
    'Lux Oculis',
    ['SA', 'SS'],
    'beneficial',
    { kind: 'night-sight' },
    'Permite ver en la oscuridad como si fuera de día.',
  ),
  spell(
    'weaken',
    1,
    'Debilitar',
    'Vis Minor',
    ['GA', 'NS'],
    'harmful',
    { kind: 'attribute', attributes: ['strength'], sign: -1 },
    'Baja la fuerza del objetivo por un rato.',
  ),
  spell(
    'reactive-armor',
    1,
    'Armadura reactiva',
    'Pellis Reddit',
    ['GA', 'SS', 'SA'],
    'self',
    { kind: 'reactive-armor' },
    'Una coraza que absorbe parte de los golpes y le devuelve el daño a quien te pega.',
  ),

  spell(
    'agility',
    2,
    'Agilidad',
    'Pedes Leves',
    ['BM', 'MR'],
    'beneficial',
    { kind: 'attribute', attributes: ['dexterity'], sign: 1 },
    'Sube la destreza por un rato.',
  ),
  spell(
    'cunning',
    2,
    'Astucia',
    'Mens Acuta',
    ['MR', 'NS'],
    'beneficial',
    { kind: 'attribute', attributes: ['intelligence'], sign: 1 },
    'Sube la inteligencia por un rato.',
  ),
  spell(
    'cure',
    2,
    'Purificar',
    'Venenum Exi',
    ['GA', 'GI'],
    'beneficial',
    { kind: 'cure' },
    'Saca el veneno del cuerpo.',
  ),
  spell(
    'harm',
    2,
    'Herir',
    'Dolor Subitus',
    ['NS', 'SS'],
    'harmful',
    { kind: 'damage', power: [6, 11] },
    'Abre una herida en el objetivo.',
  ),
  spell(
    'protection',
    2,
    'Protección',
    'Scutum Animae',
    ['GA', 'GI', 'SA'],
    'self',
    { kind: 'protection' },
    'Endurece la piel: más defensa y los golpes no cortan tus hechizos.',
  ),
  spell(
    'strength',
    2,
    'Fuerza',
    'Vis Maior',
    ['MR', 'NS'],
    'beneficial',
    { kind: 'attribute', attributes: ['strength'], sign: 1 },
    'Sube la fuerza por un rato.',
  ),

  spell(
    'bless',
    3,
    'Bendición',
    'Benedictio Tota',
    ['GA', 'MR'],
    'beneficial',
    { kind: 'attribute', attributes: ALL_ATTRIBUTES, sign: 1 },
    'Sube fuerza, destreza e inteligencia por un rato.',
  ),
  spell(
    'fireball',
    3,
    'Bola de fuego',
    'Ignis Globus',
    ['BP'],
    'harmful',
    { kind: 'damage', power: [9, 16] },
    'Una bola de fuego contra el objetivo.',
  ),
  spell(
    'poison',
    3,
    'Envenenar',
    'Venenum Intra',
    ['NS'],
    'harmful',
    { kind: 'poison' },
    'Envenena al objetivo: pierde vida de a poco hasta curarse.',
  ),
  spell(
    'teleport',
    3,
    'Teletransporte',
    'Salto Locus',
    ['BM', 'MR'],
    'location',
    { kind: 'teleport' },
    'Te lleva al instante a un lugar cercano que puedas ver.',
  ),
  spell(
    'magic-lock',
    3,
    'Cerradura mágica',
    'Sera Clausa',
    ['BM', 'GA', 'SA'],
    'location',
    { kind: 'lock', locked: true },
    'Cierra con magia un cofre o mueble: solo se abre con Abrir cerradura o una ganzúa.',
  ),
  spell(
    'telekinesis',
    3,
    'Telequinesis',
    'Manus Longa',
    ['BM', 'MR'],
    'location',
    { kind: 'telekinesis' },
    'Mueve cosas desde lejos: abre o cierra una puerta, o hace saltar la trampa de un cofre sin acercarte.',
  ),
  spell(
    'unlock',
    3,
    'Abrir cerradura',
    'Sera Aperta',
    ['BM', 'SA'],
    'location',
    { kind: 'lock', locked: false },
    'Abre la cerradura de un cofre, si no es demasiado difícil para tu Magia.',
  ),

  spell(
    'curse',
    4,
    'Maldición',
    'Maledictio Tota',
    ['GA', 'NS', 'SA'],
    'harmful',
    { kind: 'attribute', attributes: ALL_ATTRIBUTES, sign: -1 },
    'Baja fuerza, destreza e inteligencia del objetivo.',
  ),
  spell(
    'greater-heal',
    4,
    'Gran curación',
    'Sana Maior',
    ['GA', 'GI', 'MR', 'SS'],
    'beneficial',
    { kind: 'heal', power: [20, 30] },
    'Cierra muchas heridas de golpe.',
  ),
  spell(
    'lightning',
    4,
    'Relámpago',
    'Fulmen Cadat',
    ['MR', 'SA'],
    'harmful',
    { kind: 'damage', power: [12, 20] },
    'Un rayo cae del cielo sobre el objetivo.',
  ),
  spell(
    'mana-drain',
    4,
    'Drenar maná',
    'Mana Fluat',
    ['BP', 'MR', 'SS'],
    'harmful',
    { kind: 'mana-drain', power: [10, 20], steal: false },
    'Le quita maná al objetivo.',
  ),
  spell(
    'recall',
    4,
    'Recordar',
    'Via Memor',
    ['BP', 'BM', 'MR'],
    'rune',
    { kind: 'recall' },
    'Te lleva al lugar grabado en una runa marcada.',
  ),

  spell(
    'mind-blast',
    5,
    'Golpe mental',
    'Mens Frangitur',
    ['BP', 'MR', 'NS', 'SA'],
    'harmful',
    { kind: 'damage', power: [16, 24] },
    'Un golpe directo a la mente del objetivo.',
  ),
  spell(
    'paralyze',
    5,
    'Parálisis',
    'Corpus Sistat',
    ['GA', 'MR', 'SS'],
    'harmful',
    { kind: 'paralyze' },
    'El objetivo queda inmóvil hasta que pase el efecto o lo golpeen.',
  ),
  spell(
    'blade-spirits',
    5,
    'Espíritu de espadas',
    'Lamina Saltat',
    ['BP', 'MR', 'NS'],
    'location',
    { kind: 'summon', creature: 'blade-spirits' },
    'Un remolino de hojas filosas que corta a todo enemigo cercano.',
  ),
  spell(
    'dispel-field',
    5,
    'Disipar campo',
    'Murus Cadat',
    ['BP', 'GA', 'SS', 'SA'],
    'location',
    { kind: 'dispel-field' },
    'Deshace un tramo de un muro o campo mágico.',
  ),
  spell(
    'incognito',
    5,
    'Incógnito',
    'Facies Aliena',
    ['BM', 'GA', 'NS'],
    'self',
    { kind: 'incognito' },
    'Te cambia la cara, el pelo y el nombre por un rato: nadie sabe quién sos.',
  ),
  spell(
    'magic-reflection',
    5,
    'Reflejo mágico',
    'Speculum Animae',
    ['GA', 'MR', 'SS'],
    'self',
    { kind: 'magic-reflection' },
    'El próximo hechizo dañino que te lancen vuelve contra quien lo lanzó.',
  ),
  spell(
    'summon-creature',
    5,
    'Invocar criatura',
    'Bestia Veni',
    ['BM', 'MR', 'SS'],
    'location',
    { kind: 'summon', creature: 'wolf', choices: SUMMONED_BEASTS },
    'Llama a un animal salvaje que pelea a tu lado un rato.',
  ),

  spell(
    'energy-bolt',
    6,
    'Rayo de energía',
    'Fulgur Purum',
    ['BP', 'NS'],
    'harmful',
    { kind: 'damage', power: [22, 32] },
    'Un rayo de energía pura.',
  ),
  spell(
    'explosion',
    6,
    'Explosión',
    'Ignis Rumpit',
    ['BM', 'MR'],
    'harmful',
    { kind: 'damage', power: [24, 34] },
    'El aire estalla alrededor del objetivo, un momento después de lanzarlo.',
    { delayMs: EXPLOSION_DELAY_MS },
  ),
  spell(
    'mark',
    6,
    'Marcar',
    'Signum Loci',
    ['BP', 'BM', 'MR'],
    'rune',
    { kind: 'mark' },
    'Graba en una runa el lugar donde estás, para volver con Recordar o Portal.',
  ),
  spell(
    'invisibility',
    6,
    'Invisibilidad',
    'Velum Umbrae',
    ['BM', 'NS'],
    'beneficial',
    { kind: 'invisibility' },
    'Esconde a alguien (o a vos) un rato: nadie lo ve hasta que ataca, lanza o habla.',
  ),
  spell(
    'reveal',
    6,
    'Revelar',
    'Lux Veri',
    ['BM', 'SA'],
    'location',
    { kind: 'reveal' },
    'Descubre a los que están escondidos alrededor del lugar que elijas.',
  ),
  spell(
    'dispel',
    6,
    'Disipar',
    'Vinculum Solvo',
    ['GA', 'MR', 'SA'],
    'harmful',
    { kind: 'dispel' },
    'Hace desaparecer a una criatura invocada.',
  ),

  spell(
    'flamestrike',
    7,
    'Columna de fuego',
    'Columna Flammae',
    ['SS', 'SA'],
    'harmful',
    { kind: 'damage', power: [32, 44] },
    'Una columna de fuego envuelve al objetivo.',
  ),
  spell(
    'mana-vampire',
    7,
    'Vampiro de maná',
    'Mana Bibo',
    ['BM', 'BP', 'MR', 'SS'],
    'harmful',
    { kind: 'mana-drain', power: [20, 40], steal: true },
    'Le roba maná al objetivo y te lo quedás.',
  ),
  spell(
    'gate-travel',
    7,
    'Portal',
    'Porta Viae',
    ['BP', 'MR', 'SA'],
    'rune',
    { kind: 'gate' },
    'Abre un portal al lugar de una runa marcada: cualquiera puede cruzarlo, un rato.',
  ),
  spell(
    'mass-dispel',
    7,
    'Disipar en grupo',
    'Vincula Omnia Solvo',
    ['BP', 'GA', 'MR', 'SA'],
    'location',
    { kind: 'mass-dispel', radius: 6 },
    'Hace desaparecer a las criaturas invocadas alrededor del lugar que elijas.',
  ),
  spell(
    'polymorph',
    7,
    'Transformación',
    'Forma Mutat',
    ['BM', 'MR', 'SS'],
    'self',
    { kind: 'polymorph' },
    'Tomás la forma de un animal o una criatura por un rato.',
  ),

  spell(
    'magic-trap',
    2,
    'Trampa mágica',
    'Ignis Clausa',
    ['GA', 'SS', 'SA'],
    'location',
    { kind: 'trap', armed: true },
    'Pone una trampa en un cofre o mueble: estalla en la cara del próximo que lo abra.',
  ),
  spell(
    'magic-untrap',
    2,
    'Desarmar trampa',
    'Clausa Solvo',
    ['BM', 'SA'],
    'location',
    { kind: 'trap', armed: false },
    'Desarma la trampa mágica de un cofre o mueble.',
  ),
  spell(
    'wall-of-stone',
    3,
    'Muro de piedra',
    'Saxum Murus',
    ['BM', 'GA'],
    'location',
    { kind: 'field', field: 'stone' },
    'Levanta un muro de piedra de cinco pasos: nadie lo cruza hasta que se desmorona.',
  ),
  spell(
    'arch-cure',
    4,
    'Curación en grupo',
    'Purgo Omnes',
    ['GA', 'GI', 'MR'],
    'self',
    { kind: 'area-cure', radius: 3 },
    'Saca el veneno a vos y a tus aliados cercanos (tu grupo, tus criaturas).',
  ),
  spell(
    'arch-protection',
    4,
    'Protección en grupo',
    'Scutum Omnes',
    ['GA', 'GI', 'MR', 'SA'],
    'self',
    { kind: 'area-protection', radius: 3 },
    'Protege con una coraza mágica a vos y a tus aliados cercanos.',
  ),
  spell(
    'fire-field',
    4,
    'Campo de fuego',
    'Ignis Murus',
    ['BP', 'SS', 'SA'],
    'location',
    { kind: 'field', field: 'fire' },
    'Levanta una pared de llamas: quema a quien la pise o se quede adentro.',
  ),
  spell(
    'poison-field',
    5,
    'Campo venenoso',
    'Venenum Murus',
    ['BP', 'NS', 'SS'],
    'location',
    { kind: 'field', field: 'poison' },
    'Levanta una pared de vapores verdes: envenena a quien la cruce.',
  ),
  spell(
    'mass-curse',
    6,
    'Maldición en grupo',
    'Maledictio Omnes',
    ['GA', 'MR', 'NS', 'SA'],
    'harmful',
    { kind: 'burst-curse', radius: 3 },
    'Debilita al objetivo y a todos los que estén a su alrededor.',
  ),
  spell(
    'paralyze-field',
    6,
    'Campo paralizante',
    'Glacies Murus',
    ['BP', 'GI', 'SS'],
    'location',
    { kind: 'field', field: 'paralyze' },
    'Levanta una pared de luz helada: deja quieto a quien la pise.',
  ),
  spell(
    'chain-lightning',
    7,
    'Cadena de rayos',
    'Fulgur Catena',
    ['BP', 'BM', 'MR', 'SA'],
    'harmful',
    { kind: 'burst', power: [18, 28], radius: 2 },
    'Un rayo cae sobre el objetivo y salta a los que están a su lado.',
  ),
  spell(
    'meteor-swarm',
    7,
    'Lluvia de meteoritos',
    'Saxa Caelo',
    ['BM', 'MR', 'SA', 'SS'],
    'harmful',
    { kind: 'burst', power: [16, 26], radius: 3 },
    'Una lluvia de piedras encendidas cae sobre el objetivo y todo lo que lo rodea.',
  ),
  spell(
    'energy-field',
    7,
    'Campo de energía',
    'Vis Murus',
    ['BP', 'MR', 'SS', 'SA'],
    'location',
    { kind: 'field', field: 'energy' },
    'Levanta una pared de energía que nada puede cruzar, más duradera que la de piedra.',
  ),
  spell(
    'earthquake',
    8,
    'Terremoto',
    'Terra Tremat',
    ['BM', 'GI', 'MR', 'SA'],
    'self',
    { kind: 'area-damage', power: [16, 30], radius: 6 },
    'La tierra se sacude y daña a todos los que estén cerca (menos a tu grupo).',
  ),
  spell(
    'energy-vortex',
    8,
    'Vórtice de energía',
    'Vortex Surgat',
    ['BP', 'BM', 'MR', 'NS'],
    'location',
    { kind: 'summon', creature: 'energy-vortex' },
    'Un remolino de energía que ataca a tus enemigos.',
  ),
  spell(
    'resurrection',
    8,
    'Resurrección',
    'Vita Redeat',
    ['BM', 'GA', 'GI'],
    'beneficial',
    { kind: 'resurrect' },
    'Le devuelve la vida a un fantasma.',
  ),
  spell(
    'air-elemental',
    8,
    'Elemental de aire',
    'Aer Surgat',
    ['BM', 'MR', 'SS'],
    'location',
    { kind: 'summon', creature: 'air-elemental' },
    'Invoca un elemental de aire, rápido y difícil de golpear.',
  ),
  spell(
    'earth-elemental',
    8,
    'Elemental de tierra',
    'Terra Surgat',
    ['BM', 'MR', 'SS'],
    'location',
    { kind: 'summon', creature: 'earth-elemental' },
    'Invoca un elemental de tierra, lento pero muy resistente.',
  ),
  spell(
    'fire-elemental',
    8,
    'Elemental de fuego',
    'Ignis Surgat',
    ['BM', 'MR', 'SS', 'SA'],
    'location',
    { kind: 'summon', creature: 'fire-elemental' },
    'Invoca un elemental de fuego que quema a tus enemigos.',
  ),
  spell(
    'water-elemental',
    8,
    'Elemental de agua',
    'Aqua Surgat',
    ['BM', 'MR', 'SS'],
    'location',
    { kind: 'summon', creature: 'water-elemental' },
    'Invoca un elemental de agua.',
  ),
  spell(
    'summon-daemon',
    8,
    'Invocar demonio',
    'Daemon Surgat',
    ['BM', 'MR', 'SS', 'SA'],
    'location',
    { kind: 'summon', creature: 'daemon' },
    'Invoca un demonio, la criatura más poderosa que se puede llamar.',
  ),
];

export const SPELLS: Readonly<Record<SpellKey, SpellDefinition>> = Object.fromEntries(
  LIST.map((s) => [s.key, s]),
) as Record<SpellKey, SpellDefinition>;

export function spellsOfCircle(circle: SpellCircle): SpellDefinition[] {
  return LIST.filter((s) => s.circle === circle);
}

/** Cuánto queda abierto un portal. */
export const GATE_DURATION_MS = 30_000;

/** Distancia máxima para lanzar un hechizo a otro o a un lugar. */
export const SPELL_RANGE = 10;

export function isSpellKey(value: unknown): value is SpellKey {
  return typeof value === 'string' && (SPELL_KEYS as readonly string[]).includes(value);
}

/** Probabilidad de que salga bien: 50 % en el mínimo, 100 % con 20 puntos más de Magia. */
export function spellSuccessChance(spell: SpellDefinition, magery: number): number {
  return Math.max(0.05, Math.min(1, 0.5 + (magery - spell.minSkill) / 400));
}

/** Potencia final (daño, curación o maná): la base más un punto cada 10 de Magia. */
export function rollSpellPower(
  spell: SpellDefinition,
  magery: number,
  random: () => number,
): number {
  const effect = spell.effect;
  if (
    effect.kind !== 'damage' &&
    effect.kind !== 'heal' &&
    effect.kind !== 'mana-drain' &&
    effect.kind !== 'area-damage' &&
    effect.kind !== 'burst'
  )
    return 0;
  const [min, max] = effect.power;
  return min + Math.floor(random() * (max - min + 1)) + Math.floor(magery / 100);
}

/**
 * Multiplicador de daño de los hechizos por Evaluar inteligencia (el
 * "Tácticas" del mago en Fénix): ×1 sin práctica, ×1,5 con la habilidad al máximo.
 */
export function spellDamageBonus(evaluatingIntelligence: number): number {
  return 1 + evaluatingIntelligence / 2000;
}

/**
 * Probabilidad de que la Resistencia mágica del objetivo aguante el hechizo
 * (reduce a la mitad el daño o la duración): sube con la habilidad y baja
 * con el círculo. Como mucho, 70 %.
 */
export function resistChance(magicResist: number, circle: SpellCircle): number {
  return Math.max(0, Math.min(0.7, (magicResist - circle * 50) / 1000));
}

/**
 * Cuánto de un hechizo para la armadura, como en Sphere (sin `MAGICF_IGNOREAR`):
 * entre la mitad y el total de un 7 a 35 % de la defensa, y la magia la atraviesa
 * a medias. Una armadura pesada frena 2 o 3 puntos de cada hechizo.
 */
export function magicAbsorb(armor: number, random: () => number): number {
  const most = Math.floor((armor * (7 + Math.floor(random() * 29))) / 100);
  const least = Math.floor(most / 2);
  return Math.floor((least + Math.floor(random() * (most - least + 1))) / 2);
}

/** Cuántas criaturas invocadas puede tener alguien a la vez. */
export const MAX_SUMMONS = 2;

/** Cuánto dura una invocación: de 1 a 3 minutos según la Magia. */
export function summonDurationMs(magery: number): number {
  return 60_000 + magery * 120;
}
