import type { ShipRecord } from '../ships/ship';
import type { Position } from '@fenix/shared/geometry/position';
import type { BookText } from '@fenix/shared/items/books';
import type { EquipmentSlot } from '@fenix/shared/items/equipment';
import type { ItemKind } from '@fenix/shared/items/item-catalog';
import type {
  BackpackItemSnapshot,
  CorpseLook,
  EntityId,
  EquippedItemSnapshot,
  GroundItemSnapshot,
  RuneMark,
} from '@fenix/shared/protocol/messages';
import type { TreasureMark } from '@fenix/shared/treasure/treasure';

/** Dónde está un objeto: en el suelo, en una mochila, puesto o dentro de un cuerpo. */
export type ItemLocation =
  | { readonly type: 'ground'; readonly position: Position }
  | {
      readonly type: 'corpse';
      readonly corpseId: EntityId;
      /** Tile donde está el cuerpo. */
      readonly at: Position;
      /** Lugar en pixeles dentro de la ventana del cuerpo. */
      readonly position: Position;
      /** Lo llevaba puesto el muerto, en ese lugar del cuerpo (se ve en el cadáver). */
      readonly worn?: EquipmentSlot;
    }
  | { readonly type: 'backpack'; readonly ownerId: EntityId; readonly position: Position }
  | { readonly type: 'bank'; readonly ownerId: EntityId; readonly position: Position }
  | { readonly type: 'equipment'; readonly ownerId: EntityId; readonly slot: EquipmentSlot }
  /** Adentro de un recipiente: una bolsa (su id) o un mueble (`static:x:y`). */
  | { readonly type: 'container'; readonly containerId: string; readonly position: Position };

/** De quién era una cabeza, cuánto le falta para pudrirse y qué se puede cobrar por ella. */
export interface HeadMark {
  readonly name: string;
  /** Tiempo de juego (ms) hasta volverse calavera; lo descuenta el módulo de recompensas. */
  readonly rotLeft: number;
  /** Bandido buscado: su precio. */
  readonly price?: number;
  /** Jugador: la cuenta (`BountyRecord.round`) que estaba abierta al cortarla; saldada, no vale. */
  readonly round?: number;
}

export class Item {
  constructor(
    readonly id: EntityId,
    readonly kind: ItemKind,
    public amount: number,
    public location: ItemLocation,
  ) {}

  /** Runa marcada: el lugar que guarda (null en blanco). */
  mark: RuneMark | null = null;

  /** Libro: lo que tiene escrito (null si nunca se escribió). */
  book: BookText | null = null;

  /** Teñido: su color (null: el de siempre). */
  hue: number | null = null;

  /** Mapa del tesoro: dónde está enterrado el cofre (null si no es un mapa). */
  treasure: TreasureMark | null = null;

  /** Maqueta de un barco ya botado alguna vez: su nombre, casco y permisos. */
  ship: ShipRecord | null = null;

  /** Cabeza o calavera: de quién era y qué vale. */
  head: HeadMark | null = null;

  /**
   * Equipo inicial (como el "newbie" del juego): las armas, el libro y los
   * reactivos con los que empieza. No se tira, no se da, no se vende y no
   * queda en el cuerpo al morir.
   */
  newbie = false;

  /**
   * El cuerpo (o los restos) de un jugador muerto: de quién es y si era
   * inocente al morir (saquearlo es un crimen, salvo para el dueño).
   */
  corpse: {
    readonly name: string;
    readonly ownerId: EntityId;
    readonly innocent: boolean;
    /** Cómo se ve tirado (solo el cuerpo; los huesos no). */
    readonly look?: CorpseLook;
  } | null = null;

  /** Lo que el cliente ve además de tipo y cantidad. */
  private get extra(): {
    mark?: RuneMark;
    bookTitle?: string;
    hue?: number;
    newbie?: true;
    corpseOf?: string;
    headOf?: string;
    corpseLook?: CorpseLook;
  } {
    return {
      ...(this.corpse ? { corpseOf: this.corpse.name } : {}),
      ...(this.head ? { headOf: this.head.name } : {}),
      ...(this.corpse?.look ? { corpseLook: this.corpse.look } : {}),
      ...(this.newbie ? { newbie: true as const } : {}),
      ...(this.mark ? { mark: this.mark } : {}),
      ...(this.book?.title ? { bookTitle: this.book.title } : {}),
      ...(this.hue !== null ? { hue: this.hue } : {}),
    };
  }

  ownerId(): EntityId | null {
    return this.location.type === 'ground' ||
      this.location.type === 'corpse' ||
      this.location.type === 'container'
      ? null
      : this.location.ownerId;
  }

  toGroundSnapshot(): GroundItemSnapshot | null {
    if (this.location.type !== 'ground') return null;
    return {
      id: this.id,
      kind: this.kind,
      amount: this.amount,
      position: this.location.position,
      ...this.extra,
    };
  }

  toBackpackSnapshot(): BackpackItemSnapshot | null {
    const inside = this.location.type;
    if (inside !== 'backpack' && inside !== 'bank' && inside !== 'corpse' && inside !== 'container')
      return null;
    return {
      id: this.id,
      kind: this.kind,
      amount: this.amount,
      position: this.location.position,
      ...this.extra,
    };
  }

  toEquippedSnapshot(): EquippedItemSnapshot | null {
    if (this.location.type !== 'equipment') return null;
    return {
      id: this.id,
      kind: this.kind,
      amount: this.amount,
      slot: this.location.slot,
      ...this.extra,
    };
  }
}
