import {
  CLOTH_HUES,
  DEFAULT_APPEARANCE,
  type Appearance,
} from '@fenix/shared/character/appearance';
import { VENDORS, type NpcRole } from '@fenix/shared/economy/vendors';
import { Direction } from '@fenix/shared/geometry/direction';
import type { Position } from '@fenix/shared/geometry/position';
import type { EntityId, EquipmentLook } from '@fenix/shared/protocol/messages';
import { Combatant } from '../combat/combatant';
import type { Mobile } from '../mobile';

/** Cómo se ve cada personaje del pueblo. */
const LOOKS: Readonly<Record<NpcRole, { appearance: Appearance; equipment: EquipmentLook }>> = {
  blacksmith: {
    appearance: {
      ...DEFAULT_APPEARANCE,
      clothHue: CLOTH_HUES[7] ?? DEFAULT_APPEARANCE.clothHue,
      facialHair: 'beard',
    },
    equipment: { torso: 'leather-armor', rightHand: 'pickaxe', feet: 'boots' },
  },
  mage: {
    appearance: {
      ...DEFAULT_APPEARANCE,
      clothHue: CLOTH_HUES[4] ?? DEFAULT_APPEARANCE.clothHue,
      hairHue: 0xd9c27e,
      gender: 'female',
      hairStyle: 'long',
    },
    equipment: { cloak: 'cloak' },
  },
  innkeeper: {
    appearance: {
      ...DEFAULT_APPEARANCE,
      clothHue: CLOTH_HUES[6] ?? DEFAULT_APPEARANCE.clothHue,
      skinTone: 0xe0ac69,
      facialHair: 'mustache',
    },
    equipment: { legs: 'trousers' },
  },
  banker: {
    appearance: {
      ...DEFAULT_APPEARANCE,
      clothHue: CLOTH_HUES[1] ?? DEFAULT_APPEARANCE.clothHue,
      hairHue: 0x8a8a8a,
      gender: 'female',
      hairStyle: 'bun',
    },
    equipment: { feet: 'boots', legs: 'trousers' },
  },
  stablemaster: {
    appearance: {
      ...DEFAULT_APPEARANCE,
      clothHue: CLOTH_HUES[2] ?? DEFAULT_APPEARANCE.clothHue,
      skinTone: 0xc68642,
      hairStyle: 'short',
      facialHair: 'mustache',
    },
    equipment: { torso: 'leather-armor', legs: 'leather-leggings', feet: 'boots' },
  },
  woodcutter: {
    appearance: {
      ...DEFAULT_APPEARANCE,
      clothHue: CLOTH_HUES[3] ?? DEFAULT_APPEARANCE.clothHue,
      skinTone: 0xd8a070,
      hairHue: 0x6b3a1e,
      facialHair: 'beard',
    },
    equipment: { rightHand: 'axe', legs: 'trousers', feet: 'boots', head: 'leather-cap' },
  },
  carpenter: {
    appearance: {
      ...DEFAULT_APPEARANCE,
      clothHue: CLOTH_HUES[5] ?? DEFAULT_APPEARANCE.clothHue,
      hairHue: 0x9a8a70,
      facialHair: 'mustache',
    },
    equipment: { rightHand: 'saw', legs: 'trousers', feet: 'boots' },
  },
  shipwright: {
    appearance: {
      ...DEFAULT_APPEARANCE,
      clothHue: 0x2f4f6f,
      hairHue: 0x3a2a1a,
      facialHair: 'beard',
    },
    equipment: { rightHand: 'smith-hammer', head: 'bandana', legs: 'trousers', feet: 'boots' },
  },
  provisioner: {
    appearance: {
      ...DEFAULT_APPEARANCE,
      clothHue: CLOTH_HUES[3] ?? DEFAULT_APPEARANCE.clothHue,
      gender: 'female',
      hairStyle: 'ponytail',
      hairHue: 0x8a4a22,
    },
    equipment: { legs: 'trousers', feet: 'boots', leftHand: 'lantern' },
  },
  tailor: {
    appearance: {
      ...DEFAULT_APPEARANCE,
      clothHue: CLOTH_HUES[4] ?? DEFAULT_APPEARANCE.clothHue,
      gender: 'female',
      hairStyle: 'bun',
      hairHue: 0x2b1d0e,
    },
    equipment: { torso: 'dress', feet: 'shoes', head: 'feathered-hat' },
  },
  alchemist: {
    appearance: {
      ...DEFAULT_APPEARANCE,
      clothHue: CLOTH_HUES[2] ?? DEFAULT_APPEARANCE.clothHue,
      gender: 'female',
      hairStyle: 'ponytail',
      hairHue: 0x2b1d0e,
      skinTone: 0xc68642,
    },
    equipment: { feet: 'shoes' },
  },
  healer: {
    appearance: {
      ...DEFAULT_APPEARANCE,
      clothHue: 0xe8e2d0,
      gender: 'female',
      hairStyle: 'bun',
      hairHue: 0x8a8a8a,
    },
    equipment: { torso: 'robe', feet: 'sandals' },
  },
  bowyer: {
    appearance: {
      ...DEFAULT_APPEARANCE,
      clothHue: CLOTH_HUES[2] ?? DEFAULT_APPEARANCE.clothHue,
      hairHue: 0xa0522d,
      hairStyle: 'ponytail',
    },
    equipment: {
      torso: 'leather-armor',
      legs: 'leather-leggings',
      feet: 'boots',
      rightHand: 'bow',
    },
  },
  baker: {
    appearance: {
      ...DEFAULT_APPEARANCE,
      clothHue: 0xd8cfb8,
      gender: 'female',
      hairStyle: 'bun',
      hairHue: 0x6b3a1e,
      skinTone: 0xe0ac69,
    },
    equipment: { legs: 'skirt', feet: 'shoes' },
  },
  butcher: {
    appearance: {
      ...DEFAULT_APPEARANCE,
      clothHue: 0xd8cfb8,
      hairStyle: 'bald',
      facialHair: 'mustache',
      skinTone: 0xe0ac69,
    },
    equipment: { rightHand: 'dagger', legs: 'trousers', feet: 'boots' },
  },
  fisherman: {
    appearance: {
      ...DEFAULT_APPEARANCE,
      clothHue: CLOTH_HUES[5] ?? DEFAULT_APPEARANCE.clothHue,
      skinTone: 0xc68642,
      facialHair: 'beard',
      hairHue: 0x8a8a8a,
    },
    equipment: {
      rightHand: 'fishing-pole',
      legs: 'short-pants',
      feet: 'sandals',
      head: 'straw-hat',
    },
  },
  jeweler: {
    appearance: {
      ...DEFAULT_APPEARANCE,
      clothHue: CLOTH_HUES[4] ?? DEFAULT_APPEARANCE.clothHue,
      hairHue: 0x2a1c14,
      facialHair: 'mustache',
    },
    equipment: { torso: 'doublet', legs: 'trousers', feet: 'shoes', head: 'feathered-hat' },
  },
  scribe: {
    appearance: {
      ...DEFAULT_APPEARANCE,
      clothHue: CLOTH_HUES[1] ?? DEFAULT_APPEARANCE.clothHue,
      hairHue: 0x8a8a8a,
      hairStyle: 'bald',
      facialHair: 'beard',
    },
    equipment: { torso: 'robe', feet: 'sandals', rightHand: 'scribe-pen' },
  },
  architect: {
    appearance: {
      ...DEFAULT_APPEARANCE,
      clothHue: CLOTH_HUES[2] ?? DEFAULT_APPEARANCE.clothHue,
      hairHue: 0x5a3a22,
      hairStyle: 'short',
      facialHair: 'goatee',
    },
    equipment: { torso: 'doublet', legs: 'trousers', feet: 'boots', rightHand: 'scribe-pen' },
  },
  farmer: {
    appearance: {
      ...DEFAULT_APPEARANCE,
      clothHue: CLOTH_HUES[3] ?? DEFAULT_APPEARANCE.clothHue,
      skinTone: 0xd8a070,
      facialHair: 'beard',
      hairHue: 0x6b3a1e,
    },
    equipment: { legs: 'trousers', feet: 'boots', head: 'straw-hat', rightHand: 'shovel' },
  },
  wanderer: { appearance: DEFAULT_APPEARANCE, equipment: { legs: 'trousers', feet: 'boots' } },
  beggar: {
    appearance: {
      ...DEFAULT_APPEARANCE,
      clothHue: 0x5a5046,
      hairHue: 0x8a8a8a,
      hairStyle: 'long',
      facialHair: 'beard',
    },
    equipment: { cloak: 'cloak' },
  },
  // Los vecinos cambian de aspecto (ver TOWNSFOLK); este es el de base.
  townsfolk: { appearance: DEFAULT_APPEARANCE, equipment: { legs: 'trousers' } },
  mercenary: {
    appearance: {
      ...DEFAULT_APPEARANCE,
      skinTone: 0xc68642,
      hairHue: 0x2b1d0e,
      hairStyle: 'short',
      facialHair: 'beard',
      clothHue: 0x5a2a2a,
    },
    equipment: {
      torso: 'studded-leather',
      legs: 'leather-leggings',
      feet: 'thigh-boots',
      cloak: 'cloak',
      rightHand: 'broadsword',
    },
  },
  captain: {
    appearance: {
      ...DEFAULT_APPEARANCE,
      hairHue: 0x8a8a8a,
      facialHair: 'beard',
      hairStyle: 'short',
    },
    equipment: {
      torso: 'plate-chest',
      legs: 'plate-legs',
      arms: 'plate-arms',
      hands: 'plate-gloves',
      cloak: 'cloak',
      rightHand: 'halberd',
      feet: 'boots',
    },
  },
  guard: {
    appearance: { ...DEFAULT_APPEARANCE, facialHair: 'mustache', hairStyle: 'short' },
    equipment: {
      torso: 'plate-chest',
      legs: 'plate-legs',
      head: 'plate-helm',
      neck: 'plate-gorget',
      arms: 'plate-arms',
      hands: 'plate-gloves',
      rightHand: 'spear',
      feet: 'boots',
    },
  },
};

/** Aspectos de los vecinos: cada uno sale de uno de estos, según su nombre. */
const TOWNSFOLK: readonly { appearance: Appearance; equipment: EquipmentLook }[] = [
  {
    appearance: {
      ...DEFAULT_APPEARANCE,
      clothHue: CLOTH_HUES[2] ?? DEFAULT_APPEARANCE.clothHue,
      gender: 'female',
      hairStyle: 'long',
      hairHue: 0x6b3a1e,
    },
    equipment: { legs: 'trousers', feet: 'boots' },
  },
  {
    appearance: {
      ...DEFAULT_APPEARANCE,
      clothHue: CLOTH_HUES[5] ?? DEFAULT_APPEARANCE.clothHue,
      skinTone: 0xc68642,
      facialHair: 'beard',
    },
    equipment: { legs: 'trousers', feet: 'boots' },
  },
  {
    appearance: {
      ...DEFAULT_APPEARANCE,
      clothHue: CLOTH_HUES[0] ?? DEFAULT_APPEARANCE.clothHue,
      gender: 'female',
      hairStyle: 'bun',
      hairHue: 0xd9c27e,
    },
    equipment: { legs: 'trousers', feet: 'boots' },
  },
  {
    appearance: {
      ...DEFAULT_APPEARANCE,
      clothHue: CLOTH_HUES[3] ?? DEFAULT_APPEARANCE.clothHue,
      hairHue: 0x2a1c14,
      hairStyle: 'short',
    },
    equipment: { legs: 'trousers', feet: 'boots', head: 'leather-cap' },
  },
  {
    appearance: {
      ...DEFAULT_APPEARANCE,
      clothHue: CLOTH_HUES[6] ?? DEFAULT_APPEARANCE.clothHue,
      skinTone: 0xe0ac69,
      hairHue: 0x8a8a8a,
    },
    equipment: { legs: 'trousers', feet: 'boots' },
  },
  {
    appearance: {
      ...DEFAULT_APPEARANCE,
      clothHue: CLOTH_HUES[1] ?? DEFAULT_APPEARANCE.clothHue,
      gender: 'female',
      hairStyle: 'ponytail',
      skinTone: 0x8d5524,
    },
    equipment: { legs: 'trousers', feet: 'boots' },
  },
];

/** Hasta dónde se aleja de su lugar al caminar (los que no comercian). */
const WANDER: Readonly<Partial<Record<NpcRole, number>>> = {
  townsfolk: 3,
  guard: 2,
  farmer: 2,
  beggar: 2,
  wanderer: 1,
};

/**
 * Personaje del pueblo: no pelea y atiende (o charla) a quien se acerca.
 * Los comerciantes se quedan en su puesto; los vecinos y los guardias
 * caminan cerca de su lugar (ver `TownLife`).
 */
export class Npc implements Mobile {
  readonly body = 'human' as const;
  readonly name: string;
  direction: Direction = Direction.South;
  readonly combat = new Combatant({ strength: 100, dexterity: 100, intelligence: 0 });
  readonly appearance: Appearance;
  readonly equipment: EquipmentLook;
  /** Donde vive: camina alrededor de acá. */
  readonly home: Position;
  /** Cuántos tiles se aleja al caminar (0: no camina). */
  readonly wander: number;
  /** Aviso de que cambió de lugar (el mundo lo reubica en su índice). */
  moved: (() => void) | null = null;
  /** Cuándo da el próximo paso. */
  nextMoveAt = 0;
  /** A dónde va caminando. */
  goal: Position | null = null;
  /** Le están hablando: se queda quieto mirando a quien le habla, hasta `until`. */
  attention: { playerId: EntityId; until: number } | null = null;
  private _position: Position;

  constructor(
    readonly id: EntityId,
    readonly role: NpcRole,
    position: Position,
    name?: string,
  ) {
    this.name = name ?? VENDORS[role].name;
    this.home = position;
    this._position = position;
    this.wander = WANDER[role] ?? 0;
    const look =
      role === 'townsfolk' || role === 'wanderer'
        ? (TOWNSFOLK[hashName(this.name) % TOWNSFOLK.length] ?? LOOKS[role])
        : LOOKS[role];
    this.appearance = look.appearance;
    this.equipment = look.equipment;
  }

  get position(): Position {
    return this._position;
  }

  set position(position: Position) {
    this._position = position;
    this.moved?.();
  }
}

function hashName(name: string): number {
  let h = 7;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h;
}
