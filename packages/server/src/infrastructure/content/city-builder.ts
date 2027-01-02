import type { CreatureKind } from '@fenix/shared/creatures/creature-catalog';
import type { NpcRole } from '@fenix/shared/economy/vendors';
import type { Position } from '@fenix/shared/geometry/position';
import type { ItemKind } from '@fenix/shared/items/item-catalog';
import {
  DOORS,
  STATICS,
  type ShopSignIcon,
  type StaticKind,
  type StaticPlacement,
} from '@fenix/shared/world/statics';
import { TERRAINS, Terrain } from '@fenix/shared/world/terrain';
import type { RegionData } from '@fenix/shared/world/tile-map';
import { SeededRandom } from '../system/seeded-random';
import type { Descent, MapRegion, PlacedItem } from './tiled-map-loader';
import type { Ascent, FloorUse } from './upper-floors';

/** Nombres de los vecinos. */
/** Apodos de los mendigos de la plaza. */
const BEGGAR_NAMES = [
  'el Tuerto Anselmo',
  'la vieja Remedios',
  'Lorenzo el Manco',
  'el Ciego Baltasar',
];

const TOWNSFOLK_NAMES = [
  'Marta',
  'Julián',
  'Rosa',
  'Ernesto',
  'Lucía',
  'Benito',
  'Inés',
  'Ramiro',
  'Clara',
  'Fermín',
  'Elena',
  'Tadeo',
  'Agustina',
  'Hilario',
  'Pilar',
  'Cosme',
  'Dolores',
  'Eusebio',
  'Remedios',
  'Gervasio',
] as const;

/** Lo que es parte de una construcción: no se saca para abrir paso. */
const STRUCTURE =
  /wall|rampart|palisade|fence|tower|door|post|corner|window|mountain|crypt|fountain|ladder/;
/** Paredes de casa (a lo largo de x o de y), donde se puede abrir una puerta. */
const HOUSE_WALL = /^(wall|log-wall|plank-wall|basalt-wall|sandstone-wall)-(x|y)$/;

/**
 * Ciudades generadas: cada una con su estilo según la región.
 * - `capital`: muralla de piedra con torres, castillo, plaza con fuente y mercado.
 * - `mountain`: cabañas de troncos dentro de una empalizada (Roca Alta).
 * - `swamp`: casas de tablas y calles de pasarelas de madera, con una cerca baja (Junco Verde).
 * - `volcanic`: piedra negra y braseros, con muralla y torres (Puerto Brasa).
 * - `bandit`: carpas y chozas dentro de una empalizada, sin ley (el refugio de los bandidos).
 * Todas tienen afuera de la muralla un cementerio con no-muertos.
 */
export type CityStyle =
  'capital' | 'mountain' | 'swamp' | 'volcanic' | 'bandit' | 'jungle' | 'imperial';

export interface CitySpec {
  readonly name: string;
  readonly style: CityStyle;
  readonly seed: number;
  /** Grande (la capital de un mapa grande), mediana o chica. */
  readonly size: 'large' | 'medium' | 'small';
  /** Nombres propios de la gente (si no, los de siempre de cada oficio). */
  readonly people?: Partial<Record<NpcRole, string>>;
  /** Objetos sueltos para los recién llegados (la capital). */
  readonly starterItems?: boolean;
}

/** Una ciudad armada: el plano, más las criaturas que viven en ella (el cementerio). */
export interface City extends MapRegion {
  readonly lairs: readonly { readonly kind: CreatureKind; readonly position: Position }[];
  /** Un tile libre de la plaza (desde donde se llega caminando a todo). */
  readonly square: Position;
}

interface WallKit {
  readonly x: StaticKind;
  readonly y: StaticKind;
  readonly corner: StaticKind;
  readonly post: StaticKind;
  /** La misma pared con una ventana (las casas). */
  readonly windowX?: StaticKind;
  readonly windowY?: StaticKind;
}

interface Style {
  readonly walls: WallKit;
  readonly floor: Terrain;
  readonly street: Terrain;
  readonly avenue: Terrain;
  readonly plaza: Terrain;
  /** La muralla: de piedra con torres, empalizada, cerca baja o nada. */
  readonly ring: 'rampart' | 'palisade' | 'fence';
  readonly towers: boolean;
  readonly trees: readonly StaticKind[];
  readonly light: StaticKind;
  readonly castle: boolean;
  readonly lawless: boolean;
  /** Un río cruza la ciudad de oeste a este, con puentes (la capital). */
  readonly river: boolean;
  /**
   * Ciudad puerto sobre el mar del sur: muelle de piedra al pie de la
   * muralla, muelles de madera con barcos, un barrio flotante y un faro.
   */
  readonly harbor?: boolean;
  /** Sede imperial: estatuas en la plaza, estandartes y más faroles. */
  readonly imperial?: boolean;
}

const STONE: WallKit = {
  x: 'wall-x',
  y: 'wall-y',
  corner: 'wall-corner',
  post: 'wall-post',
  windowX: 'wall-window-x',
  windowY: 'wall-window-y',
};
const LOGS: WallKit = {
  x: 'log-wall-x',
  y: 'log-wall-y',
  corner: 'log-wall-corner',
  post: 'log-wall-post',
  windowX: 'log-window-x',
  windowY: 'log-window-y',
};
const PLANKS: WallKit = {
  x: 'plank-wall-x',
  y: 'plank-wall-y',
  corner: 'plank-wall-corner',
  post: 'plank-wall-post',
  windowX: 'plank-window-x',
  windowY: 'plank-window-y',
};
const BASALT: WallKit = {
  x: 'basalt-wall-x',
  y: 'basalt-wall-y',
  corner: 'basalt-wall-corner',
  post: 'basalt-wall-post',
  windowX: 'basalt-window-x',
  windowY: 'basalt-window-y',
};
const SANDSTONE: WallKit = {
  x: 'sandstone-wall-x',
  y: 'sandstone-wall-y',
  corner: 'sandstone-wall-corner',
  post: 'sandstone-wall-post',
  windowX: 'sandstone-window-x',
  windowY: 'sandstone-window-y',
};
const RAMPART: WallKit = {
  x: 'rampart-x',
  y: 'rampart-y',
  corner: 'rampart-corner',
  post: 'rampart-post',
};
const PALISADE: WallKit = {
  x: 'palisade-x',
  y: 'palisade-y',
  corner: 'palisade-corner',
  post: 'palisade-post',
};
const FENCE: WallKit = {
  x: 'fence-x',
  y: 'fence-y',
  corner: 'fence-corner',
  post: 'fence-post',
};

const STYLES: Readonly<Record<CityStyle, Style>> = {
  capital: {
    walls: STONE,
    floor: Terrain.Wood,
    street: Terrain.Flagstone,
    avenue: Terrain.Stone,
    plaza: Terrain.StoneTiles,
    ring: 'rampart',
    towers: true,
    trees: ['oak', 'maple', 'poplar'],
    light: 'lamp',
    castle: true,
    lawless: false,
    river: true,
  },
  mountain: {
    walls: LOGS,
    floor: Terrain.Wood,
    street: Terrain.Gravel,
    avenue: Terrain.Stone,
    plaza: Terrain.Granite,
    ring: 'palisade',
    towers: false,
    trees: ['pine', 'birch', 'pine'],
    light: 'lamp',
    castle: false,
    lawless: false,
    river: false,
  },
  swamp: {
    walls: PLANKS,
    floor: Terrain.Wood,
    street: Terrain.Wood,
    avenue: Terrain.Wood,
    plaza: Terrain.Wood,
    ring: 'fence',
    towers: false,
    trees: ['willow', 'gomero', 'ceibo'],
    light: 'lamp',
    castle: false,
    lawless: false,
    river: false,
  },
  volcanic: {
    walls: BASALT,
    floor: Terrain.StoneTiles,
    street: Terrain.Gravel,
    avenue: Terrain.Flagstone,
    plaza: Terrain.MarbleDark,
    ring: 'rampart',
    towers: true,
    trees: ['dead-tree'],
    light: 'brazier',
    castle: false,
    lawless: false,
    river: false,
  },
  // La sede imperial del sur: piedra y arenisca, calles de lajas, plaza de
  // mármol, palacio y puerto con barrio flotante.
  imperial: {
    walls: STONE,
    floor: Terrain.StoneTiles,
    street: Terrain.Flagstone,
    avenue: Terrain.Stone,
    plaza: Terrain.MarbleLight,
    ring: 'rampart',
    towers: true,
    trees: ['palm', 'cypress', 'gomero'],
    light: 'lamp',
    castle: true,
    lawless: false,
    river: false,
    harbor: true,
    imperial: true,
  },
  // El pueblo de la selva: casas de troncos levantadas sobre el empedrado de una ciudad antigua.
  jungle: {
    walls: LOGS,
    floor: Terrain.Wood,
    street: Terrain.Dirt,
    avenue: Terrain.OldRoad,
    plaza: Terrain.Ruins,
    ring: 'palisade',
    towers: false,
    trees: ['palm', 'jungle-tree', 'bamboo'],
    light: 'brazier',
    castle: false,
    lawless: false,
    river: false,
  },
  bandit: {
    walls: PALISADE,
    floor: Terrain.Dirt,
    street: Terrain.Dirt,
    avenue: Terrain.Dirt,
    plaza: Terrain.Dirt,
    ring: 'palisade',
    towers: false,
    trees: ['oak', 'pine'],
    light: 'campfire',
    castle: false,
    lawless: true,
    river: false,
  },
};

/** Medidas: el área de adentro de la muralla y lo que queda afuera (este y sur, para el cementerio). */
const SIZES = {
  large: { inner: [88, 78], near: 5, far: 24 },
  medium: { inner: [36, 30], near: 3, far: 18 },
  small: { inner: [26, 24], near: 3, far: 15 },
} as const;

/** Quién vive en el cementerio según el tamaño de la ciudad. */
const GRAVEYARD: Readonly<Record<'large' | 'medium' | 'small', readonly CreatureKind[]>> = {
  large: [
    'zombie',
    'zombie',
    'zombie',
    'zombie',
    'ghoul',
    'ghoul',
    'skeleton',
    'skeleton',
    'skeleton',
    'wraith',
    'wraith',
    'skeleton-mage',
  ],
  medium: ['zombie', 'zombie', 'zombie', 'ghoul', 'skeleton', 'skeleton', 'wraith'],
  small: ['zombie', 'zombie', 'skeleton', 'ghoul'],
};

/** Lo que los recién llegados encuentran en el depósito de la capital. */
const STARTER_ITEMS: readonly [ItemKind, number][] = [
  ['short-sword', 1],
  ['wooden-shield', 1],
  ['leather-cap', 1],
  ['trousers', 1],
  ['boots', 1],
  ['cloak', 1],
  ['healing-potion', 3],
  ['apple', 6],
  ['axe', 1],
  ['leather-armor', 1],
  ['gold', 35],
];

interface Rect {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

/** Un lienzo donde se dibuja la ciudad tile por tile. */
class Plan {
  readonly terrain: (Terrain | null)[];
  readonly statics = new Map<number, StaticKind>();
  readonly npcs: { role: NpcRole; position: Position; name?: string }[] = [];
  readonly items: PlacedItem[] = [];
  readonly lairs: { kind: CreatureKind; position: Position }[] = [];
  /** Bajadas a lugares bajo tierra: la puerta de la cripta y la reja de la alcantarilla. */
  readonly descents: Descent[] = [];
  /** Subidas a pisos altos (la posada, la torre del mago, algunas casas). */
  readonly ascents: Ascent[] = [];
  /** Objetos que van encima de otro en el mismo tile (una biblioteca contra la pared). */
  readonly decor: StaticPlacement[] = [];
  /** Por dónde entra y sale el río del plano (el continente lo sigue afuera). */
  readonly rivers: { x: number; y: number; flow: 'in' | 'out' }[] = [];
  /** Tiles que ya tienen algo construido (no se pisan con otra cosa). */
  readonly used = new Set<number>();
  /** Tiles tapados por un objeto de 2 × 2 que está en el tile de al lado. */
  private readonly covered = new Set<number>();

  constructor(
    readonly width: number,
    readonly height: number,
  ) {
    this.terrain = new Array<Terrain | null>(width * height).fill(null);
  }

  inside(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x < this.width && y < this.height;
  }

  ground(x: number, y: number, terrain: Terrain): void {
    if (this.inside(x, y)) this.terrain[y * this.width + x] = terrain;
  }

  fill(r: Rect, terrain: Terrain): void {
    for (let y = r.y0; y <= r.y1; y++)
      for (let x = r.x0; x <= r.x1; x++) this.ground(x, y, terrain);
  }

  put(x: number, y: number, kind: StaticKind): void {
    if (this.inside(x, y)) this.statics.set(y * this.width + x, kind);
  }

  clear(x: number, y: number): void {
    this.statics.delete(y * this.width + x);
  }

  isFree(x: number, y: number): boolean {
    const i = y * this.width + x;
    return this.inside(x, y) && !this.statics.has(i) && !this.covered.has(i);
  }

  claim(r: Rect): void {
    for (let y = r.y0; y <= r.y1; y++)
      for (let x = r.x0; x <= r.x1; x++) this.used.add(y * this.width + x);
  }

  /**
   * La parte más grande de `r` que no está ocupada (una cuadra pegada a la
   * plaza se achica en vez de perderse). Null si queda muy chica para una casa.
   */
  freePart(r: Rect): Rect | null {
    if (!this.claimed(r)) return r;
    let best: Rect | null = null;
    const area = (q: Rect): number => (q.x1 - q.x0 + 1) * (q.y1 - q.y0 + 1);
    for (let x0 = r.x0; x0 <= r.x1; x0++)
      for (const x1 of [r.x1, ...range(x0 + 4, r.x1)])
        for (let y0 = r.y0; y0 <= r.y1; y0++)
          for (const y1 of [r.y1, ...range(y0 + 4, r.y1)]) {
            if (x1 - x0 < 4 || y1 - y0 < 4) continue;
            const q = { x0, y0, x1, y1 };
            if (best && area(q) <= area(best)) continue;
            if (!this.claimed(q)) best = q;
          }
    return best;
  }

  claimed(r: Rect): boolean {
    for (let y = r.y0; y <= r.y1; y++)
      for (let x = r.x0; x <= r.x1; x++) if (this.used.has(y * this.width + x)) return true;
    return false;
  }

  /**
   * Un recinto con paredes en el borde de atrás de cada tile (como los
   * pueblos de Tiled): la esquina arriba a la izquierda, paredes a lo largo
   * de x arriba y abajo, a lo largo de y a los costados, y un poste abajo a
   * la derecha. `r` es el piso de adentro; las paredes del este y del sur
   * quedan en la fila y la columna de afuera.
   */
  enclose(r: Rect, kit: WallKit, gaps: readonly Position[] = []): void {
    const open = (x: number, y: number): boolean => gaps.some((g) => g.x === x && g.y === y);
    const wall = (x: number, y: number, kind: StaticKind): void => {
      if (!open(x, y)) this.put(x, y, kind);
    };
    wall(r.x0, r.y0, kit.corner);
    for (let x = r.x0 + 1; x <= r.x1; x++) wall(x, r.y0, kit.x);
    for (let y = r.y0 + 1; y <= r.y1; y++) wall(r.x0, y, kit.y);
    for (let y = r.y0; y <= r.y1; y++) wall(r.x1 + 1, y, kit.y);
    for (let x = r.x0; x <= r.x1; x++) wall(x, r.y1 + 1, kit.x);
    wall(r.x1 + 1, r.y1 + 1, kit.post);
  }

  /** Una puerta en el hueco de una pared: a lo largo de x (arriba o abajo) o de y (a los costados). */
  door(at: Position, along: 'x' | 'y'): void {
    this.put(at.x, at.y, along === 'x' ? 'door-x' : 'door-y');
  }

  /**
   * Una puerta doble de dos hojas: `at` y el tile siguiente a lo largo del
   * eje. Se abren de par en par, con las bisagras en el marco de afuera.
   */
  doubleDoor(
    at: Position,
    along: 'x' | 'y',
    style: 'door' | 'iron-door' | 'dungeon-door' | 'bone-door' = 'door',
  ): void {
    const next = along === 'x' ? { x: at.x + 1, y: at.y } : { x: at.x, y: at.y + 1 };
    this.put(at.x, at.y, `${style}-${along}-l`);
    this.put(next.x, next.y, `${style}-${along}-r`);
  }

  /**
   * Ventanas en las paredes de afuera de una casa (la del sur y la del este,
   * que se ven desde la calle), cada tres tiles y lejos de la puerta.
   */
  windows(r: Rect, kit: WallKit, door: Position): void {
    if (!kit.windowX || !kit.windowY) return;
    const far = (x: number, y: number): boolean => Math.abs(x - door.x) + Math.abs(y - door.y) > 1;
    for (let x = r.x0 + 1; x < r.x1; x += 3)
      if (far(x, r.y1 + 1) && this.statics.get((r.y1 + 1) * this.width + x) === kit.x)
        this.put(x, r.y1 + 1, kit.windowX);
    for (let y = r.y0 + 1; y < r.y1; y += 3)
      if (far(r.x1 + 1, y) && this.statics.get(y * this.width + r.x1 + 1) === kit.y)
        this.put(r.x1 + 1, y, kit.windowY);
  }

  /** Un objeto de 2 × 2 (torre, cripta, fuente): saca lo que haya debajo. */
  big(x: number, y: number, kind: StaticKind): void {
    for (const [dx, dy] of [
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
    ] as const) {
      this.clear(x + dx, y + dy);
      if (dx || dy) this.covered.add((y + dy) * this.width + x + dx);
    }
    this.put(x, y, kind);
  }

  /** Un objeto pegado a la pared, en el mismo tile que la pared. */
  onWall(x: number, y: number, kind: StaticKind): void {
    if (this.inside(x, y)) this.decor.push({ x, y, kind });
  }

  /** ¿Es una pared lisa de casa (sin ventana) y no tiene nada colgado todavía? */
  bareWall(x: number, y: number): boolean {
    const kind = this.statics.get(y * this.width + x);
    return (
      kind !== undefined && HOUSE_WALL.test(kind) && !this.decor.some((d) => d.x === x && d.y === y)
    );
  }

  /**
   * El cartel del comercio: colgado de la pared de afuera, en el
   * primer tramo liso al lado de la puerta.
   */
  shopSign(door: Position, icon: ShopSignIcon): void {
    const kind = this.statics.get(door.y * this.width + door.x) ?? '';
    const alongX = /-x(-|$)/.test(kind);
    for (const d of [1, -1, 2, -2, 3]) {
      const x = alongX ? door.x + d : door.x;
      const y = alongX ? door.y : door.y + d;
      if (!this.bareWall(x, y)) continue;
      this.onWall(x, y, `shop-sign-${icon}-${alongX ? 'x' : 'y'}`);
      return;
    }
  }

  /**
   * Revisa que desde `from` se llegue caminando (con las puertas abiertas) a
   * todo el suelo libre y que cada puerta tenga paso de los dos lados, y
   * arregla lo que tape el paso: un mueble o adorno que cierra un rincón se
   * saca; un cuarto cerrado por una pared de casa recibe una puerta; y un
   * hueco chico que quedó encerrado (entre una torre y el río) se tapa.
   */
  repair(from: Position): void {
    const { width } = this;
    const walkable = (i: number): boolean => {
      const x = i % width;
      const y = Math.floor(i / width);
      if (!this.inside(x, y) || this.covered.has(i)) return false;
      if (!TERRAINS[this.terrain[i] ?? Terrain.Grass].walkable) return false;
      const kind = this.statics.get(i);
      return !kind || !STATICS[kind].blocking || DOORS[kind] !== undefined;
    };
    const removable = (i: number): boolean => {
      const kind = this.statics.get(i);
      return (
        kind !== undefined &&
        STATICS[kind].blocking &&
        STATICS[kind].footprint === 1 &&
        !STRUCTURE.test(kind)
      );
    };
    const neighbors = (i: number): number[] => {
      const x = i % width;
      return [x > 0 ? i - 1 : -1, x < width - 1 ? i + 1 : -1, i - width, i + width].filter(
        (n) => n >= 0 && n < this.terrain.length,
      );
    };
    const flood = (start: number): Set<number> => {
      const seen = new Set([start]);
      const queue = [start];
      for (let c = queue.pop(); c !== undefined; c = queue.pop())
        for (const n of neighbors(c))
          if (!seen.has(n) && walkable(n)) {
            seen.add(n);
            queue.push(n);
          }
      return seen;
    };

    // Delante y detrás de cada puerta, nada que tape.
    for (const [i, kind] of this.statics) {
      if (!DOORS[kind]) continue;
      const across = /-x(-|$)/.test(kind) ? [i - width, i + width] : [i - 1, i + 1];
      for (const n of across) if (removable(n)) this.statics.delete(n);
    }

    const start = from.y * width + from.x;
    const given = new Set<number>();
    for (let round = 0; round < 400; round++) {
      const reached = flood(start);
      let lost = -1;
      for (let i = 0; i < this.terrain.length && lost < 0; i++)
        if (!given.has(i) && !reached.has(i) && walkable(i)) lost = i;
      if (lost < 0) return;
      const pocket = flood(lost);
      const touches = (i: number, set: Set<number>): boolean =>
        neighbors(i).some((n) => set.has(n));
      const edge = [...pocket].flatMap(neighbors).filter((n) => !pocket.has(n));
      // Un mueble entre el rincón y el resto: se saca.
      const furniture = edge.find((n) => removable(n) && touches(n, reached));
      if (furniture !== undefined) {
        this.statics.delete(furniture);
        continue;
      }
      // Una pared de casa entre un cuarto y la calle: se le abre una puerta.
      const wall = edge.find((n) => {
        const kind = this.statics.get(n);
        if (!kind || !HOUSE_WALL.test(kind)) return false;
        const pair = kind.endsWith('-x') ? [n - width, n + width] : [n - 1, n + 1];
        const [a = -1, b = -1] = pair;
        return (pocket.has(a) && reached.has(b)) || (pocket.has(b) && reached.has(a));
      });
      if (wall !== undefined) {
        const kind = this.statics.get(wall) ?? '';
        this.statics.set(wall, kind.endsWith('-x') ? 'door-x' : 'door-y');
        continue;
      }
      // Un mueble que lleva a otro mueble: se saca y se vuelve a mirar.
      const inner = edge.find((n) => removable(n));
      if (inner !== undefined) {
        this.statics.delete(inner);
        continue;
      }
      // Un hueco chico encerrado: junto al agua se hace agua; si no, una roca.
      for (const i of pocket) {
        given.add(i);
        if (pocket.size > 12) continue;
        const wet = neighbors(i).some((n) => this.terrain[n] === Terrain.Water);
        if (wet) this.terrain[i] = Terrain.Water;
        else this.statics.set(i, 'rock');
      }
    }
  }

  toCity(regions: RegionData[], spawn: Position | null, square: Position): City {
    this.repair(square);
    const statics: StaticPlacement[] = [];
    for (const [i, kind] of this.statics)
      statics.push({ x: i % this.width, y: Math.floor(i / this.width), kind });
    statics.push(...this.decor);
    return {
      width: this.width,
      height: this.height,
      terrain: this.terrain,
      statics,
      regions,
      spawn,
      square,
      items: this.items,
      npcs: this.npcs,
      lairs: this.lairs,
      rivers: this.rivers,
      descents: this.descents,
      ascents: this.ascents,
    };
  }
}

/** Arma una ciudad. Siempre deja un camino al medio de cada lado (ahí llegan los caminos). */
export function buildCity(spec: CitySpec): City {
  const style = STYLES[spec.style];
  const size = SIZES[spec.size];
  const random = new SeededRandom(spec.seed);
  const pick = <T>(list: readonly T[]): T => list[Math.floor(random.next() * list.length)] as T;
  const [innerW, innerH] = size.inner;
  const width = size.near + innerW + size.far;
  const height = size.near + innerH + size.far;
  const plan = new Plan(width, height);
  // Adentro de la muralla (el piso; la muralla del este y del sur queda en la fila de afuera).
  const inner: Rect = {
    x0: size.near,
    y0: size.near,
    x1: size.near + innerW - 1,
    y1: size.near + innerH - 1,
  };
  // Los caminos llegan al medio de cada lado del plano.
  const cx = Math.floor(width / 2);
  const cy = Math.floor(height / 2);

  // ── Calles: dos avenidas que se cruzan en la plaza ──
  plan.fill({ x0: cx - 1, y0: 0, x1: cx + 1, y1: height - 1 }, style.avenue);
  plan.fill({ x0: 0, y0: cy - 1, x1: width - 1, y1: cy + 1 }, style.avenue);
  const plazaR = spec.size === 'large' ? 7 : spec.size === 'medium' ? 4 : 3;
  const plaza: Rect = { x0: cx - plazaR, y0: cy - plazaR, x1: cx + plazaR, y1: cy + plazaR };
  // La plaza, redonda.
  for (let y = plaza.y0 - 1; y <= plaza.y1 + 1; y++)
    for (let x = plaza.x0 - 1; x <= plaza.x1 + 1; x++)
      if (Math.hypot(x - cx, y - cy) <= plazaR + 1.2) plan.ground(x, y, style.plaza);
  plan.claim({ x0: plaza.x0 - 1, y0: plaza.y0 - 1, x1: plaza.x1 + 1, y1: plaza.y1 + 1 });
  plan.claim({ x0: cx - 2, y0: 0, x1: cx + 2, y1: height - 1 });
  plan.claim({ x0: 0, y0: cy - 2, x1: width - 1, y1: cy + 2 });

  // ── El río (la capital): cruza de oeste a este entre el castillo y la plaza ──
  const river = style.river ? buildRiver(plan, style, inner, cx, random) : null;

  // ── La muralla con sus puertas (y torres, en las de piedra) ──
  // Las esquinas se cortan en diagonal, cada una distinta: la ciudad no es un
  // cuadrado. La del castillo queda entera (necesita su rincón).
  const cutMax = Math.floor(Math.min(innerW, innerH) / 4);
  const cut = (limit: number): number =>
    Math.max(0, Math.min(limit, Math.floor(cutMax * (0.35 + random.next() * 0.65))));
  const northLimit = river ? river.top - 4 - inner.y0 : cutMax;
  const southLimit = river ? inner.y1 - river.bottom - 4 : cutMax;
  const corners: Corners = {
    nw: cut(northLimit),
    ne: style.castle ? 0 : cut(northLimit),
    sw: cut(southLimit),
    se: cut(southLimit),
  };
  buildRing(plan, style, inner, cx, cy, river, corners);
  const port = style.harbor ? buildHarbor(plan, inner, cx) : null;

  // ── La plaza: fuente (o fogata), santuario, puestos del mercado y faroles ──
  if (style.lawless) plan.put(cx, cy, 'campfire');
  else plan.big(cx - 1, cy - 1, 'fountain');
  plan.put(cx + 3, cy - 3, 'shrine');
  if (!style.lawless && spec.size !== 'small') {
    const stalls: [number, number][] =
      spec.size === 'large'
        ? [
            [-5, -5],
            [-2, -5],
            [3, -5],
            [5, 4],
            [-5, 5],
            [-2, 5],
            [-5, 2],
            [5, -2],
            [5, 1],
          ]
        : [
            [-4, -4],
            [-1, -4],
            [3, 4],
            [-4, 4],
            [-4, 1],
            [4, -1],
          ];
    for (const [dx, dy] of stalls) plan.put(cx + dx, cy + dy, 'stall');
    plan.put(cx - plazaR, cy - plazaR, 'banner');
    plan.put(cx + plazaR, cy + plazaR, 'banner');
    // Bancos para sentarse alrededor de la fuente.
    plan.put(cx - 1, cy + 2, 'bench-x');
    plan.put(cx + 2, cy - 1, 'bench-y');
  }
  for (const [dx, dy] of [
    [-plazaR, plazaR],
    [plazaR, -plazaR],
  ] as const)
    plan.put(cx + dx, cy + dy, style.light);
  // La sede imperial: estatuas del emperador en la plaza y estandartes en las cuatro puertas.
  if (style.imperial) {
    for (const [dx, dy] of [
      [-plazaR + 1, -plazaR + 1],
      [plazaR - 1, plazaR - 1],
    ] as const)
      if (plan.isFree(cx + dx, cy + dy)) plan.put(cx + dx, cy + dy, 'statue');
    for (const [x, y] of [
      [cx - 3, inner.y0 + 1],
      [cx + 3, inner.y0 + 1],
      [cx - 3, inner.y1],
      [cx + 3, inner.y1],
      [inner.x0 + 1, cy - 3],
      [inner.x0 + 1, cy + 3],
      [inner.x1, cy - 3],
      [inner.x1, cy + 3],
    ] as const)
      if (plan.isFree(x, y)) plan.put(x, y, 'banner');
  }
  const spawn = { x: cx, y: cy + 3 };

  // ── Barrios: cuadras entre calles, con las casas del estilo de la región ──
  const north = river ? river.top - 3 : cy - 3;
  const quadrants: Rect[] = [
    { x0: inner.x0 + 1, y0: inner.y0 + 1, x1: cx - 3, y1: north },
    { x0: cx + 3, y0: inner.y0 + 1, x1: inner.x1, y1: north },
    { x0: inner.x0 + 1, y0: cy + 3, x1: cx - 3, y1: inner.y1 },
    { x0: cx + 3, y0: cy + 3, x1: inner.x1, y1: inner.y1 },
  ];
  // Con río, entre el río y la plaza queda otra franja de cuadras.
  if (river)
    quadrants.push(
      { x0: inner.x0 + 1, y0: river.bottom + 3, x1: cx - 3, y1: cy - 3 },
      { x0: cx + 3, y0: river.bottom + 3, x1: inner.x1, y1: cy - 3 },
    );
  // El castillo ocupa el barrio del noreste, si entra con su salón del trono.
  const northeast = quadrants[1];
  const castleRect = northeast && { ...northeast, y1: Math.min(northeast.y1, plaza.y0 - 2) };
  const castleQuadrant =
    style.castle &&
    castleRect &&
    castleRect.x1 - castleRect.x0 >= 20 &&
    castleRect.y1 - castleRect.y0 >= 13
      ? northeast
      : undefined;
  const regions: RegionData[] = [];
  if (castleQuadrant && castleRect)
    regions.push(buildCastle(plan, style, castleRect, spec.name, cx));
  const lots = quadrants
    .filter((q) => q !== castleQuadrant)
    // Cuadras de distinto tamaño en cada barrio.
    .flatMap((q) =>
      blocks(
        plan,
        style,
        q,
        (spec.size === 'large' ? 11 : spec.size === 'small' ? 8 : 10) +
          Math.floor(random.next() * 4) -
          1,
      ),
    );
  // Los negocios van en las cuadras más cerca de la plaza.
  lots.sort(
    (a, b) => distance(center(a), { x: cx, y: cy }) - distance(center(b), { x: cx, y: cy }),
  );
  // Los oficios de cada pueblo, de los más necesarios a los más raros: si no
  // alcanzan las casas, quedan afuera los últimos.
  const shops: NpcRole[] = style.lawless
    ? ['innkeeper', 'blacksmith', 'alchemist', 'bowyer']
    : spec.size === 'large'
      ? [
          'innkeeper',
          'banker',
          'blacksmith',
          'mage',
          'healer',
          'provisioner',
          'carpenter',
          'architect',
          'tailor',
          'bowyer',
          'alchemist',
          'baker',
          'butcher',
          'jeweler',
          'scribe',
          'fisherman',
          'shipwright',
        ]
      : spec.size === 'small'
        ? ['innkeeper', 'banker', 'blacksmith', 'mage', 'healer', 'carpenter', 'baker', 'bowyer']
        : [
            'innkeeper',
            'banker',
            'blacksmith',
            'mage',
            'healer',
            'provisioner',
            'carpenter',
            'tailor',
            'bowyer',
            'alchemist',
            'baker',
            'butcher',
            'fisherman',
            'shipwright',
            'architect',
          ];
  // En el puerto, el pescador y el astillero tienen su galpón en el barrio flotante.
  if (port) {
    for (const [role, room] of port.shops) {
      shops.splice(shops.indexOf(role), 1);
      const spot = furnishShop(plan, role, room, random);
      const icon = SHOP_ICON[role];
      if (icon) plan.shopSign(room.door, icon);
      plan.npcs.push({ role, position: spot, ...named(spec, role) });
    }
  }
  const houses: Room[] = [];
  for (const lot of lots) {
    const house = building(plan, style, lot, cx, cy, random);
    if (house) houses.push(house);
  }
  // Los negocios, en las casas más amplias cerca de la plaza.
  const roomy = (r: Room): boolean => r.x1 - r.x0 >= 4 && r.y1 - r.y0 >= 3;
  const shopRooms: Room[] = [];
  for (const role of shops) {
    const room =
      houses.find((h) => roomy(h) && !shopRooms.includes(h)) ??
      houses.find((h) => !shopRooms.includes(h));
    if (!room) break;
    shopRooms.push(room);
    if (!style.lawless && role === 'innkeeper')
      upstairs(plan, spec, room, 'inn', 'la posada', 1, stoneStairs(room));
    if (!style.lawless && role === 'mage')
      upstairs(plan, spec, room, 'mage', 'la torre del mago', 2, 'spiral-stairs');
    const spot = furnishShop(plan, role, room, random);
    const icon = SHOP_ICON[role];
    if (icon && !style.lawless) plan.shopSign(room.door, icon);
    // El banco tiene puerta de hierro.
    if (role === 'banker' && plan.statics.get(room.door.y * plan.width + room.door.x) === 'door-x')
      plan.put(room.door.x, room.door.y, 'iron-door-x');
    if (role === 'banker' && plan.statics.get(room.door.y * plan.width + room.door.x) === 'door-y')
      plan.put(room.door.x, room.door.y, 'iron-door-y');
    plan.npcs.push({ role, position: spot, ...named(spec, role) });
  }
  const homes = houses.filter((h) => !shopRooms.includes(h));
  // El depósito de los recién llegados, en la primera casa que queda.
  const depot = homes[0];
  if (spec.starterItems && depot) {
    STARTER_ITEMS.forEach(([kind, amount], i) => {
      const x = depot.x0 + (i % Math.max(1, depot.x1 - depot.x0 + 1));
      const y = depot.y0 + Math.floor(i / Math.max(1, depot.x1 - depot.x0 + 1));
      if (y <= depot.y1) {
        plan.clear(x, y);
        plan.items.push({ kind, amount, position: { x, y } });
      }
    });
  }
  // La casa más alejada de la plaza quedó abandonada: sin techo, con telarañas,
  // escombros y una pared rota (en los pueblos medianos y grandes).
  const abandoned =
    !style.lawless && spec.size !== 'small' && homes.length > 3 ? homes.at(-1) : undefined;
  if (abandoned) furnishAbandoned(plan, abandoned, random);
  // Algunas casas tienen un piso alto, con escalera de madera o de mano.
  let twoStorey = spec.size === 'large' ? 3 : spec.size === 'medium' ? 2 : 1;
  for (const home of homes.slice(spec.starterItems ? 1 : 0)) {
    if (home === abandoned) continue;
    if (!style.lawless && twoStorey > 0 && roomy(home)) {
      const small = home.x1 - home.x0 < 5;
      upstairs(plan, spec, home, 'home', 'una casa', 1, small ? 'ladder-up' : 'stairs-wood');
      twoStorey--;
    }
    furnishHome(plan, home, random, style);
    if (!style.lawless) homeComforts(plan, home);
  }
  // Las demás casas y negocios, con su techo plano (se ven desde afuera).
  if (!style.lawless)
    for (const house of houses) if (house !== abandoned) roofOnly(plan, spec, house);
  // Faroles a lo largo de las avenidas (en el refugio, solo las fogatas de las carpas).
  for (let t = 4; !style.lawless && t < Math.max(width, height); t += style.imperial ? 5 : 7) {
    for (const [x, y] of [
      [cx - 2, t],
      [cx + 2, t + 3],
      [t, cy - 2],
      [t + 3, cy + 2],
    ] as const)
      if (
        inRect(inner, x, y) &&
        !inRect(plaza, x, y) &&
        plan.isFree(x, y) &&
        plan.terrain[y * width + x] !== Terrain.Water &&
        !onStreet(plan, x, y, style)
      )
        plan.put(x, y, style.light);
  }

  // ── Afuera: la caballeriza, el leñador, huertas, árboles y el cementerio ──
  const outskirts = { x0: inner.x1 + 3, y0: inner.y1 + 3, x1: width - 2, y1: height - 2 };
  // En el puerto, al sur está el mar: el cementerio queda al este, junto a la muralla.
  const graveyard: Rect = port
    ? { x0: outskirts.x0, y0: cy + 4, x1: outskirts.x1, y1: inner.y1 }
    : {
        x0: Math.max(cx + 4, outskirts.x0),
        y0: Math.max(cy + 4, outskirts.y0),
        x1: outskirts.x1,
        y1: outskirts.y1,
      };
  regions.push(buildGraveyard(plan, graveyard, spec, random));
  if (!style.lawless) {
    const eastBand = { x0: inner.x1 + 3, x1: width - 2 };
    const yardTop = river ? river.bottom + 3 : cy - 16;
    const northBand = { ...eastBand, y0: inner.y0, y1: (river ? river.top : cy - 14) - 3 };
    // En el puerto, la caballeriza va al noreste (donde los demás tienen las huertas).
    if (port) buildStable(plan, style, northBand, spec, random);
    else
      buildStable(
        plan,
        style,
        { x0: inner.x0, y0: inner.y1 + 3, x1: cx - 4, y1: height - 2 },
        spec,
        random,
      );
    buildWoodcutter(plan, style, { ...eastBand, y0: yardTop, y1: cy - 3 }, spec, random);
    if (!port) buildFields(plan, style, northBand, random);
  }
  // Árboles sueltos en lo que quedó libre de afuera.
  for (let i = 0; i < width * height * 0.01; i++) {
    const x = Math.floor(random.next() * width);
    const y = Math.floor(random.next() * height);
    if (inRect({ x0: inner.x0 - 1, y0: inner.y0 - 1, x1: inner.x1 + 2, y1: inner.y1 + 2 }, x, y))
      continue;
    if (plan.used.has(y * width + x) || !plan.isFree(x, y) || plan.terrain[y * width + x] !== null)
      continue;
    plan.put(x, y, pick(style.trees));
  }

  // ── La gente: vecinos que pasean por las avenidas y guardias en las puertas y la plaza ──
  const free = (x: number, y: number): boolean =>
    plan.isFree(x, y) &&
    !plan.npcs.some((n) => n.position.x === x && n.position.y === y) &&
    (plan.terrain[y * width + x] ?? Terrain.Grass) !== Terrain.Water;
  const along: Position[] = [];
  for (let y = inner.y0 + 2; y <= inner.y1 - 1; y += 3) along.push({ x: cx + (y % 2 ? 1 : -1), y });
  for (let x = inner.x0 + 2; x <= inner.x1 - 1; x += 3) along.push({ x, y: cy + (x % 2 ? 1 : -1) });
  const crowd = spec.size === 'large' ? 12 : spec.size === 'medium' ? 7 : 4;
  const names = [...TOWNSFOLK_NAMES];
  for (let i = 0; i < crowd && along.length > 0 && names.length > 0; i++) {
    const at = along.splice(Math.floor(random.next() * along.length), 1)[0] as Position;
    if (Math.abs(at.x - cx) <= plazaR && Math.abs(at.y - cy) <= plazaR) continue;
    if (!free(at.x, at.y)) continue;
    const name = names.splice(Math.floor(random.next() * names.length), 1)[0] as string;
    plan.npcs.push({ role: 'townsfolk', position: at, name });
  }
  // Un mendigo pide en una esquina de la plaza (sabe cosas que otros no).
  if (!style.lawless && spec.size !== 'small') {
    const corner = { x: cx - plazaR - 1, y: cy + plazaR };
    if (free(corner.x, corner.y))
      plan.npcs.push({ role: 'beggar', position: corner, name: pick(BEGGAR_NAMES) });
  }
  if (!style.lawless) {
    // Dos guardias adentro de cada puerta y dos en la plaza.
    const posts: Position[] = [
      { x: cx - 2, y: inner.y0 + 2 },
      { x: cx + 2, y: inner.y0 + 2 },
      { x: cx - 2, y: inner.y1 - 1 },
      { x: cx + 2, y: inner.y1 - 1 },
      { x: inner.x0 + 2, y: cy - 2 },
      { x: inner.x0 + 2, y: cy + 2 },
      { x: inner.x1 - 1, y: cy - 2 },
      { x: inner.x1 - 1, y: cy + 2 },
      { x: cx - plazaR - 1, y: cy },
      { x: cx + plazaR + 1, y: cy },
    ];
    for (const post of spec.size === 'small' ? posts.slice(-2) : posts)
      if (free(post.x, post.y)) plan.npcs.push({ role: 'guard', position: post, name: 'guardia' });
  }

  if (port) {
    // El puerto tiene nombre propio (y está tan protegido como la ciudad).
    regions.push({
      name: `Puerto de ${spec.name}`,
      x: 0,
      y: inner.y1 + 2,
      width: port.right + 1,
      height: port.bottom - inner.y1 - 1,
    });
    // Guardias en el puente y en el barrio flotante, y marineros en el muelle.
    for (const post of port.posts)
      if (free(post.x, post.y)) plan.npcs.push({ role: 'guard', position: post, name: 'guardia' });
    for (const at of port.folk) {
      if (!free(at.x, at.y) || names.length === 0) continue;
      const name = names.splice(Math.floor(random.next() * names.length), 1)[0] as string;
      plan.npcs.push({ role: 'townsfolk', position: at, name });
    }
  }
  // La zona protegida (o sin ley) es lo de adentro de la muralla (y el puerto).
  regions.push({
    name: spec.name,
    x: inner.x0 - 1,
    y: inner.y0 - 1,
    width: port ? port.right - inner.x0 + 2 : innerW + 3,
    height: port ? port.bottom - inner.y0 + 2 : innerH + 3,
    // Sin ley: no protege (como el campo), pero es una ciudad.
    ...(style.lawless ? { wild: true, town: true } : {}),
  });
  // La capital tiene alcantarillas: se baja por una reja en una calle del suroeste.
  if (spec.size === 'large' && !style.lawless) {
    const corner = { x: inner.x0 + 3, y: inner.y1 - 3 };
    const candidates: Position[] = [];
    for (let y = inner.y0 + 2; y <= inner.y1 - 2; y++)
      for (let x = inner.x0 + 2; x <= inner.x1 - 2; x++)
        if (
          plan.terrain[y * width + x] === style.street &&
          free(x, y) &&
          // Al volver se aparece en diagonal a la reja: tiene que ser calle libre.
          plan.terrain[(y + 1) * width + x + 1] === style.street &&
          free(x + 1, y + 1)
        )
          candidates.push({ x, y });
    candidates.sort((a, b) => distance(a, corner) - distance(b, corner));
    const grate = candidates[0];
    if (grate) {
      plan.put(grate.x, grate.y, 'sewer-grate');
      plan.descents.push({ kind: 'sewer', position: grate, town: spec.name, size: spec.size });
    }
  }
  // Pasadizos secretos: en algunas casas de la capital, una baldosa floja baja a las catacumbas.
  if (spec.size === 'large' && !style.lawless) secretPassages(plan, spec, homes, 2);
  return plan.toCity(regions, spec.style === 'capital' || spec.starterItems ? spawn : null, spawn);
}

/** Lo que deja armado el puerto: los galpones, dónde van guardias y marineros, y hasta dónde llega. */
interface Harbor {
  readonly shops: readonly (readonly [NpcRole, Room])[];
  readonly posts: readonly Position[];
  readonly folk: readonly Position[];
  /** Última columna y fila del puerto (el faro y el barrio flotante). */
  readonly right: number;
  readonly bottom: number;
}

/**
 * El puerto de la sede imperial, al sur de la muralla: un muelle de piedra a
 * lo largo de toda la ciudad, muelles de madera con barcos amarrados, un
 * puente ancho que sale de la puerta del sur hasta un barrio flotante (una
 * plataforma de tablones sobre el agua con mercado y dos galpones: el
 * pescador y el astillero) y, desde ahí, otro puente hasta el islote del faro.
 */
function buildHarbor(plan: Plan, inner: Rect, cx: number): Harbor {
  const quayTop = inner.y1 + 2;
  const seaTop = quayTop + 3;
  for (let y = quayTop; y < plan.height; y++)
    for (let x = 0; x < plan.width; x++) {
      plan.ground(x, y, y < seaTop ? Terrain.Stone : Terrain.Water);
      plan.clear(x, y);
    }
  plan.claim({ x0: 0, y0: quayTop, x1: plan.width - 1, y1: plan.height - 1 });
  // El puente de la puerta del sur, con baranda.
  const platformTop = seaTop + 4;
  for (let y = seaTop; y < platformTop; y++) {
    for (let x = cx - 2; x <= cx + 2; x++) plan.ground(x, y, Terrain.Wood);
    plan.put(cx - 2, y, 'fence-y');
    plan.put(cx + 3, y, 'fence-y');
  }
  // El barrio flotante.
  const platform: Rect = {
    x0: cx - 16,
    y0: platformTop,
    x1: cx + 16,
    y1: Math.min(plan.height - 5, platformTop + 10),
  };
  plan.fill(platform, Terrain.Wood);
  for (let x = platform.x0; x <= platform.x1; x += 3) {
    if (Math.abs(x - cx) > 3) plan.put(x, platform.y1 + 1, 'pier-post');
  }
  for (let y = platform.y0 + 1; y <= platform.y1; y += 3) {
    plan.put(platform.x0 - 1, y, 'pier-post');
    if (Math.abs(y - (platform.y0 + 5)) > 2) plan.put(platform.x1 + 1, y, 'pier-post');
  }
  // Dos galpones de tablones, uno a cada lado, con la puerta hacia la plaza del mercado.
  const shed = (x0: number): Room => {
    const house: Rect = { x0, y0: platform.y0 + 1, x1: x0 + 7, y1: platform.y0 + 5 };
    const door = { x: x0 + 4, y: house.y1 + 1 };
    plan.enclose(house, PLANKS, [door]);
    plan.door(door, 'x');
    plan.windows(house, PLANKS, door);
    return {
      kit: PLANKS,
      floor: Terrain.Wood,
      x0: house.x0 + 1,
      y0: house.y0 + 1,
      x1: house.x1,
      y1: house.y1,
      door,
      entry: { x: door.x, y: house.y1 },
      northWall: house.y0,
      westWall: house.x0,
    };
  };
  const fishery = shed(platform.x0 + 1);
  const shipyard = shed(platform.x1 - 9);
  // El mercado del medio: puestos, la estatua del emperador, mercadería y faroles.
  const mid = platform.y0 + 5;
  for (const [dx, dy] of [
    [-5, -2],
    [5, -2],
    [-5, 2],
    [5, 2],
  ] as const)
    plan.put(cx + dx, mid + dy, 'stall');
  plan.put(cx, mid + 1, 'statue');
  for (const [x, y, kind] of [
    [cx - 7, platform.y1, 'crate'],
    [cx - 8, platform.y1, 'crate'],
    [cx - 8, platform.y1 - 1, 'barrel'],
    [cx + 7, platform.y1, 'keg'],
    [cx + 8, platform.y1, 'barrel'],
    [cx + 8, platform.y1 - 1, 'crate'],
    [platform.x0 + 1, platform.y1, 'lamp'],
    [platform.x1, platform.y1, 'lamp'],
    [cx - 3, platform.y0, 'lamp'],
    [cx + 3, platform.y0, 'lamp'],
    [cx - 9, mid, 'banner'],
    [cx + 9, mid, 'banner'],
    [platform.x0 + 3, platform.y1 - 2, 'potted-plant'],
    [platform.x1 - 3, platform.y1 - 2, 'potted-plant'],
  ] as const)
    plan.put(x, y, kind);
  // El islote del faro, al este, con su puente angosto.
  const bridgeRow = mid;
  const islet: Rect = {
    x0: platform.x1 + 9,
    y0: platform.y0 + 2,
    x1: Math.min(plan.width - 3, platform.x1 + 15),
    y1: platform.y0 + 8,
  };
  const hasIslet = islet.x1 - islet.x0 >= 5;
  for (let x = platform.x1 + 1; hasIslet && x < islet.x0; x++) {
    plan.ground(x, bridgeRow, Terrain.Wood);
    plan.ground(x, bridgeRow + 1, Terrain.Wood);
    plan.put(x, bridgeRow - 1, 'fence-x');
    plan.put(x, bridgeRow + 2, 'fence-x');
  }
  if (hasIslet) {
    plan.fill(islet, Terrain.Stone);
    plan.big(islet.x0 + 2, islet.y0 + 2, 'lighthouse');
    plan.put(islet.x1, islet.y1, 'lamp');
  }
  // Muelles de madera a lo largo del muelle de piedra, cada uno con su barco.
  const busy = (x: number): boolean => x >= platform.x0 - 6 && x <= islet.x1 + 2;
  for (let x = 4; x + 6 < plan.width; x += 12) {
    if (busy(x) || busy(x + 6)) continue;
    const end = Math.min(plan.height - 4, seaTop + 9);
    for (let y = seaTop; y <= end; y++) {
      plan.ground(x, y, Terrain.Wood);
      plan.ground(x + 1, y, Terrain.Wood);
      if ((y - seaTop) % 3 === 2) {
        plan.put(x - 1, y, 'pier-post');
        plan.put(x + 2, y, 'pier-post');
      }
    }
    plan.put(x + 3, seaTop + 4, 'ship');
    plan.put(x, seaTop, 'crate');
  }
  // El muelle de piedra: faroles y mercadería contra la muralla.
  for (let x = 3; x < plan.width - 3; x += 9) {
    if (Math.abs(x - cx) <= 3) continue;
    plan.put(x, quayTop + 2, 'lamp');
    plan.put(x + 3, quayTop, x % 2 ? 'barrel' : 'crate');
  }
  return {
    shops: [
      ['fisherman', fishery],
      ['shipwright', shipyard],
    ],
    posts: [
      { x: cx - 1, y: seaTop + 1 },
      { x: cx + 1, y: seaTop + 1 },
      { x: cx - 2, y: platform.y1 - 1 },
      { x: cx + 2, y: platform.y1 - 1 },
    ],
    folk: [
      { x: cx - 10, y: quayTop + 1 },
      { x: cx + 12, y: quayTop + 1 },
      { x: cx - 6, y: mid },
      { x: cx + 6, y: mid },
      ...(hasIslet ? [{ x: islet.x0 + 1, y: islet.y1 }] : []),
    ],
    right: hasIslet ? islet.x1 : platform.x1 + 1,
    bottom: platform.y1 + 1,
  };
}

/** El río de la capital: filas de agua honda con muelles de piedra y puentes. */
interface River {
  readonly top: number;
  readonly bottom: number;
}

/**
 * Un río hondo (no se vadea) que cruza todo el plano de oeste a este, con
 * muelles de piedra adentro de la muralla y tres puentes: uno ancho sobre la
 * avenida y dos de tablones sobre calles laterales.
 */
function buildRiver(
  plan: Plan,
  style: Style,
  inner: Rect,
  cx: number,
  random: SeededRandom,
): River {
  const top = inner.y0 + Math.round((inner.y1 - inner.y0) * 0.3);
  const bottom = top + 3;
  for (let x = 0; x < plan.width; x++) {
    // El cauce serpentea apenas afuera de la muralla.
    const wiggle = x < inner.x0 - 1 || x > inner.x1 + 2 ? Math.round(Math.sin(x * 0.35) * 1.2) : 0;
    for (let y = top + wiggle; y <= bottom + wiggle; y++) plan.ground(x, y, Terrain.Water);
    const walled = x >= inner.x0 && x <= inner.x1;
    if (walled) {
      plan.ground(x, top - 1, Terrain.Stone);
      plan.ground(x, bottom + 1, Terrain.Stone);
    } else {
      plan.ground(x, top - 1 + wiggle, Terrain.Sand);
      plan.ground(x, bottom + 1 + wiggle, Terrain.Sand);
    }
  }
  plan.claim({ x0: 0, y0: top - 2, x1: plan.width - 1, y1: bottom + 2 });
  plan.rivers.push(
    { x: 0, y: top + 1, flow: 'in' },
    { x: plan.width - 1, y: top + 1, flow: 'out' },
  );
  // Puentes: el de la avenida, ancho y con baranda, y dos laterales.
  const bridge = (x0: number, x1: number): void => {
    for (let y = top - 1; y <= bottom + 1; y++) {
      for (let x = x0; x <= x1; x++) plan.ground(x, y, Terrain.Wood);
      if (y >= top && y <= bottom) {
        plan.put(x0, y, 'fence-y');
        plan.put(x1 + 1, y, 'fence-y');
      }
    }
  };
  bridge(cx - 2, cx + 2);
  const span = inner.x1 - inner.x0;
  for (const bx of [inner.x0 + Math.round(span * 0.18), inner.x0 + Math.round(span * 0.82)]) {
    bridge(bx - 2, bx + 1);
    // Una calle que baja y sube del puente, para que no la tapen las casas.
    plan.fill({ x0: bx - 1, y0: inner.y0 + 1, x1: bx, y1: inner.y1 }, style.street);
    plan.claim({ x0: bx - 2, y0: inner.y0 + 1, x1: bx + 1, y1: inner.y1 });
  }
  // Faroles en las puntas del puente grande.
  for (const y of [top - 2, bottom + 2]) {
    plan.put(cx - 3, y, style.light);
    plan.put(cx + 3, y, style.light);
  }
  void random;
  return { top, bottom };
}

/** La muralla: piedra con torres, empalizada o cerca, con puertas al medio de cada lado. */
/** Cuánto se corta en diagonal cada esquina de la muralla (0: esquina entera). */
interface Corners {
  readonly nw: number;
  readonly ne: number;
  readonly sw: number;
  readonly se: number;
}

/**
 * La muralla sigue el contorno de la ciudad: un rectángulo con las esquinas
 * cortadas en diagonal (en escalones, como las murallas del juego). Lo que queda
 * afuera del corte no se construye.
 */
function buildRing(
  plan: Plan,
  style: Style,
  inner: Rect,
  cx: number,
  cy: number,
  river: River | null,
  corners: Corners,
): void {
  const kit = style.ring === 'rampart' ? RAMPART : style.ring === 'palisade' ? PALISADE : FENCE;
  const right = inner.x1 + 1;
  const bottom = inner.y1 + 1;
  const within = (x: number, y: number): boolean =>
    x >= inner.x0 &&
    y >= inner.y0 &&
    x <= right &&
    y <= bottom &&
    x - inner.x0 + (y - inner.y0) >= corners.nw &&
    right - x + (y - inner.y0) >= corners.ne &&
    x - inner.x0 + (bottom - y) >= corners.sw &&
    right - x + (bottom - y) >= corners.se;
  const isWall = (x: number, y: number): boolean => {
    if (!within(x, y)) return false;
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) if (!within(x + dx, y + dy)) return true;
    return false;
  };
  const gate = (x: number, y: number): boolean =>
    (Math.abs(x - cx) <= 1 && (y === inner.y0 || y === bottom)) ||
    (Math.abs(y - cy) <= 1 && (x === inner.x0 || x === right)) ||
    (river !== null && y >= river.top && y <= river.bottom && (x === inner.x0 || x === right));
  for (let y = inner.y0; y <= bottom; y++)
    for (let x = inner.x0; x <= right; x++) {
      if (!within(x, y)) {
        // Afuera del corte: no se construye ahí.
        plan.claim({ x0: x, y0: y, x1: x, y1: y });
        continue;
      }
      if (!isWall(x, y)) continue;
      plan.claim({ x0: x, y0: y, x1: x, y1: y });
      if (gate(x, y)) continue;
      const w = isWall(x - 1, y);
      const e = isWall(x + 1, y);
      const n = isWall(x, y - 1);
      const s = isWall(x, y + 1);
      let kind: StaticKind;
      if ((w || e) && (n || s)) {
        if (e && s) kind = kit.corner;
        else if (w && n) kind = kit.post;
        else if (e && n) kind = kit.x;
        else kind = kit.y;
      } else kind = n || s ? kit.y : kit.x;
      plan.clear(x, y);
      plan.put(x, y, kind);
    }
  if (!style.towers) return;
  // Torres a los lados de donde entra y sale el río.
  if (river)
    for (const x of [inner.x0 - 1, inner.x1 + 1]) {
      plan.big(x, river.top - 3, 'tower');
      plan.big(x, river.bottom + 2, 'tower');
    }
  // Torres en cada quiebre de la muralla y a los lados de cada puerta.
  const towers: Position[] = [
    { x: cx - 3, y: inner.y0 - 1 },
    { x: cx + 2, y: inner.y0 - 1 },
    { x: cx - 3, y: inner.y1 + 1 },
    { x: cx + 2, y: inner.y1 + 1 },
    { x: inner.x0 - 1, y: cy - 3 },
    { x: inner.x0 - 1, y: cy + 2 },
    { x: inner.x1 + 1, y: cy - 3 },
    { x: inner.x1 + 1, y: cy + 2 },
  ];
  const { nw, ne, sw, se } = corners;
  towers.push(
    { x: inner.x0 + nw - 1, y: inner.y0 - 1 },
    { x: inner.x0 - 1, y: inner.y0 + nw - 1 },
    { x: right - ne, y: inner.y0 - 1 },
    { x: right, y: inner.y0 + ne - 1 },
    { x: inner.x0 + sw - 1, y: bottom },
    { x: inner.x0 - 1, y: bottom - sw },
    { x: right - se, y: bottom },
    { x: right, y: bottom - se },
  );
  const seen = new Set<string>();
  for (const t of towers) {
    const key = `${t.x},${t.y}`;
    if (seen.has(key)) continue;
    seen.add(key);
    plan.big(t.x, t.y, 'tower');
  }
}

/**
 * El castillo de la capital: muralla propia con torres, patio empedrado con
 * pozo y jardín, el comedor (mesa larga con sillas, hogar y candelabros), la
 * barraca de la guardia (camas, armeros y maniquíes) y la torre del homenaje
 * con el salón del trono: alfombra roja hasta el trono, estandartes,
 * candelabros, armaduras en fila, la biblioteca y los cofres del tesoro. La
 * puerta mira a la avenida.
 */
function buildCastle(plan: Plan, style: Style, q: Rect, cityName: string, cx: number): RegionData {
  // Pegado a la muralla de la ciudad al norte y al este (sin un pasillo encerrado entre las dos).
  const walls: Rect = { x0: q.x0 + 1, y0: q.y0, x1: q.x1 - 1, y1: q.y1 - 2 };
  plan.claim({ x0: q.x0, y0: q.y0, x1: q.x1, y1: q.y1 });
  plan.fill(walls, Terrain.Flagstone);
  const gateY = Math.floor((walls.y0 + walls.y1) / 2);
  plan.enclose(
    walls,
    RAMPART,
    [-1, 0, 1].map((d) => ({ x: walls.x0, y: gateY + d })),
  );
  // Camino de la avenida a la puerta del castillo, y del portón a la torre del homenaje.
  plan.fill({ x0: cx + 2, y0: gateY - 1, x1: walls.x0, y1: gateY + 1 }, style.avenue);
  for (const t of [
    { x: walls.x0 - 1, y: walls.y0 - 1 },
    { x: walls.x1 + 1, y: walls.y0 - 1 },
    { x: walls.x0 - 1, y: walls.y1 + 1 },
    { x: walls.x1 + 1, y: walls.y1 + 1 },
    { x: walls.x0 - 1, y: gateY - 4 },
    { x: walls.x0 - 1, y: gateY + 3 },
  ])
    plan.big(t.x, t.y, 'tower');
  plan.put(walls.x0 + 1, gateY - 2, 'banner');
  plan.put(walls.x0 + 1, gateY + 2, 'banner');

  // La torre del homenaje, al fondo: el salón del trono.
  const keep: Rect = {
    x0: Math.floor((walls.x0 + walls.x1) / 2) + 1,
    y0: walls.y0 + 2,
    x1: walls.x1 - 2,
    y1: walls.y1 - 2,
  };
  plan.fill(keep, Terrain.MarbleDark);
  plan.enclose(keep, STONE, [
    { x: keep.x0, y: gateY },
    { x: keep.x0, y: gateY + 1 },
  ]);
  plan.doubleDoor({ x: keep.x0, y: gateY }, 'y', 'iron-door');
  plan.fill({ x0: walls.x0 + 2, y0: gateY, x1: keep.x0, y1: gateY + 1 }, Terrain.Flagstone);
  // Alfombra roja desde la puerta hasta el trono, entre candelabros y armaduras.
  for (let x = keep.x0 + 1; x <= keep.x1; x++) {
    plan.put(x, gateY, x === keep.x1 ? 'throne' : 'carpet');
    plan.put(x, gateY + 1, 'carpet');
    if ((x - keep.x0) % 3 === 1 && x < keep.x1 - 1) {
      plan.put(x, gateY - 2, 'armor-stand');
      plan.put(x, gateY + 3, 'armor-stand');
    }
    if ((x - keep.x0) % 3 === 2 && x < keep.x1 - 1) {
      plan.put(x, gateY - 1, 'candelabra');
      plan.put(x, gateY + 2, 'candelabra');
    }
  }
  plan.put(keep.x1, gateY - 2, 'banner');
  plan.put(keep.x1, gateY + 3, 'banner');
  plan.put(keep.x1 - 1, gateY - 1, 'chair-w');
  // La biblioteca del rey (pared del norte) y el tesoro (rincón del sur).
  for (let x = keep.x0 + 1; x <= keep.x1; x++) plan.onWall(x, keep.y0, 'bookshelf-x');
  plan.put(keep.x0 + 1, keep.y0 + 1, 'table');
  plan.put(keep.x0 + 2, keep.y0 + 1, 'chair-w');
  for (let x = keep.x1 - 3; x <= keep.x1; x++) plan.put(x, keep.y1, 'chest');
  plan.put(keep.x0 + 1, keep.y1, 'brazier');
  plan.put(keep.x0 + 1, keep.y0 + 2, 'brazier');

  // El comedor, al norte del patio: mesa larga con sillas a los dos lados.
  const hall: Rect = { x0: walls.x0 + 2, y0: walls.y0 + 1, x1: keep.x0 - 3, y1: gateY - 3 };
  if (hall.x1 - hall.x0 >= 6 && hall.y1 - hall.y0 >= 3) {
    plan.fill(hall, Terrain.Wood);
    const door = { x: Math.floor((hall.x0 + hall.x1) / 2), y: hall.y1 + 1 };
    plan.enclose(hall, STONE, [door]);
    plan.ground(door.x, door.y, Terrain.Wood);
    plan.door(door, 'x');
    const tableY = Math.floor((hall.y0 + hall.y1) / 2) + 1;
    for (let x = hall.x0 + 2; x <= hall.x1 - 1; x++) {
      if (x === door.x) continue;
      plan.put(x, tableY, 'table');
      plan.put(x, tableY - 1, 'chair-s');
      plan.put(x, tableY + 1, 'chair-n');
    }
    plan.put(hall.x0 + 1, hall.y0 + 1, 'hearth');
    plan.put(hall.x1, hall.y0 + 1, 'candelabra');
    plan.put(hall.x1, hall.y1, 'keg');
    for (let x = hall.x0 + 1; x <= hall.x1; x += 3) plan.onWall(x, hall.y0, 'bookshelf-x');
  }
  // La barraca de la guardia, al sur del patio: camas, armeros y maniquíes.
  const barracks: Rect = { x0: walls.x0 + 2, y0: gateY + 3, x1: keep.x0 - 3, y1: walls.y1 - 1 };
  if (barracks.x1 - barracks.x0 >= 6 && barracks.y1 - barracks.y0 >= 3) {
    plan.fill(barracks, Terrain.Wood);
    // La puerta, al este (se ve desde el patio).
    const door = { x: barracks.x1 + 1, y: Math.floor((barracks.y0 + barracks.y1) / 2) + 1 };
    plan.enclose(barracks, STONE, [door]);
    plan.ground(door.x, door.y, Terrain.Wood);
    plan.door(door, 'y');
    for (let x = barracks.x0 + 1; x <= barracks.x1; x += 2) plan.put(x, barracks.y1, 'bed');
    plan.put(barracks.x0 + 1, barracks.y0 + 1, 'weapon-rack');
    plan.put(barracks.x0 + 3, barracks.y0 + 1, 'weapon-rack');
    plan.put(barracks.x1, barracks.y0 + 1, 'armor-stand');
    plan.put(barracks.x1 - 1, barracks.y0 + 1, 'armor-stand');
    plan.put(barracks.x1, barracks.y1 - 2, 'chest');
  }
  // El patio: pozo, jardín y un banco, donde no haya paredes del comedor ni de la barraca.
  const yard = (x: number, y: number, kind: StaticKind): void => {
    if (plan.isFree(x, y)) plan.put(x, y, kind);
  };
  yard(keep.x0 - 3, gateY - 1, 'well');
  yard(keep.x0 - 2, walls.y1 - 1, 'oak');
  yard(walls.x0 + 3, gateY - 1, 'flowers');
  yard(keep.x0 - 3, gateY + 2, 'bench-x');
  return {
    name: `Castillo de ${cityName}`,
    x: walls.x0,
    y: walls.y0,
    width: walls.x1 - walls.x0 + 2,
    height: walls.y1 - walls.y0 + 2,
  };
}

/** Parte un barrio en cuadras con calles de dos tiles en medio. */
function blocks(plan: Plan, style: Style, q: Rect, step: number): Rect[] {
  const out: Rect[] = [];
  const xs = cuts(q.x0, q.x1, step);
  const ys = cuts(q.y0, q.y1, step);
  for (let i = 0; i + 1 < xs.length; i++) {
    for (let j = 0; j + 1 < ys.length; j++) {
      const lot: Rect = {
        x0: xs[i] ?? 0,
        y0: ys[j] ?? 0,
        x1: (xs[i + 1] ?? 0) - 3,
        y1: (ys[j + 1] ?? 0) - 3,
      };
      if (lot.x1 - lot.x0 < 4 || lot.y1 - lot.y0 < 4) continue;
      out.push(lot);
    }
  }
  // Calles entre cuadras.
  for (const x of xs.slice(1, -1))
    plan.fill({ x0: x - 2, y0: q.y0, x1: x - 1, y1: q.y1 }, style.street);
  for (const y of ys.slice(1, -1))
    plan.fill({ x0: q.x0, y0: y - 2, x1: q.x1, y1: y - 1 }, style.street);
  return out;
}

function cuts(from: number, to: number, step: number): number[] {
  const n = Math.max(1, Math.round((to - from + 3) / step));
  const length = (to - from + 3) / n;
  return Array.from({ length: n + 1 }, (_, i) => Math.round(from + i * length));
}

/** El piso de adentro de una casa (lo que se camina) y su puerta. */
interface Room extends Rect {
  /** Las paredes y el piso de la casa (en la capital, de piedra o de arenisca). */
  readonly kit: WallKit;
  readonly floor: Terrain;
  readonly door: Position;
  /** El tile de adentro pegado a la puerta (se deja libre). */
  readonly entry: Position;
  /** Filas y columnas de las paredes del norte y del oeste (para colgar bibliotecas). */
  readonly northWall: number;
  readonly westWall: number;
}

/** Una casa en la cuadra, con la puerta hacia la plaza. Devuelve el piso de adentro. */
function building(
  plan: Plan,
  style: Style,
  whole: Rect,
  cx: number,
  cy: number,
  random: SeededRandom,
): Room | null {
  const lot = plan.freePart(whole);
  if (!lot) return null;
  plan.claim(lot);
  if (style.lawless) {
    // En el refugio, una carpa grande de lona (se entra por el sur, sin puerta).
    const c = center(lot);
    const x0 = c.x - 2;
    const y0 = c.y - 2;
    const x1 = c.x + 1;
    const y1 = c.y + 1;
    plan.put(x0, y0, 'canvas-wall-corner');
    for (let x = x0 + 1; x <= x1; x++) plan.put(x, y0, 'canvas-wall-x');
    for (let y = y0 + 1; y <= y1; y++) plan.put(x0, y, 'canvas-wall-y');
    for (let y = y0; y <= y1; y++) plan.put(x1 + 1, y, 'canvas-wall-y');
    for (let x = x0; x <= x1; x++) if (x !== c.x) plan.put(x, y1 + 1, 'canvas-wall-x');
    plan.put(x1 + 1, y1 + 1, 'canvas-wall-post');
    plan.put(c.x + 1, c.y - 1, 'crate');
    plan.put(c.x - 1, c.y - 1, 'stool');
    return {
      kit: style.walls,
      floor: style.floor,
      x0: c.x - 1,
      y0: c.y - 1,
      x1: c.x + 1,
      y1: c.y + 1,
      door: { x: c.x, y: c.y + 1 },
      entry: { x: c.x, y: c.y + 1 },
      northWall: c.y - 2,
      westWall: c.x - 2,
    };
  }
  const w = lot.x1 - lot.x0;
  const h = lot.y1 - lot.y0;
  // Algunas cuadras quedan de jardín, con un árbol, flores y un banco.
  if (random.next() < 0.1) {
    plan.put(lot.x0 + Math.floor(w / 2), lot.y0 + Math.floor(h / 2), style.trees[0] ?? 'oak');
    plan.put(lot.x0 + 1, lot.y1, 'flowers');
    plan.put(lot.x0 + Math.floor(w / 2), lot.y0 + Math.floor(h / 2) + 2, 'bench-x');
    return null;
  }
  const house: Rect = {
    x0: lot.x0,
    y0: lot.y0,
    x1: lot.x0 + Math.max(3, w - 1 - Math.floor(random.next() * 2)),
    y1: lot.y0 + Math.max(3, h - 1 - Math.floor(random.next() * 2)),
  };
  // En la capital hay casas de piedra y de arenisca, mezcladas .
  const sandstone = style.walls === STONE && random.next() < 0.35;
  const kit = sandstone ? SANDSTONE : style.walls;
  const floor = sandstone ? Terrain.Sandstone : style.floor;
  plan.fill(house, floor);
  // La puerta, en una pared que se ve (la del sur o la del este: las del norte
  // y el oeste quedan tapadas por la casa en la vista isométrica). Se prefiere
  // la que mira a la plaza, si afuera hay paso.
  const mid = center(house);
  const towardX = cx - mid.x;
  const towardY = cy - mid.y;
  const outsideOf = (side: 'e' | 's'): Position =>
    side === 'e' ? { x: house.x1 + 2, y: mid.y } : { x: mid.x, y: house.y1 + 2 };
  const open = (p: Position): boolean =>
    plan.isFree(p.x, p.y) && plan.terrain[p.y * plan.width + p.x] !== Terrain.Water;
  const preferred: 'e' | 's' =
    towardX > 0 && (towardY <= 0 || towardX > towardY)
      ? 'e'
      : towardY > 0
        ? 's'
        : w > h
          ? 's'
          : 'e';
  const other: 'e' | 's' = preferred === 'e' ? 's' : 'e';
  const side: 'e' | 's' = open(outsideOf(preferred)) || !open(outsideOf(other)) ? preferred : other;
  const door: Position =
    side === 'e' ? { x: house.x1 + 1, y: mid.y } : { x: mid.x, y: house.y1 + 1 };
  const entry: Position = side === 'e' ? { x: house.x1, y: mid.y } : { x: mid.x, y: house.y1 };
  plan.enclose(house, kit, [door]);
  plan.ground(door.x, door.y, floor);
  plan.door(door, side === 's' ? 'x' : 'y');
  plan.windows(house, kit, door);
  return {
    kit,
    floor,
    x0: house.x0 + 1,
    y0: house.y0 + 1,
    x1: house.x1,
    y1: house.y1,
    door,
    entry,
    northWall: house.y0,
    westWall: house.x0,
  };
}

/** Pone una baldosa floja (y dónde se aparece al volver) en un rincón libre de algunas casas. */
function secretPassages(plan: Plan, spec: CitySpec, homes: readonly Room[], count: number): void {
  let left = count;
  for (const home of homes) {
    if (left === 0) return;
    // Que no sea una casa con escalera (ahí está el lugar de aparecer al bajar).
    if (plan.ascents.some((a) => a.stairs && a.origin.x === home.x0 && a.origin.y === home.y0))
      continue;
    const keep = reserved(home);
    let placed = false;
    for (let y = home.y0; y <= home.y1 && !placed; y++)
      for (let x = home.x0; x <= home.x1 && !placed; x++) {
        if (keep.has(`${x},${y}`) || !plan.isFree(x, y)) continue;
        const back = [
          { x: x + 1, y },
          { x: x - 1, y },
          { x, y: y + 1 },
          { x, y: y - 1 },
        ].find((p) => inRect(home, p.x, p.y) && plan.isFree(p.x, p.y));
        if (!back) continue;
        plan.put(x, y, 'loose-flagstone');
        plan.descents.push({
          kind: 'secret',
          position: { x, y },
          back,
          town: spec.name,
          size: spec.size,
        });
        placed = true;
      }
    if (placed) left--;
  }
}

/** La escalera de las casas de piedra es de piedra; la de las demás, de madera. */
function stoneStairs(room: Room): StaticKind {
  return room.kit === STONE || room.kit === BASALT || room.kit === SANDSTONE
    ? 'stairs-stone'
    : 'stairs-wood';
}

/**
 * Pone la escalera de un edificio con pisos altos, en el rincón del cuarto
 * más lejos de la puerta (antes de amueblarlo, así los muebles la esquivan),
 * y anota la subida para armar los pisos en otro lugar del mapa.
 */
function upstairs(
  plan: Plan,
  spec: CitySpec,
  room: Room,
  use: FloorUse,
  building: string,
  floors: number,
  stairs: StaticKind,
): void {
  const keep = reserved(room);
  const corners: Position[] = [
    { x: room.x0, y: room.y0 },
    { x: room.x1, y: room.y0 },
    { x: room.x0, y: room.y1 },
    { x: room.x1, y: room.y1 },
  ].sort((a, b) => distance(b, room.entry) - distance(a, room.entry));
  for (const at of corners) {
    if (keep.has(`${at.x},${at.y}`) || !plan.isFree(at.x, at.y)) continue;
    const back = [
      { x: at.x + 1, y: at.y },
      { x: at.x - 1, y: at.y },
      { x: at.x, y: at.y + 1 },
      { x: at.x, y: at.y - 1 },
    ].find((p) => inRect(room, p.x, p.y) && plan.isFree(p.x, p.y));
    if (!back) continue;
    plan.put(at.x, at.y, stairs);
    // El lugar donde se aparece al bajar queda libre: se marca con una alfombra que no tapa.
    plan.put(back.x, back.y, 'carpet');
    plan.ascents.push({
      town: spec.name,
      building,
      use,
      stairs,
      position: at,
      back,
      origin: { x: room.x0, y: room.y0 },
      width: room.x1 - room.x0 + 1,
      height: room.y1 - room.y0 + 1,
      offset: { x: at.x - room.x0, y: at.y - room.y0 },
      walls: room.kit,
      floor: room.floor,
      floors,
      roof: roofOf(room),
    });
    return;
  }
}

/**
 * Las casas de piedra tienen azotea con almenas; las de madera, un techo con
 * baranda, de tablas o de tejuelas según la casa.
 */
function roofOf(room: Room): Ascent['roof'] {
  if (room.kit !== LOGS && room.kit !== PLANKS) return 'stone';
  return (room.x0 * 7 + room.y0 * 13) % 5 < 3 ? 'shake' : 'wood';
}

/** El techo plano de una casa de una planta (se ve desde afuera; no se sube). */
function roofOnly(plan: Plan, spec: CitySpec, room: Room): void {
  if (plan.ascents.some((a) => a.origin.x === room.x0 && a.origin.y === room.y0)) return;
  plan.ascents.push({
    town: spec.name,
    building: 'una casa',
    use: 'home',
    stairs: null,
    position: room.entry,
    back: room.entry,
    origin: { x: room.x0, y: room.y0 },
    width: room.x1 - room.x0 + 1,
    height: room.y1 - room.y0 + 1,
    offset: { x: 0, y: 0 },
    walls: room.kit,
    floor: room.floor,
    floors: 0,
    roof: roofOf(room),
  });
}

/** Tiles del piso que no hay que tapar: la entrada y el camino hasta el centro. */
function reserved(room: Room): Set<string> {
  const keep = new Set<string>();
  const c = center(room);
  let { x, y } = room.entry;
  keep.add(`${x},${y}`);
  for (let i = 0; i < 20 && (x !== c.x || y !== c.y); i++) {
    if (x !== c.x) x += Math.sign(c.x - x);
    else y += Math.sign(c.y - y);
    keep.add(`${x},${y}`);
  }
  return keep;
}

/** Pone `kind` en el piso si el tile está libre y no es de paso. */
function furniture(plan: Plan, keep: Set<string>, x: number, y: number, kind: StaticKind): boolean {
  if (keep.has(`${x},${y}`) || !plan.isFree(x, y)) return false;
  plan.put(x, y, kind);
  return true;
}

/** Bibliotecas, estantes o armeros colgados de las paredes del norte y del oeste. */
function alongWalls(
  plan: Plan,
  room: Room,
  north: StaticKind | null,
  west: StaticKind | null,
  every = 1,
): void {
  if (north && room.door.y !== room.northWall)
    for (let x = room.x0; x <= room.x1; x += every) plan.onWall(x, room.northWall, north);
  if (west && room.door.x !== room.westWall)
    for (let y = room.y0; y <= room.y1; y += every) plan.onWall(room.westWall, y, west);
}

/** El ícono del cartel de cada oficio. */
const SHOP_ICON: Partial<Record<NpcRole, ShopSignIcon>> = {
  innkeeper: 'mug',
  banker: 'coins',
  blacksmith: 'anvil',
  mage: 'star',
  healer: 'heart',
  provisioner: 'sack',
  carpenter: 'saw',
  architect: 'house',
  tailor: 'scissors',
  bowyer: 'bow',
  alchemist: 'flask',
  baker: 'bread',
  butcher: 'ham',
  jeweler: 'gem',
  scribe: 'quill',
  fisherman: 'fish',
  shipwright: 'anchor',
  stablemaster: 'horseshoe',
  woodcutter: 'axe',
};

/**
 * Luces colgadas de las paredes de adentro (la del norte y la del oeste, las
 * que se ven): faroles de mano o antorchas, en tramos lisos de pared.
 */
function wallLights(plan: Plan, room: Room, kind: 'wall-lantern' | 'wall-torch', count = 2): void {
  const spots: [number, number, 'x' | 'y'][] = [];
  const midX = Math.floor((room.x0 + room.x1) / 2);
  const midY = Math.floor((room.y0 + room.y1) / 2);
  for (const dx of [0, -1, 1, -2, 2]) spots.push([midX + dx, room.northWall, 'x']);
  for (const dy of [0, -1, 1, 2]) spots.push([room.westWall, midY + dy, 'y']);
  let placed = 0;
  let last: 'x' | 'y' | null = null;
  for (const [x, y, along] of spots) {
    if (placed >= count) break;
    // Una por pared, mientras alcance.
    if (along === last && count > 1) continue;
    if (x < room.x0 && along === 'x') continue;
    if (!plan.bareWall(x, y)) continue;
    plan.onWall(x, y, `${kind}-${along}`);
    placed++;
    last = along;
  }
}

/**
 * Arma el negocio por dentro según el oficio y devuelve dónde atiende la
 * persona: la taberna con mostrador, toneles, mesas con sillas y el hogar;
 * el banco con mostrador y balanza, cofres y alfombra; la herrería con forja,
 * yunque, armeros y maniquíes; la tienda de magia con bibliotecas, estantes
 * de frascos, mesa de alquimia y caldero; la carpintería con banco, caballete
 * y pilas de tablas.
 */
function furnishShop(plan: Plan, role: NpcRole, room: Room, random: SeededRandom): Position {
  const keep = reserved(room);
  const c = center(room);
  const spot = { x: c.x, y: c.y };
  plan.clear(spot.x, spot.y);
  keep.add(`${spot.x},${spot.y}`);
  const put = (x: number, y: number, kind: StaticKind): boolean =>
    furniture(plan, keep, x, y, kind);
  const corners: Position[] = [
    { x: room.x0, y: room.y0 },
    { x: room.x1, y: room.y0 },
    { x: room.x0, y: room.y1 },
    { x: room.x1, y: room.y1 },
  ];
  switch (role) {
    case 'innkeeper': {
      // Toneles detrás del tabernero y el mostrador adelante (con paso por el medio).
      for (let x = spot.x - 2; x <= spot.x + 2; x++) put(x, room.y0, 'keg');
      for (let x = spot.x - 2; x <= spot.x + 2; x++) put(x, spot.y + 1, 'counter');
      // Mesas con sillas a los lados, más adelante.
      for (let y = spot.y + 3; y <= room.y1; y += 3)
        for (let x = room.x0 + 1; x <= room.x1 - 1; x += 4)
          if (put(x, y, (x + y) % 2 ? 'laid-table' : 'table')) {
            put(x - 1, y, 'chair-e');
            put(x + 1, y, 'chair-w');
          }
      put(room.x0, room.y0, 'hearth');
      put(room.x1, room.y0, 'barrel');
      put(room.x1, room.y1, 'bench-y');
      break;
    }
    case 'banker': {
      // Mostrador con balanza adelante, cofres en las esquinas, alfombra y biblioteca.
      for (let x = spot.x - 2; x <= spot.x + 2; x++) put(x, spot.y + 1, 'counter');
      for (const corner of corners) put(corner.x, corner.y, 'chest');
      put(spot.x, spot.y - 1, 'carpet');
      put(room.x0, Math.floor((room.y0 + room.y1) / 2), 'candelabra');
      alongWalls(plan, room, 'bookshelf-x', null, 2);
      break;
    }
    case 'blacksmith': {
      // La forja según el taller: la gran forja (2 × 2) si entra, la de siempre, o una chica.
      const wide = room.x1 - room.x0 >= 5 && room.y1 - room.y0 >= 3;
      const great =
        wide &&
        [0, 1].every((dx) =>
          [0, 1].every(
            (dy) =>
              plan.isFree(room.x0 + dx, room.y0 + dy) &&
              !keep.has(`${room.x0 + dx},${room.y0 + dy}`),
          ),
        );
      if (great) {
        plan.put(room.x0, room.y0, 'great-forge');
        // Ocupa también los otros tres tiles: ahí no va otro mueble.
        for (const [dx, dy] of [
          [1, 0],
          [0, 1],
          [1, 1],
        ] as const)
          keep.add(`${room.x0 + dx},${room.y0 + dy}`);
        put(room.x0 + 3, room.y0 + 1, 'anvil');
      } else {
        put(room.x0, room.y0, room.x1 - room.x0 >= 4 ? 'forge' : 'small-forge');
        put(room.x0 + 2, room.y0 + 1, 'anvil');
      }
      put(room.x1, room.y0, 'weapon-rack');
      put(room.x1, room.y1, 'armor-stand');
      put(room.x1 - 1, room.y1, 'armor-stand');
      put(room.x0, room.y1, 'barrel');
      put(room.x0 + 1, room.y1, 'crate');
      break;
    }
    case 'mage': {
      alongWalls(plan, room, 'bookshelf-x', 'potion-shelf-y');
      for (const dx of [2, -2, 1, -1]) if (put(spot.x + dx, spot.y - 1, 'alchemy-table')) break;
      put(room.x1, room.y1, 'cauldron');
      put(room.x0, room.y1, 'candelabra');
      put(room.x1, room.y0, 'chest');
      put(spot.x, spot.y + 1, 'carpet');
      put(spot.x - 1, spot.y + 1, 'stool');
      break;
    }
    case 'provisioner': {
      // Almacén: mostrador, barriles y cajones con mercadería, y estantes.
      for (let x = spot.x - 1; x <= spot.x + 1; x++) put(x, spot.y + 1, 'counter');
      put(room.x0, room.y0, 'barrel');
      put(room.x0 + 1, room.y0, 'keg');
      put(room.x1, room.y0, 'crate');
      put(room.x1 - 1, room.y0, 'crate');
      put(room.x0, room.y1, 'barrel');
      put(room.x1, room.y1, 'chest');
      alongWalls(plan, room, 'bookshelf-x', null, 3);
      break;
    }
    case 'tailor': {
      // Sastrería: mesa de corte, maniquíes con ropa, rollos de tela y una alfombra.
      put(spot.x - 1, spot.y + 1, 'table');
      put(spot.x + 1, spot.y + 1, 'table');
      put(room.x1, room.y0, 'armor-stand');
      put(room.x1 - 1, room.y0, 'armor-stand');
      put(room.x0, room.y0, 'crate');
      put(room.x0, room.y1, 'chest');
      put(room.x1, room.y1, 'stool');
      put(spot.x, spot.y - 1, 'carpet');
      break;
    }
    case 'shipwright': {
      // Astillero: tablas, rollos de cabo, barriles de brea y una maqueta sobre la mesa.
      put(room.x0, room.y0, 'workbench');
      put(room.x1, room.y0, 'plank-stack');
      put(room.x1, room.y1, 'barrel');
      put(room.x1 - 1, room.y1, 'barrel');
      put(room.x0, room.y1, 'crate');
      put(spot.x + 1, spot.y + 1, 'table');
      break;
    }
    case 'carpenter': {
      put(room.x0, room.y0, 'workbench');
      put(room.x0 + 2, room.y0, 'sawhorse');
      put(room.x1, room.y0, 'plank-stack');
      put(room.x1, room.y1, 'plank-stack');
      put(room.x0, room.y1, 'log-pile');
      put(spot.x + 1, spot.y + 1, 'stool');
      put(room.x1 - 1, room.y1, 'chair-n');
      break;
    }
    case 'alchemist': {
      // Alquimia: mesas con alambiques, estantes de pociones y un caldero humeante.
      alongWalls(plan, room, 'potion-shelf-x', 'potion-shelf-y');
      put(spot.x - 1, spot.y - 1, 'alchemy-table');
      put(spot.x + 1, spot.y - 1, 'alchemy-table');
      put(room.x1, room.y1, 'cauldron');
      put(room.x0, room.y1, 'barrel');
      put(room.x1 - 1, room.y1, 'crate');
      break;
    }
    case 'healer': {
      // Enfermería: camas para los heridos, velas, una alfombra y un estante de remedios.
      for (let y = room.y0; y <= room.y1; y += 2) put(room.x0, y, 'bed');
      put(room.x1, room.y0, 'potion-shelf-y');
      put(room.x1, room.y1, 'candelabra');
      put(spot.x, spot.y + 1, 'carpet');
      put(room.x1 - 1, room.y0, 'chest');
      break;
    }
    case 'bowyer': {
      // Taller de arcos: banco de trabajo, armero con arcos, tablas y troncos.
      put(room.x0, room.y0, 'workbench');
      put(room.x1, room.y0, 'weapon-rack');
      put(room.x1 - 1, room.y0, 'weapon-rack');
      put(room.x0, room.y1, 'log-pile');
      put(room.x1, room.y1, 'plank-stack');
      put(spot.x + 1, spot.y + 1, 'stool');
      break;
    }
    case 'baker': {
      // Panadería: el horno (hogar), mesas con el pan, bolsas de harina y barriles.
      put(room.x0, room.y0, 'hearth');
      put(room.x0 + 1, room.y0, 'hearth');
      for (let x = spot.x - 1; x <= spot.x + 1; x++) put(x, spot.y + 1, 'counter');
      put(room.x1, room.y0, 'barrel');
      put(room.x1, room.y1, 'crate');
      put(room.x0, room.y1, 'table');
      break;
    }
    case 'butcher': {
      // Carnicería: mesa de cortar, barriles con sal, un tonel y el fogón.
      put(spot.x - 1, spot.y + 1, 'table');
      put(spot.x + 1, spot.y + 1, 'counter');
      put(room.x0, room.y0, 'barrel');
      put(room.x0 + 1, room.y0, 'barrel');
      put(room.x1, room.y0, 'keg');
      put(room.x1, room.y1, 'hearth');
      break;
    }
    case 'fisherman': {
      // Pescadería: barriles de pescado salado, cajones y redes colgadas.
      put(room.x0, room.y0, 'barrel');
      put(room.x0 + 1, room.y0, 'barrel');
      put(room.x1, room.y0, 'crate');
      put(room.x1, room.y1, 'crate');
      put(room.x0, room.y1, 'keg');
      put(spot.x + 1, spot.y + 1, 'counter');
      break;
    }
    case 'jeweler': {
      // Joyería: mostrador, cofres cerrados, candelabros y una alfombra fina.
      for (let x = spot.x - 1; x <= spot.x + 1; x++) put(x, spot.y + 1, 'counter');
      put(room.x0, room.y0, 'chest');
      put(room.x1, room.y0, 'chest');
      put(room.x0, room.y1, 'candelabra');
      put(room.x1, room.y1, 'candelabra');
      put(spot.x, spot.y - 1, 'carpet');
      break;
    }
    case 'architect': {
      // El estudio del arquitecto: la mesa con los planos, bibliotecas y un banco de trabajo.
      put(spot.x + 1, spot.y, 'table');
      put(spot.x + 1, spot.y + 1, 'stool');
      put(room.x0, room.y0, 'bookshelf-x');
      put(room.x1, room.y0, 'workbench');
      put(room.x0, room.y1, 'plank-stack');
      put(room.x1, room.y1, 'candelabra');
      break;
    }
    case 'scribe': {
      // Escribanía: bibliotecas en las paredes, mesa con taburete y velas.
      alongWalls(plan, room, 'bookshelf-x', 'bookshelf-y');
      put(spot.x + 1, spot.y, 'table');
      put(spot.x + 1, spot.y + 1, 'stool');
      put(room.x1, room.y1, 'candelabra');
      put(room.x0, room.y1, 'chest');
      break;
    }
    default:
      break;
  }
  // La luz de adentro: antorchas en la herrería, la taberna y la carnicería; faroles en el resto.
  const torches = role === 'blacksmith' || role === 'innkeeper' || role === 'butcher';
  wallLights(plan, room, torches ? 'wall-torch' : 'wall-lantern', room.x1 - room.x0 >= 6 ? 2 : 1);
  // Una mesita con velas en un rincón libre y una maceta junto a la entrada, si hay lugar.
  for (const corner of corners)
    if (
      put(
        corner.x,
        corner.y,
        role === 'innkeeper' || role === 'banker' ? 'candle-table' : 'potted-plant',
      )
    )
      break;
  void random;
  return spot;
}

/**
 * Una casa para vivir: cama con su mesita de velas, ropero, mesa con sillas,
 * cofre y, según la casa, hogar, biblioteca, alfombra, tapiz, plantas y un
 * farol colgado.
 */
function furnishHome(plan: Plan, room: Room, random: SeededRandom, style: Style): void {
  if (style.lawless) return;
  const keep = reserved(room);
  const put = (x: number, y: number, kind: StaticKind): boolean =>
    furniture(plan, keep, x, y, kind);
  // Las casas de familia tienen cama de dos plazas; los que viven solos, de una.
  put(room.x0, room.y0, random.next() < 0.5 ? 'double-bed' : 'bed');
  put(room.x0 + 1, room.y0, 'candle-table');
  put(room.x1, room.y0, random.next() < 0.5 ? 'chest' : 'wardrobe');
  if (room.x1 - room.x0 >= 4)
    put(room.x1 - 1, room.y0, random.next() < 0.5 ? 'wardrobe' : 'barrel');
  const tx = Math.min(room.x1 - 1, room.x0 + 2);
  const ty = Math.min(room.y1, room.y0 + 2);
  if (put(tx, ty, room.x0 % 3 ? 'laid-table' : 'table')) {
    put(tx - 1, ty, 'chair-e');
    put(tx + 1, ty, 'chair-w');
  }
  if (random.next() < 0.5) put(room.x0, room.y1, 'hearth');
  else put(room.x0, room.y1, 'crate');
  put(room.x1, room.y1, random.next() < 0.6 ? 'potted-plant' : 'carpet');
  if (random.next() < 0.4) alongWalls(plan, room, 'bookshelf-x', null, 3);
  // Un tapiz en la pared del oeste, en las casas de los barrios buenos.
  if (random.next() < 0.5) {
    const y = Math.floor((room.y0 + room.y1) / 2) + 1;
    if (plan.bareWall(room.westWall, y)) plan.onWall(room.westWall, y, 'tapestry-y');
  }
  wallLights(plan, room, 'wall-lantern', 1);
}

/** A qué se dedica la familia: qué se ve en su casa, en orden de importancia. */
const HOUSEHOLDS: readonly (readonly StaticKind[])[] = [
  ['cradle', 'washstand', 'stool'],
  ['spinning-wheel', 'washstand', 'potted-plant'],
  ['keg', 'crate', 'washstand'],
  ['workbench', 'plank-stack', 'washstand'],
  ['washstand', 'potted-plant', 'chest'],
];

/**
 * Lo que hace distinta a cada casa: las cosas de la familia contra las
 * paredes, vajilla y cuadros colgados, y una alfombra en el medio. Sortea con
 * su propia semilla, así el resto de la ciudad queda como estaba.
 */
function homeComforts(plan: Plan, room: Room): void {
  const random = new SeededRandom(room.x0 * 7919 + room.y0 * 104_729);
  const keep = reserved(room);
  const spots: Position[] = [];
  for (let y = room.y0; y <= room.y1; y++)
    for (let x = room.x0; x <= room.x1; x++)
      if (x === room.x0 || x === room.x1 || y === room.y0 || y === room.y1) spots.push({ x, y });
  const things = HOUSEHOLDS[Math.floor(random.next() * HOUSEHOLDS.length)] ?? [];
  const wanted = Math.min(things.length, spots.length > 16 ? 3 : 2);
  for (const kind of things.slice(0, wanted)) {
    const start = Math.floor(random.next() * spots.length);
    for (let i = 0; i < spots.length; i++) {
      const at = spots[(start + i) % spots.length];
      if (!at || keep.has(`${at.x},${at.y}`) || !plan.isFree(at.x, at.y)) continue;
      if (!staysOpen(plan, room, at)) continue;
      plan.put(at.x, at.y, kind);
      break;
    }
  }
  const c = center(room);
  if (plan.isFree(c.x, c.y)) plan.put(c.x, c.y, 'rug');
  // En las paredes del fondo, que son las que se ven: la vajilla y un cuadro.
  const hang = (along: 'x' | 'y', kind: 'dish-shelf' | 'painting'): boolean => {
    const from = along === 'x' ? room.x0 : room.y0;
    const to = along === 'x' ? room.x1 : room.y1;
    const shift = Math.floor(random.next() * (to - from + 1));
    for (let i = 0; i <= to - from; i++) {
      const t = from + ((shift + i) % (to - from + 1));
      const [x, y] = along === 'x' ? [t, room.northWall] : [room.westWall, t];
      if (!plan.bareWall(x, y)) continue;
      plan.onWall(x, y, `${kind}-${along}`);
      return true;
    }
    return false;
  };
  const first = random.next() < 0.5 ? 'x' : 'y';
  const second = first === 'x' ? 'y' : 'x';
  if (!hang(first, 'dish-shelf')) hang(second, 'dish-shelf');
  if (random.next() < 0.7) hang(second, 'painting');
}

/** ¿Se puede seguir llegando a todo el cuarto si se ocupa `at`? */
function staysOpen(plan: Plan, room: Room, at: Position): boolean {
  const open = new Set<string>();
  for (let y = room.y0; y <= room.y1; y++)
    for (let x = room.x0; x <= room.x1; x++)
      if (plan.isFree(x, y) && (x !== at.x || y !== at.y)) open.add(`${x},${y}`);
  const pending = [room.entry];
  open.delete(`${room.entry.x},${room.entry.y}`);
  for (let p = pending.pop(); p; p = pending.pop())
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const)
      if (open.delete(`${p.x + dx},${p.y + dy}`)) pending.push({ x: p.x + dx, y: p.y + dy });
  return open.size === 0;
}

/**
 * Una casa abandonada: los muebles que quedaron, rotos y llenos de telarañas,
 * escombros en el piso, un agujero en la pared del fondo y huesos de algún
 * animal. Sin techo: se derrumbó.
 */
function furnishAbandoned(plan: Plan, room: Room, random: SeededRandom): void {
  const keep = reserved(room);
  const put = (x: number, y: number, kind: StaticKind): boolean =>
    furniture(plan, keep, x, y, kind);
  for (const [x, y] of [
    [room.x0, room.y0],
    [room.x1, room.y0],
    [room.x0, room.y1],
  ] as const)
    put(x, y, 'cobweb');
  put(room.x1, room.y1, 'chest');
  put(room.x0 + 1, room.y0, 'bed');
  for (let i = 0; i < 4; i++) {
    const x = room.x0 + Math.floor(random.next() * (room.x1 - room.x0 + 1));
    const y = room.y0 + Math.floor(random.next() * (room.y1 - room.y0 + 1));
    put(x, y, i === 0 ? 'bones' : i === 1 ? 'stool' : 'rubble');
  }
  // La pared del norte se vino abajo en un tramo: se puede entrar por ahí.
  const hole = room.x0 + Math.floor((room.x1 - room.x0) / 2);
  if (hole !== room.door.x) plan.put(hole, room.northWall, 'rubble');
  for (let x = room.x0; x <= room.x1; x++)
    for (let y = room.y0; y <= room.y1; y++)
      if (plan.isFree(x, y) && random.next() < 0.18) plan.ground(x, y, Terrain.Dirt);
}

/**
 * El cementerio: reja de hierro (o una cerca, en el refugio), tumbas en
 * hileras, una cripta al fondo y árboles secos. Es zona sin protección: los
 * no-muertos que viven ahí atacan a quien entre.
 */
function buildGraveyard(plan: Plan, r: Rect, spec: CitySpec, random: SeededRandom): RegionData {
  plan.claim(r);
  const inside: Rect = { x0: r.x0 + 1, y0: r.y0 + 1, x1: r.x1 - 1, y1: r.y1 - 1 };
  plan.fill(inside, Terrain.Dirt);
  const gate = { x: inside.x0, y: Math.floor((inside.y0 + inside.y1) / 2) };
  const fence: WallKit =
    spec.style === 'bandit'
      ? FENCE
      : {
          x: 'iron-fence-x',
          y: 'iron-fence-y',
          corner: 'iron-fence-corner',
          post: 'iron-fence-post',
        };
  plan.enclose(inside, fence, [gate]);
  plan.big(inside.x1 - 2, inside.y0 + 1, 'crypt');
  // Frente a la puerta de la cripta se baja (el camino hasta ahí queda libre).
  const door = { x: inside.x1, y: inside.y0 + 3 };
  const path = (x: number, y: number): boolean =>
    y === gate.y || (x === door.x && y >= door.y) || (y === door.y && x >= door.x - 1);
  for (let y = inside.y0 + 2; y <= inside.y1 - 1; y += 2)
    for (let x = inside.x0 + 2; x <= inside.x1 - 1; x += 2) {
      if (!plan.isFree(x, y) || !plan.isFree(x + 1, y) || path(x, y) || path(x + 1, y)) continue;
      const roll = random.next();
      if (roll < 0.62) plan.put(x, y, 'gravestone');
      else if (roll < 0.68) plan.put(x, y, 'dead-tree');
      else if (roll < 0.76) plan.put(x, y, 'bones');
      else if (roll < 0.8) plan.put(x, y, 'sarcophagus');
    }
  plan.clear(door.x, door.y);
  plan.descents.push({ kind: 'crypt', position: door, town: spec.name, size: spec.size });
  // Los no-muertos viven entre las tumbas.
  const open: Position[] = [];
  for (let y = inside.y0 + 1; y <= inside.y1; y++)
    for (let x = inside.x0 + 1; x <= inside.x1; x++)
      if (plan.isFree(x, y) && !(x === door.x && y === door.y)) open.push({ x, y });
  for (const [i, kind] of GRAVEYARD[spec.size].entries()) {
    const spot = open[Math.floor(((i + 0.5) / GRAVEYARD[spec.size].length) * open.length)];
    if (spot) plan.lairs.push({ kind, position: spot });
  }
  return {
    name: `Cementerio de ${spec.name}`,
    x: r.x0,
    y: r.y0,
    width: r.x1 - r.x0 + 1,
    height: r.y1 - r.y0 + 1,
    wild: true,
  };
}

/**
 * La caballeriza afuera de la muralla: un establo de piso de paja con fardos
 * apilados, el caballerizo adentro, palenques para atar los caballos junto al
 * camino y un corral con bebederos y paja.
 */
function buildStable(
  plan: Plan,
  style: Style,
  r: Rect,
  spec: CitySpec,
  random: SeededRandom,
): void {
  if (r.x1 - r.x0 < 14 || r.y1 - r.y0 < 8) return;
  plan.claim(r);
  // El establo, pegado al camino del sur.
  const barn: Rect = { x0: r.x1 - 9, y0: r.y0 + 1, x1: r.x1 - 2, y1: r.y0 + 6 };
  plan.fill(barn, Terrain.Dirt);
  const door = { x: barn.x1 + 1, y: barn.y0 + 3 };
  plan.enclose(barn, style.walls, [door, { x: door.x, y: door.y + 1 }]);
  plan.doubleDoor(door, 'y');
  plan.windows(barn, style.walls, door);
  plan.ground(door.x, door.y, Terrain.Dirt);
  plan.ground(door.x, door.y + 1, Terrain.Dirt);
  plan.shopSign(door, 'horseshoe');
  wallLights(
    plan,
    {
      ...barn,
      x0: barn.x0 + 1,
      y0: barn.y0 + 1,
      door,
      entry: door,
      kit: style.walls,
      floor: Terrain.Dirt,
      northWall: barn.y0,
      westWall: barn.x0,
    },
    'wall-lantern',
    1,
  );
  plan.npcs.push({
    role: 'stablemaster',
    position: { x: barn.x1 - 1, y: barn.y0 + 3 },
    ...named(spec, 'stablemaster'),
  });
  // Adentro: fardos contra las paredes, paja suelta y un bebedero.
  for (let x = barn.x0 + 1; x <= barn.x1; x += 1)
    plan.put(x, barn.y0 + 1, x % 3 === 0 ? 'hay-bale' : 'hay-bale');
  plan.put(barn.x0 + 1, barn.y1, 'water-trough');
  for (let x = barn.x0 + 2; x <= barn.x1 - 2; x += 2) plan.put(x, barn.y1 - 1, 'hay-pile');
  plan.put(barn.x0 + 1, barn.y0 + 3, 'barrel');
  plan.put(barn.x0 + 1, barn.y0 + 4, 'hay-bale');
  // Palenques afuera, mirando al camino, con un bebedero.
  for (const y of [barn.y0, barn.y1 + 2]) plan.put(barn.x1 + 3, y, 'hitching-post');
  plan.put(barn.x1 + 3, barn.y1, 'water-trough');
  // El corral: cerca, paja, bebederos y algún fardo.
  const pen: Rect = { x0: r.x0 + 1, y0: r.y0 + 1, x1: barn.x0 - 3, y1: r.y1 - 1 };
  plan.fill(pen, Terrain.Dirt);
  plan.enclose(pen, FENCE, [{ x: pen.x1 + 1, y: Math.floor((pen.y0 + pen.y1) / 2) }]);
  plan.put(pen.x0 + 2, pen.y0 + 2, 'water-trough');
  plan.put(pen.x1 - 1, pen.y1 - 1, 'water-trough');
  for (let i = 0; i < 8; i++) {
    const x = pen.x0 + 1 + Math.floor(random.next() * (pen.x1 - pen.x0));
    const y = pen.y0 + 1 + Math.floor(random.next() * (pen.y1 - pen.y0));
    if (plan.isFree(x, y)) plan.put(x, y, i < 6 ? 'hay-pile' : 'hay-bale');
  }
}

/**
 * La casa del leñador, afuera de la muralla entre los árboles: cabaña con
 * cama y hogar, y en el patio pilas de leños, un tocón con el hacha clavada,
 * un caballete y el leñador con su camisa a cuadros.
 */
function buildWoodcutter(
  plan: Plan,
  style: Style,
  r: Rect,
  spec: CitySpec,
  random: SeededRandom,
): void {
  if (r.x1 - r.x0 < 12 || r.y1 - r.y0 < 9) return;
  plan.claim(r);
  const cabin: Rect = { x0: r.x0 + 1, y0: r.y0 + 1, x1: r.x0 + 6, y1: r.y0 + 5 };
  plan.fill(cabin, Terrain.Wood);
  const door = { x: cabin.x1 + 1, y: cabin.y0 + 2 };
  plan.enclose(cabin, LOGS, [door]);
  plan.door(door, 'y');
  plan.windows(cabin, LOGS, door);
  plan.ground(door.x, door.y, Terrain.Wood);
  plan.shopSign(door, 'axe');
  plan.put(cabin.x0 + 1, cabin.y0 + 1, 'bed');
  plan.put(cabin.x0 + 1, cabin.y1, 'hearth');
  plan.put(cabin.x1, cabin.y0 + 1, 'table');
  plan.put(cabin.x1 - 1, cabin.y0 + 1, 'chair-e');
  plan.put(cabin.x1, cabin.y1, 'barrel');
  // El patio.
  const yard: Rect = { x0: cabin.x1 + 2, y0: r.y0 + 1, x1: r.x1 - 1, y1: r.y1 - 1 };
  plan.fill(yard, Terrain.Dirt);
  plan.put(yard.x0 + 1, yard.y0, 'log-pile');
  plan.put(yard.x0 + 3, yard.y0, 'log-pile');
  plan.put(yard.x1, yard.y0 + 1, 'log-pile');
  plan.put(yard.x0 + 3, yard.y0 + 3, 'stump-axe');
  plan.put(yard.x1 - 1, yard.y1, 'sawhorse');
  plan.put(yard.x0, yard.y1, 'plank-stack');
  plan.npcs.push({
    role: 'woodcutter',
    position: { x: yard.x0 + 2, y: yard.y0 + 3 },
    ...named(spec, 'woodcutter'),
  });
  // Árboles alrededor de la casa.
  for (let i = 0; i < 10; i++) {
    const x = r.x0 + Math.floor(random.next() * (r.x1 - r.x0 + 1));
    const y = r.y1 - Math.floor(random.next() * 2);
    if (plan.isFree(x, y) && !inRect(yard, x, y) && !inRect(cabin, x, y))
      plan.put(x, y, style.trees[i % style.trees.length] ?? 'oak');
  }
}

/** Huertas afuera de la muralla: surcos de tierra con plantas y un aljibe. */
function buildFields(plan: Plan, style: Style, r: Rect, random: SeededRandom): void {
  if (style.lawless || r.x1 - r.x0 < 6 || r.y1 - r.y0 < 6) return;
  plan.claim(r);
  const field: Rect = { x0: r.x0 + 1, y0: r.y0 + 1, x1: r.x1 - 1, y1: r.y1 - 1 };
  for (let y = field.y0; y <= field.y1; y++)
    for (let x = field.x0; x <= field.x1; x++) {
      plan.ground(x, y, y % 2 === 0 ? Terrain.Dirt : Terrain.Mud);
      if (y % 2 === 1 && random.next() < 0.7) plan.put(x, y, 'tall-grass');
    }
  plan.clear(field.x0, field.y0);
  plan.put(field.x0, field.y0, 'well');
}

function range(from: number, to: number): number[] {
  return Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => from + i);
}

function named(spec: CitySpec, role: NpcRole): { name?: string } {
  const name = spec.people?.[role];
  return name ? { name } : {};
}

function center(r: Rect): Position {
  return { x: Math.floor((r.x0 + r.x1) / 2), y: Math.floor((r.y0 + r.y1) / 2) };
}

function distance(a: Position, b: Position): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function inRect(r: Rect, x: number, y: number): boolean {
  return x >= r.x0 && y >= r.y0 && x <= r.x1 && y <= r.y1;
}

function onStreet(plan: Plan, x: number, y: number, style: Style): boolean {
  const t = plan.terrain[y * plan.width + x];
  return (
    t === style.avenue &&
    (Math.abs(x - Math.floor(plan.width / 2)) <= 1 ||
      Math.abs(y - Math.floor(plan.height / 2)) <= 1)
  );
}
