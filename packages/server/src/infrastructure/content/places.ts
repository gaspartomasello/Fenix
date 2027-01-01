import type { CreatureKind } from '@fenix/shared/creatures/creature-catalog';
import type { NpcRole } from '@fenix/shared/economy/vendors';
import type { Position } from '@fenix/shared/geometry/position';
import type { StaticKind, StaticPlacement } from '@fenix/shared/world/statics';
import { TERRAINS, Terrain, isWater } from '@fenix/shared/world/terrain';
import { TileMap, type RegionData } from '@fenix/shared/world/tile-map';
import { SeededRandom } from '../system/seeded-random';
import { HungStatics } from './hung-statics';
import { shapeMountains } from './mountains';
import { type Biome, type Continent, wanderField } from './procedural-map';
import { type Destination, buildRoadNetwork } from './road-network';
import { cheapestPath, curvePath, straighten } from './roads';

/** Un lugar con nombre en las tierras salvajes, con quienes viven ahí. */
export interface Place {
  readonly name: string;
  readonly region: RegionData;
  readonly center: Position;
  readonly creatures: readonly { kind: CreatureKind; home: Position }[];
}

/** Alguien que vive en un lugar (el granjero y su familia). */
export interface PlaceNpc {
  readonly role: NpcRole;
  readonly position: Position;
  readonly name?: string;
}

/** El continente con sus lugares, la boca de la cueva y las criaturas ubicadas. */
export interface PopulatedContinent extends Continent {
  readonly places: readonly Place[];
  /** La boca de la Cueva del Lamento (solo en el continente principal). */
  readonly caveEntrance: Position | null;
  /** La boca del calabozo de hielo, en la nieve del norte (solo en el continente principal). */
  readonly iceEntrance: Position | null;
  /** La escalinata de la Tumba de los Reyes, en el desierto (solo en el continente principal). */
  readonly tombEntrance: Position | null;
  /** Criaturas de las tierras salvajes: las de cada bioma y las de cada lugar. */
  readonly homes: readonly { kind: CreatureKind; home: Position }[];
}

type Plan = (site: Site) => void;

/** Un lugar a construir: dónde, cuánto mide y en qué bioma. */
interface PlaceSpec {
  readonly name: string;
  readonly biomes: readonly Biome[];
  readonly radius: number;
  /** Distancia a la capital (tiles). */
  readonly from: number;
  readonly to: number;
  /** Debe tocar el mar (el faro). */
  readonly coast?: boolean;
  /** Cerca de otro pueblo en vez de la capital. */
  readonly near?: string;
  readonly build: Plan;
  /** Se llega por un camino antiguo del imperio (empedrado gastado), no por un sendero. */
  readonly oldRoad?: boolean;
  readonly creatures: readonly (readonly [CreatureKind, number])[];
}

/** Herramientas para construir dentro de un lugar. */
interface Site {
  readonly center: Position;
  readonly radius: number;
  readonly random: SeededRandom;
  ground(x: number, y: number, terrain: Terrain): void;
  put(x: number, y: number, kind: StaticKind): void;
  /** ¿Es mar abierto? */
  ocean(x: number, y: number): boolean;
  /** Pone algo sobre el agua sin secarla (un barco amarrado). */
  moor(x: number, y: number, kind: StaticKind): void;
  /** Alguien que vive ahí. */
  npc(x: number, y: number, role: NpcRole, name?: string): void;
  /** Levanta el suelo `levels` escalones sobre lo que había (gradas, terrazas). */
  raise(x: number, y: number, levels: number): void;
  /** ¿Ya hay algo puesto en el tile? */
  has(x: number, y: number): boolean;
}

/**
 * Lugares del continente. Cada uno tiene su construcción (con objetos del
 * juego) y sus habitantes; quedan como zonas con nombre que no protegen.
 */
const PLACES: readonly PlaceSpec[] = [
  {
    name: 'Campamento de los Colmillos',
    biomes: ['forest', 'grassland', 'meadow', 'savanna'],
    radius: 6,
    from: 38,
    to: 80,
    creatures: [
      ['orc', 5],
      ['troll', 1],
    ],
    build(site) {
      const { x, y } = site.center;
      disk(site, 5, Terrain.Dirt);
      site.put(x, y, 'campfire');
      // Empalizada con el portón al sur, y adentro las carpas de los orcos.
      stockade(site, 6);
      for (const [dx, dy] of [
        [-4, -4],
        [2, -4],
        [-4, 2],
        [2, 2],
      ] as const)
        tentAt(site, x + dx, y + dy, ['bones', 'crate']);
      for (const [dx, dy, kind] of [
        [0, -4, 'crate'],
        [-1, 4, 'barrel'],
        [5, 0, 'bones'],
        [-5, 0, 'crate'],
      ] as const)
        site.put(x + dx, y + dy, kind);
    },
  },
  {
    name: 'Torre Hueca',
    biomes: ['swamp'],
    radius: 6,
    from: 30,
    to: 64,
    near: 'Junco Verde',
    creatures: [
      ['lich', 1],
      ['skeleton-mage', 2],
      ['skeleton', 2],
    ],
    oldRoad: true,
    build(site) {
      // La tierra alrededor de la torre del liche está corrompida.
      corrupt(site, 6);
      ruin(site, 4, 0.45);
      site.put(site.center.x, site.center.y, 'brazier');
    },
  },
  {
    name: 'Cementerio Viejo',
    biomes: ['grassland', 'forest', 'meadow', 'plains'],
    radius: 6,
    from: 40,
    to: 72,
    creatures: [['skeleton', 5]],
    build(site) {
      const { x, y } = site.center;
      for (let dy = -5; dy <= 4; dy++)
        for (let dx = -6; dx <= 5; dx++) site.ground(x + dx, y + dy, Terrain.Grass);
      railing(site, { x0: x - 6, y0: y - 5, x1: x + 6, y1: y + 5 }, FENCE_KIT, [{ x, y: y + 5 }]);
      for (let dy = -3; dy <= 3; dy += 2)
        for (let dx = -4; dx <= 3; dx += 2)
          if (site.random.next() < 0.8) site.put(x + dx, y + dy, 'gravestone');
      site.put(x - 5, y - 4, 'dead-tree');
      site.put(x + 4, y + 4, 'dead-tree');
      site.put(x, y + 6, 'lamp');
    },
  },
  {
    name: 'Faro del Cabo',
    biomes: ['beach', 'grassland', 'forest', 'meadow', 'plains'],
    radius: 4,
    from: 40,
    to: 160,
    coast: true,
    creatures: [],
    build(site) {
      const { x, y } = site.center;
      // El faro ocupa 2 × 2 tiles, sobre una explanada de piedra.
      for (let dy = -2; dy <= 3; dy++)
        for (let dx = -2; dx <= 3; dx++) site.ground(x + dx, y + dy, Terrain.Stone);
      site.put(x, y, 'lighthouse');
      site.put(x + 3, y + 2, 'barrel');
      site.put(x - 1, y + 3, 'crate');
    },
  },
  {
    name: 'Refugio Helado',
    biomes: ['snow', 'tundra'],
    radius: 4,
    from: 50,
    to: 220,
    creatures: [
      ['wolf', 3],
      ['troll', 1],
    ],
    build(site) {
      const { x, y } = site.center;
      for (let dy = -2; dy <= 2; dy++)
        for (let dx = -2; dx <= 2; dx++) site.ground(x + dx, y + dy, Terrain.Dirt);
      site.put(x, y, 'campfire');
      site.put(x + 2, y + 1, 'crate');
      site.put(x - 1, y + 2, 'bones');
      for (const [dx, dy] of [
        [-4, -3],
        [4, -4],
        [-4, 3],
        [3, 4],
      ] as const)
        site.put(x + dx, y + dy, 'snow-pine');
      tentAt(site, x - 4, y - 3, ['bed', 'chest']);
      tentAt(site, x + 1, y - 4, ['bed', 'barrel']);
    },
  },
  {
    name: 'Cráter Humeante',
    biomes: ['badlands', 'desert', 'foothill', 'savanna'],
    radius: 7,
    from: 50,
    to: 200,
    creatures: [
      ['troll', 2],
      ['orc', 2],
    ],
    build(site) {
      // Un cráter de ceniza con una laguna de lava en el centro.
      const { x, y } = site.center;
      for (let dy = -7; dy <= 7; dy++)
        for (let dx = -7; dx <= 7; dx++) {
          const d = Math.hypot(dx, dy) + site.random.next() * 1.6;
          if (d <= 3.6) site.ground(x + dx, y + dy, Terrain.Lava);
          else if (d <= 7) site.ground(x + dx, y + dy, Terrain.Ash);
        }
      for (let i = 0; i < 7; i++) {
        const a = site.random.next() * Math.PI * 2;
        const r = 4 + site.random.next() * 2.5;
        site.put(
          x + Math.round(Math.cos(a) * r),
          y + Math.round(Math.sin(a) * r),
          i % 3 === 0 ? 'dead-tree' : 'boulder',
        );
      }
    },
  },
  {
    name: 'Ruinas del Sol',
    biomes: ['desert', 'badlands'],
    oldRoad: true,
    radius: 6,
    from: 40,
    to: 180,
    creatures: [
      ['giant-spider', 3],
      ['skeleton', 3],
    ],
    build(site) {
      ruin(site, 5, 0.5);
      for (let i = 0; i < 6; i++) {
        const a = site.random.next() * Math.PI * 2;
        site.put(
          site.center.x + Math.round(Math.cos(a) * 7),
          site.center.y + Math.round(Math.sin(a) * 7),
          'cactus',
        );
      }
    },
  },
  {
    name: 'Granja de los Olmos',
    biomes: ['grassland', 'meadow', 'plains', 'forest'],
    radius: 8,
    from: 24,
    to: 46,
    creatures: [
      ['cow', 2],
      ['sheep', 3],
    ],
    build(site) {
      farmstead(site, PLANK_KIT, 'Eusebio el granjero', 'Rufina');
    },
  },
  {
    name: 'Chacra del Molino',
    biomes: ['grassland', 'meadow', 'plains', 'forest', 'savanna'],
    radius: 8,
    from: 20,
    to: 40,
    near: 'Roca Alta',
    creatures: [
      ['goat', 2],
      ['cow', 1],
    ],
    build(site) {
      farmstead(site, LOG_KIT, 'Venancia la granjera', 'Ciriaco');
    },
  },
  {
    name: 'Granja del Arroyo',
    biomes: ['grassland', 'meadow', 'plains', 'forest', 'swamp'],
    radius: 8,
    from: 20,
    to: 40,
    near: 'Junco Verde',
    creatures: [
      ['sheep', 2],
      ['goat', 1],
    ],
    build(site) {
      farmstead(site, PLANK_KIT, 'Anselmo el granjero', 'Jacinta');
    },
  },
  {
    name: 'Casa del Ermitaño',
    biomes: ['forest', 'jungle', 'swamp', 'grassland'],
    radius: 6,
    from: 34,
    to: 90,
    creatures: [
      ['zombie', 1],
      ['rat', 2],
    ],
    build(site) {
      // Una cabaña de troncos abandonada en el bosque: sin techo, con la puerta
      // abierta, telarañas, huesos y un cofre olvidado.
      const { x, y } = site.center;
      for (let dy = -6; dy <= 6; dy++)
        for (let dx = -6; dx <= 6; dx++)
          if (Math.hypot(dx, dy) > 4 && site.random.next() < 0.08)
            site.put(x + dx, y + dy, site.random.next() < 0.5 ? 'dead-tree' : 'weeds');
      const room = cabin(site, { x0: x - 3, y0: y - 2, x1: x + 2, y1: y + 2 }, LOG_KIT, 0.25);
      site.put(room.door.x, room.door.y, 'door-x-open');
      site.put(room.x0, room.y0, 'cobweb');
      site.put(room.x1, room.y0, 'cobweb');
      site.put(room.x0, room.y0 + 1, 'bed');
      site.put(room.x1, room.y1, 'chest');
      site.put(room.x0 + 2, room.y0 + 1, 'bones');
      site.put(room.x0 + 1, room.y1, 'rubble');
      site.put(room.x1 - 1, room.y0, 'bookshelf-x');
      site.put(x + 4, y + 4, 'gravestone');
    },
  },
  {
    name: 'Granja Quemada',
    biomes: ['grassland', 'meadow', 'plains', 'savanna', 'badlands'],
    radius: 7,
    from: 40,
    to: 110,
    creatures: [
      ['ghoul', 2],
      ['skeleton', 1],
    ],
    build(site) {
      // Lo que quedó de una granja después del incendio: paredes a medio caer,
      // ceniza, escombros, el pozo y los árboles secos del huerto.
      const { x, y } = site.center;
      for (let dy = -6; dy <= 6; dy++)
        for (let dx = -6; dx <= 6; dx++)
          if (Math.hypot(dx, dy) + site.random.next() * 2 < 5.5)
            site.ground(x + dx, y + dy, Terrain.Ash);
      const room = cabin(site, { x0: x - 3, y0: y - 3, x1: x + 2, y1: y + 1 }, PLANK_KIT, 0.45);
      for (let i = 0; i < 6; i++) {
        const rx = room.x0 + Math.floor(site.random.next() * (room.x1 - room.x0 + 1));
        const ry = room.y0 + Math.floor(site.random.next() * (room.y1 - room.y0 + 1));
        site.put(rx, ry, i % 3 === 0 ? 'bones' : 'rubble');
      }
      site.put(room.x1, room.y0, 'chest');
      site.put(x + 4, y - 4, 'well');
      for (const [dx, dy] of [
        [-5, 4],
        [-3, 5],
        [4, 3],
        [5, 5],
      ] as const)
        site.put(x + dx, y + dy, 'dead-tree');
    },
  },
  {
    name: 'Capilla Olvidada',
    biomes: ['forest', 'grassland', 'meadow', 'plains', 'tundra'],
    radius: 6,
    from: 50,
    to: 140,
    oldRoad: true,
    creatures: [
      ['skeleton', 2],
      ['skeleton-mage', 1],
    ],
    build(site) {
      // Una capilla de piedra en ruinas: columnas caídas, bancos rotos, velas
      // apagadas y tumbas sin nombre detrás.
      const { x, y } = site.center;
      const room = cabin(site, { x0: x - 3, y0: y - 4, x1: x + 3, y1: y + 2 }, STONE_KIT, 0.35);
      for (let ry = room.y0 + 2; ry <= room.y1 - 1; ry += 2) {
        site.put(room.x0 + 1, ry, 'bench-x');
        site.put(room.x1 - 1, ry, site.random.next() < 0.5 ? 'bench-x' : 'rubble');
      }
      site.put(x, room.y0, 'candelabra');
      site.put(room.x0, room.y0, 'cobweb');
      site.put(room.x1, room.y0, 'fallen-column');
      site.put(x - 1, room.y0, 'column');
      site.put(x + 1, room.y0, 'column');
      for (const dx of [-4, -2, 2, 4]) site.put(x + dx, y + 5, 'gravestone');
    },
  },
  {
    name: 'Muelle de Puerto Ceniza',
    biomes: ['beach', 'grassland', 'forest', 'meadow', 'plains'],
    radius: 5,
    from: 8,
    to: 22,
    coast: true,
    creatures: [],
    build(site) {
      harbor(site, 'ship');
    },
  },
  {
    name: 'Muelle de Puerto Brasa',
    biomes: [
      'beach',
      'badlands',
      'desert',
      'savanna',
      'grassland',
      'wasteland',
      'plains',
      'foothill',
      'jungle',
      'forest',
      'meadow',
    ],
    radius: 5,
    from: 6,
    to: 32,
    near: 'Puerto Brasa',
    coast: true,
    creatures: [],
    build(site) {
      harbor(site, 'ship');
    },
  },
  {
    name: 'Cala de los Piratas',
    biomes: ['beach', 'jungle', 'grassland', 'forest', 'savanna', 'plains'],
    radius: 6,
    from: 110,
    to: 420,
    coast: true,
    creatures: [
      ['pirate', 5],
      ['corsair', 2],
    ],
    build(site) {
      const { x, y } = site.center;
      disk(site, 5, Terrain.Sand);
      harbor(site, 'pirate-ship');
      site.put(x, y, 'campfire');
      tentAt(site, x - 4, y - 4, ['bed', 'keg']);
      tentAt(site, x + 2, y - 5, ['bed', 'chest']);
      site.put(x - 2, y + 3, 'chest');
      site.put(x + 3, y + 2, 'keg');
      site.put(x + 4, y + 1, 'barrel');
      site.put(x - 4, y + 1, 'crate');
      site.put(x + 1, y + 4, 'bones');
    },
  },
  {
    name: 'Campamento Bárbaro',
    biomes: ['snow', 'tundra', 'foothill'],
    radius: 6,
    from: 70,
    to: 320,
    creatures: [['barbarian', 6]],
    build(site) {
      const { x, y } = site.center;
      disk(site, 5, Terrain.Dirt);
      site.put(x, y, 'campfire');
      // Empalizada de troncos con el portón al sur.
      stockade(site, 6);
      for (const [dx, dy] of [
        [-4, -4],
        [2, -4],
        [2, 2],
        [-4, 2],
      ] as const)
        tentAt(site, x + dx, y + dy, ['bed', 'weapon-rack']);
      site.put(x - 1, y - 1, 'bones');
      site.put(x + 5, y, 'log-pile');
      site.put(x - 5, y, 'stump-axe');
    },
  },
  {
    name: 'Guarida de Bandoleros',
    biomes: ['forest', 'grassland', 'plains', 'meadow'],
    radius: 5,
    from: 30,
    to: 140,
    creatures: [['brigand', 5]],
    build(site) {
      const { x, y } = site.center;
      disk(site, 4, Terrain.Dirt);
      site.put(x, y, 'campfire');
      site.put(x + 3, y + 2, 'chest');
      site.put(x - 3, y + 2, 'crate');
      site.put(x, y + 3, 'barrel');
      for (const [dx, dy] of [
        [-5, -4],
        [5, -3],
        [-4, 5],
        [5, 4],
      ] as const)
        site.put(x + dx, y + dy, 'oak');
      tentAt(site, x - 3, y - 4, ['bed', 'chest']);
      tentAt(site, x + 1, y - 4, ['bed', 'keg']);
    },
  },
];

/**
 * Un muelle: desde la orilla más cercana, un tablado de dos de ancho que
 * entra al mar, con postes a los costados, cajones y barriles, y el barco
 * amarrado al lado de la punta.
 */
function harbor(site: Site, kind: 'ship' | 'pirate-ship'): void {
  const { x, y } = site.center;
  // La dirección del mar: hacia el tile de mar más cercano.
  let sea: { x: number; y: number } | null = null;
  for (let r = 1; r <= site.radius + 8 && !sea; r++)
    for (let dy = -r; dy <= r && !sea; dy++)
      for (let dx = -r; dx <= r && !sea; dx++)
        if (Math.max(Math.abs(dx), Math.abs(dy)) === r && site.ocean(x + dx, y + dy))
          sea = { x: dx, y: dy };
  if (!sea) return;
  const step =
    Math.abs(sea.x) >= Math.abs(sea.y)
      ? { x: Math.sign(sea.x), y: 0 }
      : { x: 0, y: Math.sign(sea.y) };
  const side = { x: step.y === 0 ? 0 : 1, y: step.x === 0 ? 0 : 1 };
  // El tablado: desde el centro hasta 6 tiles dentro del agua.
  let wet = 0;
  let end = { x, y };
  for (let i = 0; i < site.radius + 16 && wet < 6; i++) {
    const px = x + step.x * i;
    const py = y + step.y * i;
    if (site.ocean(px, py)) wet++;
    for (const k of [0, 1]) site.ground(px + side.x * k, py + side.y * k, Terrain.Wood);
    end = { x: px, y: py };
    if (wet > 0 && i % 3 === 0) {
      site.moor(px - side.x, py - side.y, 'pier-post');
      site.moor(px + side.x * 2, py + side.y * 2, 'pier-post');
    }
  }
  // El barco, al costado de la punta (sus 3 × 3 tiles en el agua).
  const shipAt = { x: end.x - step.x * 2 + side.x * 3, y: end.y - step.y * 2 + side.y * 3 };
  site.moor(shipAt.x, shipAt.y, kind);
  // Mercadería en tierra, junto al arranque del muelle.
  site.put(x - side.x * 2, y - side.y * 2, 'crate');
  site.put(x - side.x * 2 - step.x, y - side.y * 2 - step.y, 'barrel');
  site.put(x + side.x * 3, y + side.y * 3, 'keg');
  site.put(x + side.x * 3 - step.x, y + side.y * 3 - step.y, 'lamp');
}

/** Paredes de una casa de un lugar (las mismas piezas que en los pueblos). */
interface CabinKit {
  readonly x: StaticKind;
  readonly y: StaticKind;
  readonly corner: StaticKind;
  readonly post: StaticKind;
  readonly windowX: StaticKind;
  readonly windowY: StaticKind;
}
const PLANK_KIT: CabinKit = {
  x: 'plank-wall-x',
  y: 'plank-wall-y',
  corner: 'plank-wall-corner',
  post: 'plank-wall-post',
  windowX: 'plank-window-x',
  windowY: 'plank-window-y',
};
const LOG_KIT: CabinKit = {
  x: 'log-wall-x',
  y: 'log-wall-y',
  corner: 'log-wall-corner',
  post: 'log-wall-post',
  windowX: 'log-window-x',
  windowY: 'log-window-y',
};
const STONE_KIT: CabinKit = {
  x: 'wall-x',
  y: 'wall-y',
  corner: 'wall-corner',
  post: 'wall-post',
  windowX: 'wall-window-x',
  windowY: 'wall-window-y',
};

const CANVAS_KIT: CabinKit = {
  x: 'canvas-wall-x',
  y: 'canvas-wall-y',
  corner: 'canvas-wall-corner',
  post: 'canvas-wall-post',
  windowX: 'canvas-wall-x',
  windowY: 'canvas-wall-y',
};
const PALISADE_KIT: CabinKit = {
  x: 'palisade-x',
  y: 'palisade-y',
  corner: 'palisade-corner',
  post: 'palisade-post',
  windowX: 'palisade-x',
  windowY: 'palisade-y',
};

const FENCE_KIT: RailKit = {
  x: 'fence-x',
  y: 'fence-y',
  corner: 'fence-corner',
  post: 'fence-post',
};

type RailKit = Pick<CabinKit, 'x' | 'y' | 'corner' | 'post'>;

/**
 * Una cerca cerrada alrededor de los tiles x0..x1-1, y0..y1-1 (cada pieza va
 * en el borde de atrás de su tile), con huecos donde se pasa.
 */
function railing(
  site: Site,
  r: { x0: number; y0: number; x1: number; y1: number },
  kit: RailKit,
  gaps: readonly Position[],
): void {
  const put = (x: number, y: number, kind: StaticKind): void => {
    if (!gaps.some((g) => g.x === x && g.y === y)) site.put(x, y, kind);
  };
  put(r.x0, r.y0, kit.corner);
  for (let x = r.x0 + 1; x < r.x1; x++) put(x, r.y0, kit.x);
  for (let y = r.y0 + 1; y < r.y1; y++) put(r.x0, y, kit.y);
  for (let y = r.y0; y < r.y1; y++) put(r.x1, y, kit.y);
  for (let x = r.x0; x < r.x1; x++) put(x, r.y1, kit.x);
  put(r.x1, r.y1, kit.post);
}

interface CabinOptions {
  /** El piso de adentro (madera si no se dice; `null` deja el suelo como está). */
  readonly floor?: Terrain | null;
  /** Qué va en la entrada (una puerta si no se dice; `null` la deja abierta). */
  readonly door?: StaticKind | null;
  /** Ancho de la abertura a cada lado de la entrada (un portón). */
  readonly gate?: number;
}

/**
 * Una carpa de campaña en la que se entra: lona alrededor de dos por dos
 * tiles de tierra, con la entrada abierta al sur. (x, y) es el rincón de
 * adentro del fondo; adentro van las cosas de `inside` (un catre, un cofre).
 */
function tentAt(site: Site, x: number, y: number, inside: readonly StaticKind[]): void {
  const room = cabin(site, { x0: x - 1, y0: y - 1, x1: x + 1, y1: y + 1 }, CANVAS_KIT, 0, {
    floor: Terrain.Dirt,
    door: null,
  });
  inside.slice(0, 2).forEach((kind, i) => site.put(room.x0 + i, room.y0, kind));
}

/** Empalizada cuadrada alrededor del centro del lugar, con un portón de tres al sur. */
function stockade(site: Site, half: number): void {
  const { x, y } = site.center;
  cabin(site, { x0: x - half, y0: y - half, x1: x + half - 1, y1: y + half - 1 }, PALISADE_KIT, 0, {
    floor: null,
    door: null,
    gate: 1,
  });
}

/**
 * Una casa de un lugar: piso de madera, paredes con ventanas y la puerta en
 * la pared del sur (el lado que se ve). Con `broken` > 0, ese tanto de las
 * paredes se cayó y quedan escombros (casas abandonadas y en ruinas).
 * Devuelve el piso de adentro y dónde va la puerta.
 */
function cabin(
  site: Site,
  r: { x0: number; y0: number; x1: number; y1: number },
  kit: CabinKit,
  broken = 0,
  options: CabinOptions = {},
): { x0: number; y0: number; x1: number; y1: number; door: Position } {
  const floor = options.floor === undefined ? Terrain.Wood : options.floor;
  if (floor !== null)
    for (let y = r.y0; y <= r.y1 + 1; y++)
      for (let x = r.x0; x <= r.x1 + 1; x++) site.ground(x, y, floor);
  const door = { x: Math.floor((r.x0 + r.x1) / 2) + 1, y: r.y1 + 1 };
  const gate = options.gate ?? 0;
  const wall = (x: number, y: number, kind: StaticKind, window?: StaticKind): void => {
    if (y === door.y && Math.abs(x - door.x) <= gate) return;
    if (broken > 0 && site.random.next() < broken) {
      if (site.random.next() < 0.6) site.put(x, y, 'rubble');
      return;
    }
    site.put(x, y, window && (x + y) % 3 === 0 ? window : kind);
  };
  wall(r.x0, r.y0, kit.corner);
  for (let x = r.x0 + 1; x <= r.x1; x++) wall(x, r.y0, kit.x, kit.windowX);
  for (let y = r.y0 + 1; y <= r.y1; y++) wall(r.x0, y, kit.y, kit.windowY);
  for (let y = r.y0; y <= r.y1; y++) wall(r.x1 + 1, y, kit.y, kit.windowY);
  for (let x = r.x0; x <= r.x1; x++) wall(x, r.y1 + 1, kit.x, kit.windowX);
  wall(r.x1 + 1, r.y1 + 1, kit.post);
  const doorKind = options.door === undefined ? 'door-x' : options.door;
  if (doorKind) site.put(door.x, door.y, doorKind);
  return { x0: r.x0 + 1, y0: r.y0 + 1, x1: r.x1, y1: r.y1, door };
}

/**
 * Una granja en las afueras: la casa (cama, mesa, hogar y cofre), un corral
 * con heno y bebedero, surcos sembrados, el pozo y un espantapájaros de
 * fardos. Viven el granjero, que vende lo que da la tierra, y su familia.
 */
function farmstead(site: Site, kit: CabinKit, farmer: string, family: string): void {
  const { x, y } = site.center;
  const room = cabin(site, { x0: x - 7, y0: y - 6, x1: x - 2, y1: y - 2 }, kit);
  site.put(room.x0, room.y0, 'bed');
  site.put(room.x1, room.y0, 'hearth');
  site.put(room.x0, room.y1, 'chest');
  site.put(room.x0 + 2, room.y0 + 1, 'table');
  site.put(room.x0 + 1, room.y0 + 1, 'chair-e');
  site.put(room.x1, room.y1, 'barrel');
  site.npc(room.x0 + 3, room.y1, 'townsfolk', family);
  // El corral: cerca con una tranquera, heno y bebedero.
  const pen = { x0: x + 1, y0: y - 6, x1: x + 7, y1: y - 1 };
  for (let py = pen.y0; py < pen.y1; py++)
    for (let px = pen.x0; px < pen.x1; px++) site.ground(px, py, Terrain.Dirt);
  railing(site, pen, FENCE_KIT, [{ x: pen.x0 + 2, y: pen.y1 }]);
  site.put(pen.x0 + 1, pen.y0 + 1, 'hay-pile');
  site.put(pen.x1 - 1, pen.y0 + 1, 'water-trough');
  // Los surcos sembrados, al sur, con el pozo y los fardos.
  for (let fy = y + 1; fy <= y + 6; fy++)
    for (let fx = x - 6; fx <= x + 6; fx++) {
      site.ground(fx, fy, fy % 2 === 0 ? Terrain.Dirt : Terrain.Mud);
      if (fy % 2 === 1 && site.random.next() < 0.7) site.put(fx, fy, 'tall-grass');
    }
  site.ground(x - 1, y, Terrain.Dirt);
  site.put(x - 1, y - 1, 'well');
  site.put(x + 3, y, 'hay-bale');
  site.put(x + 4, y, 'hay-bale');
  site.npc(x, y - 1, 'farmer', farmer);
}

/**
 * Los lugares del continente de la selva: ruinas de un imperio antiguo que la
 * selva se tragó, y el campamento y el muelle de los que llegaron por mar.
 */
const JUNGLE_PLACES: readonly PlaceSpec[] = [
  {
    name: 'Muelle de Puerto Esmeralda',
    biomes: ['beach', 'jungle', 'savanna', 'swamp'],
    radius: 5,
    from: 6,
    to: 34,
    near: 'Puerto Esmeralda',
    coast: true,
    creatures: [],
    build(site) {
      harbor(site, 'ship');
    },
  },
  {
    name: 'Campamento de los Exploradores',
    biomes: ['jungle', 'savanna'],
    radius: 5,
    from: 30,
    to: 60,
    near: 'Puerto Esmeralda',
    creatures: [],
    build(site) {
      const { x, y } = site.center;
      disk(site, 4, Terrain.Dirt);
      site.put(x, y, 'campfire');
      tentAt(site, x - 4, y - 4, ['bed', 'bookshelf-x']);
      tentAt(site, x + 1, y - 4, ['bed', 'chest']);
      site.put(x + 2, y + 3, 'crate');
      site.put(x + 3, y + 3, 'crate');
      site.put(x - 3, y + 3, 'barrel');
      site.npc(x - 1, y + 1, 'healer', 'Leandro el explorador');
      site.npc(x + 1, y - 1, 'provisioner', 'Inés la cartógrafa');
    },
  },
  {
    name: 'Pirámide del Jaguar',
    biomes: ['jungle'],
    oldRoad: true,
    radius: 10,
    from: 120,
    to: 150,
    creatures: [
      ['jaguar', 2],
      ['tribal-shaman', 1],
      ['tribal-warrior', 3],
      ['skeleton-mage', 1],
      ['skeleton', 2],
    ],
    build(site) {
      pyramid(site, 8);
    },
  },
  {
    name: 'Aldea de los Hombres Jaguar',
    biomes: ['jungle', 'savanna'],
    radius: 10,
    from: 90,
    to: 170,
    creatures: [
      ['tribal-warrior', 5],
      ['tribal-rider', 3],
      ['tribal-shaman', 2],
    ],
    build(site) {
      tribalVillage(site, 9);
    },
  },
  {
    name: 'Corral de los Jinetes',
    biomes: ['savanna', 'jungle'],
    radius: 7,
    from: 80,
    to: 170,
    creatures: [
      ['tribal-rider', 4],
      ['tribal-warrior', 2],
    ],
    build(site) {
      const { x, y } = site.center;
      disk(site, 6, Terrain.Dirt);
      // Un corral de estacas para los lagartos, una choza y la fogata.
      railing(
        site,
        { x0: x - 6, y0: y - 6, x1: x + 6, y1: y + 6 },
        PALISADE_KIT,
        [-1, 0, 1].map((d) => ({ x: x + d, y: y - 6 })),
      );
      site.put(x - 3, y - 3, 'thatched-hut');
      site.put(x + 3, y + 2, 'campfire');
      site.put(x + 4, y - 3, 'totem');
      site.put(x - 4, y + 3, 'water-trough');
      site.put(x - 2, y + 4, 'hay-pile');
    },
  },
  {
    name: 'Cabezas Colosales',
    biomes: ['jungle'],
    radius: 7,
    from: 60,
    to: 170,
    creatures: [
      ['tribal-warrior', 2],
      ['jaguar', 1],
    ],
    build(site) {
      const { x, y } = site.center;
      // Cuatro cabezas gigantes mirando al claro, medio tapadas por la selva.
      for (const [dx, dy] of [
        [-4, -3],
        [3, -4],
        [-3, 4],
        [4, 3],
      ] as const)
        site.put(x + dx, y + dy, 'colossal-head');
      site.put(x, y, 'stela');
      overgrow(site, 7);
    },
  },
  {
    name: 'Juego de Pelota',
    biomes: ['jungle', 'savanna'],
    oldRoad: true,
    radius: 9,
    from: 70,
    to: 170,
    creatures: [
      ['skeleton', 3],
      ['wraith', 1],
      ['tribal-warrior', 2],
    ],
    build(site) {
      ballCourt(site);
    },
  },
  {
    name: 'Plaza de las Estelas',
    biomes: ['jungle', 'savanna'],
    radius: 6,
    from: 50,
    to: 170,
    creatures: [
      ['tribal-shaman', 1],
      ['snake', 2],
    ],
    build(site) {
      const { x, y } = site.center;
      disk(site, 5, Terrain.Ruins);
      // Dos filas de estelas frente a un altar de piedra con su brasero.
      for (const dx of [-4, -2, 2, 4]) {
        site.put(x + dx, y - 3, 'stela');
        site.put(x + dx, y + 3, 'stela');
      }
      site.put(x, y - 1, 'serpent-head');
      site.put(x, y + 1, 'brazier');
      overgrow(site, 6);
    },
  },
  {
    name: 'Ciudad Perdida',
    biomes: ['jungle'],
    oldRoad: true,
    radius: 13,
    from: 160,
    to: 170,
    creatures: [
      ['skeleton', 4],
      ['giant-spider', 3],
      ['wraith', 2],
      ['python', 1],
    ],
    build(site) {
      lostCity(site);
    },
  },
  {
    name: 'Templo Hundido',
    biomes: ['swamp', 'jungle'],
    radius: 7,
    from: 80,
    to: 160,
    creatures: [
      ['crocodile', 2],
      ['lizardman', 4],
    ],
    build(site) {
      ruin(site, 5, 0.4);
      overgrow(site, 6);
      // El agua entró al patio: charcos entre las losas.
      const { x, y } = site.center;
      for (let dy = -4; dy <= 4; dy++)
        for (let dx = -4; dx <= 4; dx++)
          if (site.random.next() < 0.35 && (dx || dy))
            site.ground(x + dx, y + dy, Terrain.ShallowWater);
      site.put(x, y, 'sarcophagus');
    },
  },
  {
    name: 'Altar de las Serpientes',
    biomes: ['jungle', 'savanna'],
    radius: 6,
    from: 100,
    to: 160,
    creatures: [
      ['king-cobra', 2],
      ['python', 2],
      ['snake', 3],
    ],
    build(site) {
      const { x, y } = site.center;
      disk(site, 4, Terrain.Ruins);
      site.put(x, y, 'brazier');
      site.put(x, y - 1, 'skull-pile');
      // Un círculo de columnas, algunas caídas.
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        site.put(
          x + Math.round(Math.cos(a) * 4),
          y + Math.round(Math.sin(a) * 4),
          site.random.next() < 0.35 ? 'fallen-column' : 'column',
        );
      }
      overgrow(site, 6);
    },
  },
  {
    name: 'Terrazas de los Monos',
    biomes: ['jungle', 'foothill'],
    radius: 7,
    from: 100,
    to: 170,
    creatures: [['gorilla', 5]],
    build(site) {
      const { x, y } = site.center;
      // Gradas anchas de piedra que suben hacia el norte, con la selva encima.
      for (let step = 0; step < 4; step++)
        for (let dx = -6; dx <= 6; dx++)
          for (let k = 0; k < 2; k++) {
            const ty = y + 3 - step * 2 - k;
            site.ground(x + dx, ty, Terrain.Ruins);
            site.raise(x + dx, ty, (step + 1) * 4);
          }
      site.put(x - 5, y - 4, 'column');
      site.put(x + 5, y - 4, 'fallen-column');
      site.put(x, y - 5, 'brazier');
      overgrow(site, 7);
    },
  },
  {
    name: 'Tumbas del Rey Olvidado',
    biomes: ['jungle', 'savanna', 'foothill'],
    radius: 6,
    from: 140,
    to: 170,
    creatures: [
      ['zombie', 3],
      ['ghoul', 2],
      ['lich', 1],
    ],
    build(site) {
      ruin(site, 5, 0.3);
      const { x, y } = site.center;
      site.put(x - 2, y, 'sarcophagus');
      site.put(x + 2, y, 'sarcophagus');
      site.put(x, y - 3, 'sarcophagus');
      site.put(x - 3, y + 3, 'skull-pile');
      site.put(x + 3, y - 3, 'cobweb');
      overgrow(site, 6);
    },
  },
];

/**
 * Una pirámide escalonada de piedra: gradas cuadradas que suben hacia el
 * centro, una escalinata por el sur y un altar con braseros arriba.
 */
function pyramid(site: Site, half: number): void {
  const { x, y } = site.center;
  for (let dy = -half; dy <= half; dy++)
    for (let dx = -half; dx <= half; dx++) {
      const ring = half - Math.max(Math.abs(dx), Math.abs(dy));
      const level = Math.min(ring, half - 2);
      site.ground(x + dx, y + dy, dx === 0 && dy > 0 ? Terrain.OldRoad : Terrain.Ruins);
      site.raise(x + dx, y + dy, level * 5);
    }
  site.put(x - 1, y - 1, 'brazier');
  site.put(x + 1, y - 1, 'brazier');
  site.put(x, y - 1, 'skull-pile');
  site.put(x, y - 2, 'stela');
  // Cabezas de serpiente al pie de la escalinata, y estelas a los costados.
  site.put(x - 1, y + half + 1, 'serpent-head');
  site.put(x + 1, y + half + 1, 'serpent-head');
  site.put(x - 3, y + half + 2, 'stela');
  site.put(x + 3, y + half + 2, 'stela');
  // Columnas caídas y escombros al pie, y la selva que trepa por las esquinas.
  for (const [dx, dy] of [
    [-half - 1, -half - 1],
    [half + 1, -half - 1],
    [-half - 1, half + 1],
    [half + 1, half + 1],
  ] as const)
    site.put(x + dx, y + dy, site.random.next() < 0.5 ? 'column' : 'fallen-column');
  for (let i = 0; i < 6; i++) {
    const a = site.random.next() * Math.PI * 2;
    site.put(
      x + Math.round(Math.cos(a) * (half + 2)),
      y + Math.round(Math.sin(a) * (half + 2)),
      i % 2 ? 'rubble' : 'jungle-plant',
    );
  }
}

/**
 * La aldea de una tribu: empalizada redonda con dos entradas, chozas de paja
 * alrededor de una plaza con la fogata y los tótems.
 */
function tribalVillage(site: Site, radius: number): void {
  const { x, y } = site.center;
  disk(site, radius - 1, Terrain.Dirt);
  for (let i = 0; i < 64; i++) {
    const a = (i / 64) * Math.PI * 2;
    // Entradas al este y al oeste.
    if (Math.abs(Math.cos(a)) > 0.97) continue;
    const px = x + Math.round(Math.cos(a) * radius);
    const py = y + Math.round(Math.sin(a) * radius);
    if (!site.has(px, py)) site.put(px, py, 'palisade-post');
  }
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.5;
    site.put(x + Math.round(Math.cos(a) * 5.5), y + Math.round(Math.sin(a) * 5.5), 'thatched-hut');
  }
  site.put(x, y, 'campfire');
  site.put(x - 2, y - 1, 'totem');
  site.put(x + 2, y + 1, 'totem');
  site.put(x + 1, y - 2, 'skull-pile');
  site.put(x - 1, y + 2, 'crate');
}

/**
 * Cancha del juego de pelota: un patio largo entre dos taludes de piedra, con
 * un aro en el medio de cada uno y estelas en las cabeceras.
 */
function ballCourt(site: Site): void {
  const { x, y } = site.center;
  for (let dy = -8; dy <= 8; dy++)
    for (let dx = -4; dx <= 4; dx++) {
      const bank = Math.abs(dx) >= 3;
      site.ground(x + dx, y + dy, bank ? Terrain.Ruins : Terrain.OldRoad);
      if (bank) site.raise(x + dx, y + dy, Math.abs(dx) === 4 ? 10 : 5);
    }
  site.put(x - 3, y, 'stone-ring');
  site.put(x + 3, y, 'stone-ring');
  for (const dx of [-2, 2]) {
    site.put(x + dx, y - 9, 'stela');
    site.put(x + dx, y + 9, 'stela');
  }
  site.put(x, y - 9, 'serpent-head');
  overgrow(site, 9);
}

/** Patios en ruinas unidos por calzadas antiguas, con la selva adentro. */
function lostCity(site: Site): void {
  const { x, y } = site.center;
  for (let d = -12; d <= 12; d++) {
    site.ground(x + d, y, Terrain.OldRoad);
    site.ground(x, y + d, Terrain.OldRoad);
  }
  for (const [dx, dy] of [
    [-7, -7],
    [7, -7],
    [-7, 7],
    [7, 7],
  ] as const) {
    const court: Site = { ...site, center: { x: x + dx, y: y + dy } };
    ruin(court, 3, 0.55);
  }
  for (let i = -10; i <= 10; i += 4) {
    site.put(x + i, y - 2, site.random.next() < 0.3 ? 'fallen-column' : 'column');
    site.put(x + i, y + 2, site.random.next() < 0.3 ? 'fallen-column' : 'column');
  }
  site.put(x, y, 'fountain');
  site.put(x + 7, y + 7, 'sarcophagus');
  overgrow(site, 13);
}

/** La selva se mete en las ruinas: plantas, helechos y piedras con musgo sueltos. */
function overgrow(site: Site, radius: number): void {
  const { x, y } = site.center;
  for (let i = 0; i < radius * 3; i++) {
    const a = site.random.next() * Math.PI * 2;
    const r = site.random.next() * radius;
    const kinds = ['jungle-plant', 'fern', 'mossy-rock', 'fern'] as const;
    const kind = kinds[Math.floor(site.random.next() * kinds.length)] ?? 'fern';
    const px = x + Math.round(Math.cos(a) * r);
    const py = y + Math.round(Math.sin(a) * r);
    if (!site.has(px, py)) site.put(px, py, kind);
  }
}

/** Un patio en ruinas: muros de piedra caídos a medias, escombros y huesos. */
function ruin(site: Site, half: number, broken: number): void {
  const { x, y } = site.center;
  // Losas de mármol antiguo, rotas, y columnas en pie o caídas.
  for (let dy = -half; dy <= half; dy++)
    for (let dx = -half; dx <= half; dx++) site.ground(x + dx, y + dy, Terrain.Ruins);
  const wall = (wx: number, wy: number, kind: StaticKind): void => {
    site.put(wx, wy, site.random.next() < broken ? 'rubble' : kind);
  };
  for (let d = -half; d <= half; d++) {
    wall(x + d, y - half, 'wall-x');
    if (d !== 0) wall(x + d, y + half + 1, 'wall-x');
    wall(x - half, y + d, 'wall-y');
    if (d !== 0) wall(x + half + 1, y + d, 'wall-y');
  }
  site.put(x - half, y - half, 'wall-corner');
  for (const [dx, dy] of [
    [-2, -2],
    [2, -2],
    [-2, 2],
    [2, 2],
  ] as const)
    site.put(x + dx, y + dy, site.random.next() < 0.5 ? 'column' : 'fallen-column');
  for (let i = 0; i < 4; i++) {
    const rx = x + Math.round((site.random.next() - 0.5) * (half * 2 - 2));
    const ry = y + Math.round((site.random.next() - 0.5) * (half * 2 - 2));
    site.put(rx, ry, i % 2 ? 'bones' : 'rubble');
  }
}

/** Tierra corrupta en un círculo irregular (alrededor de lugares malditos). */
function corrupt(site: Site, radius: number): void {
  const { x, y } = site.center;
  for (let dy = -radius; dy <= radius; dy++)
    for (let dx = -radius; dx <= radius; dx++) {
      const d = Math.hypot(dx, dy) + site.random.next() * 1.5;
      if (d <= radius) site.ground(x + dx, y + dy, Terrain.Corrupted);
    }
}

/** Un lugar suelto por el campo: dónde, cuántos, sus nombres posibles y cómo se arma. */
interface ScatteredSpec {
  readonly names: readonly string[];
  readonly count: number;
  readonly lands: readonly ('main' | 'jungle')[];
  readonly biomes: readonly Biome[];
  readonly radius: number;
  readonly creatures: readonly (readonly [CreatureKind, number])[];
  readonly build: (site: Site, n: number) => void;
}

const FARMERS: readonly (readonly [string, string])[] = [
  ['Teófilo el chacarero', 'Amalia'],
  ['Herminia la granjera', 'Pascual'],
  ['Baldomero el tambero', 'Rosaura'],
  ['Felisa la quintera', 'Ciriaco'],
  ['Gumersindo el granjero', 'Dorotea'],
  ['Petrona la chacarera', 'Anacleto'],
  ['Wenceslao el granjero', 'Celedonia'],
];

/**
 * Lugares sueltos que se descubren recorriendo el mundo: granjas que no están
 * en el mapa, caseríos de pocas casas y rarezas (un anillo de hongos, un
 * campo de batalla viejo, una torre de un mago chiflado…).
 */
const SCATTERED: readonly ScatteredSpec[] = [
  {
    names: [
      'Chacra de los Benítez',
      'Granja del Pozo Hondo',
      'Tambo de la Vaca Overa',
      'Chacra del Ombú',
      'Granja de las Gallinas',
      'Quinta de los Almendros',
      'Chacra del Sauce',
    ],
    count: 7,
    lands: ['main'],
    biomes: ['grassland', 'meadow', 'plains', 'savanna'],
    radius: 8,
    creatures: [],
    build(site, n) {
      const [farmer, family] = pick(FARMERS, n);
      farmstead(site, n % 2 ? LOG_KIT : PLANK_KIT, farmer, family);
    },
  },
  {
    names: [
      'Caserío de Piedra Mansa',
      'Aldea del Vado',
      'Caserío de los Juncos',
      'Aldea de la Loma',
    ],
    count: 3,
    lands: ['main', 'jungle'],
    biomes: ['grassland', 'meadow', 'plains', 'forest', 'savanna', 'jungle'],
    radius: 10,
    creatures: [],
    build(site, n) {
      hamlet(site, n);
    },
  },
  {
    names: ['Anillo de las Hadas'],
    count: 1,
    lands: ['main'],
    biomes: ['meadow', 'grassland', 'forest'],
    radius: 6,
    creatures: [],
    build(site) {
      const { x, y } = site.center;
      disk(site, 5, Terrain.Meadow);
      for (let k = 0; k < 14; k++) {
        const a = (k / 14) * Math.PI * 2;
        site.put(Math.round(x + Math.cos(a) * 4), Math.round(y + Math.sin(a) * 4), 'mushrooms');
      }
      site.put(x, y, 'wildflowers');
      site.put(x + 1, y - 1, 'flowers');
      site.put(x - 1, y + 1, 'flowers');
    },
  },
  {
    names: ['Círculo de los Druidas'],
    count: 1,
    lands: ['main'],
    biomes: ['grassland', 'meadow', 'tundra', 'plains'],
    radius: 7,
    creatures: [],
    build(site) {
      const { x, y } = site.center;
      disk(site, 6, Terrain.Grass);
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        site.put(Math.round(x + Math.cos(a) * 5), Math.round(y + Math.sin(a) * 5), 'menhir');
      }
      site.put(x, y, 'shrine');
      site.npc(x, y + 2, 'healer', 'Druida Anselma');
    },
  },
  {
    names: ['Oasis de las Palmeras', 'Oasis del Camello Viejo'],
    count: 2,
    lands: ['main'],
    biomes: ['desert'],
    radius: 7,
    creatures: [],
    build(site, n) {
      const { x, y } = site.center;
      disk(site, 6, Terrain.SandyGrass);
      disk(site, 2, Terrain.ShallowWater);
      for (let k = 0; k < 7; k++) {
        const a = (k / 7) * Math.PI * 2 + 0.3;
        site.put(Math.round(x + Math.cos(a) * 4), Math.round(y + Math.sin(a) * 4), 'palm');
      }
      tentAt(site, x - 6, y - 6, ['bed', 'chest']);
      site.put(x + 4, y + 4, 'campfire');
      site.npc(
        x + 3,
        y + 5,
        'provisioner',
        pick(['Yamil el mercader del desierto', 'Zulema la aguatera'], n),
      );
    },
  },
  {
    names: ['Campo de la Última Batalla', 'Llano de las Espadas Rotas'],
    count: 2,
    lands: ['main'],
    biomes: ['grassland', 'plains', 'badlands', 'savanna', 'tundra'],
    radius: 7,
    creatures: [['skeleton', 4]],
    build(site) {
      const { x, y } = site.center;
      disk(site, 6, Terrain.SparseGrass);
      for (let k = 0; k < 18; k++) {
        const dx = Math.round((site.random.next() - 0.5) * 12);
        const dy = Math.round((site.random.next() - 0.5) * 12);
        site.put(
          x + dx,
          y + dy,
          pick(['bones', 'gravestone', 'weapon-rack', 'rubble', 'bones'] as const, k),
        );
      }
      site.put(x, y, 'banner');
    },
  },
  {
    names: ['Nido de las Tejedoras', 'Hondonada de las Arañas'],
    count: 2,
    lands: ['main', 'jungle'],
    biomes: ['forest', 'jungle', 'swamp'],
    radius: 6,
    creatures: [['giant-spider', 4]],
    build(site) {
      const { x, y } = site.center;
      disk(site, 5, Terrain.Leaves);
      for (let k = 0; k < 14; k++) {
        const dx = Math.round((site.random.next() - 0.5) * 10);
        const dy = Math.round((site.random.next() - 0.5) * 10);
        site.put(x + dx, y + dy, pick(['cobweb', 'bones', 'dead-tree', 'cobweb'] as const, k));
      }
      site.put(x, y, 'chest');
    },
  },
  {
    names: ['Torre del Mago Chiflado'],
    count: 1,
    lands: ['main'],
    biomes: ['forest', 'grassland', 'foothill', 'tundra', 'meadow'],
    radius: 7,
    creatures: [],
    build(site) {
      const { x, y } = site.center;
      disk(site, 6, Terrain.Gravel);
      const room = cabin(site, { x0: x - 3, y0: y - 3, x1: x + 2, y1: y + 2 }, STONE_KIT);
      site.put(room.x0, room.y0, 'bookshelf-x');
      site.put(room.x0 + 1, room.y0, 'bookshelf-x');
      site.put(room.x1, room.y0, 'alchemy-table');
      site.put(room.x1, room.y1, 'cauldron');
      site.put(room.x0, room.y1, 'bed');
      site.put(room.x0 + 2, room.y0 + 2, 'candelabra');
      site.npc(room.x0 + 2, room.y1, 'mage', 'Pancracio el mago chiflado');
      site.put(x + 5, y - 4, 'brazier');
      site.put(x - 5, y + 4, 'brazier');
    },
  },
  {
    names: ['Árbol del Ahorcado'],
    count: 1,
    lands: ['main'],
    biomes: ['grassland', 'plains', 'badlands', 'tundra', 'meadow'],
    radius: 5,
    creatures: [['wraith', 1]],
    build(site) {
      const { x, y } = site.center;
      disk(site, 3, Terrain.Dirt);
      site.put(x, y, 'dead-tree');
      site.put(x + 1, y + 1, 'bones');
      site.put(x - 2, y + 2, 'gravestone');
      site.put(x + 3, y - 1, 'weeds');
    },
  },
  {
    names: ['Laguna de los Ahogados'],
    count: 1,
    lands: ['main', 'jungle'],
    biomes: ['swamp', 'forest', 'jungle'],
    radius: 6,
    creatures: [['zombie', 3]],
    build(site) {
      const { x, y } = site.center;
      disk(site, 5, Terrain.Mud);
      disk(site, 3, Terrain.ShallowWater);
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2;
        site.put(
          Math.round(x + Math.cos(a) * 4),
          Math.round(y + Math.sin(a) * 4),
          k % 3 ? 'reeds' : 'dead-tree',
        );
      }
      site.put(x + 5, y, 'bones');
    },
  },
];

/**
 * Un caserío: cuatro casas alrededor de una placita con aljibe, una de ellas
 * la fonda; vive un puñado de gente.
 */
function hamlet(site: Site, n: number): void {
  const { x, y } = site.center;
  disk(site, 9, Terrain.Grass);
  disk(site, 3, Terrain.Dirt);
  site.put(x, y, 'well');
  const kit = n % 2 ? LOG_KIT : PLANK_KIT;
  const houses = [
    { x0: x - 9, y0: y - 9, x1: x - 4, y1: y - 5 },
    { x0: x + 3, y0: y - 9, x1: x + 8, y1: y - 5 },
    { x0: x - 9, y0: y + 2, x1: x - 4, y1: y + 6 },
    { x0: x + 3, y0: y + 2, x1: x + 8, y1: y + 6 },
  ];
  houses.forEach((r, k) => {
    const room = cabin(site, r, kit);
    site.put(room.x0, room.y0, 'bed');
    site.put(room.x1, room.y0, 'hearth');
    site.put(room.x0, room.y1, 'chest');
    if (k === 0) {
      // La fonda: mesas y el fondero.
      site.put(room.x0 + 2, room.y0 + 1, 'table');
      site.put(room.x0 + 3, room.y0 + 1, 'table');
      site.put(room.x1, room.y1, 'keg');
      site.npc(
        room.x0 + 2,
        room.y1,
        'innkeeper',
        pick(['Doña Eulogia la fondera', 'Melitón el fondero'], n),
      );
    } else if (k === 1) {
      site.put(room.x0 + 2, room.y0 + 1, 'table');
      site.npc(room.x0 + 2, room.y1, 'farmer', pick(FARMERS, n + k)[0]);
    } else {
      site.put(room.x0 + 2, room.y0 + 1, 'table');
      site.npc(room.x0 + 2, room.y1, 'townsfolk', pick(FARMERS, n + k)[1]);
    }
  });
  site.npc(x + 1, y + 1, 'townsfolk', pick(['Tobías', 'Clotilde', 'Severino', 'Etelvina'], n));
  site.put(x - 2, y - 2, 'bench-x');
  site.put(x + 2, y - 2, 'hay-bale');
}

/** Un campamento de camino: sus nombres posibles, quién vive y cómo se arma. */
interface RoadCamp {
  readonly names: readonly string[];
  readonly lands: readonly ('main' | 'jungle')[];
  readonly creatures: readonly (readonly [CreatureKind, number])[];
  readonly build: (site: Site, n: number) => void;
}

const pick = <T>(list: readonly T[], n: number): T => list[n % list.length] as T;

/**
 * Los campamentos que aparecen al costado de los caminos: gente que trabaja o
 * viaja (con quien se puede comerciar o hablar) y, de vez en cuando,
 * salteadores detrás de una empalizada.
 */
const ROAD_CAMPS: readonly RoadCamp[] = [
  {
    names: ['Posada del Camino Real', 'Posada de la Rueda Rota', 'Parador del Viajero'],
    lands: ['main'],
    creatures: [],
    build(site, n) {
      const { x, y } = site.center;
      disk(site, 6, Terrain.Dirt);
      const room = cabin(
        site,
        { x0: x - 5, y0: y - 6, x1: x + 3, y1: y - 1 },
        n % 2 ? LOG_KIT : PLANK_KIT,
      );
      site.put(room.x0, room.y0, 'bed');
      site.put(room.x0 + 1, room.y0, 'bed');
      site.put(room.x1, room.y0, 'hearth');
      site.put(room.x0 + 3, room.y0 + 2, 'table');
      site.put(room.x0 + 4, room.y0 + 2, 'table');
      site.put(room.x0 + 2, room.y0 + 2, 'chair-e');
      site.put(room.x1, room.y1, 'keg');
      site.put(room.x1 - 1, room.y1, 'barrel');
      site.npc(
        room.x0 + 1,
        room.y1,
        'innkeeper',
        pick(['Ño Facundo el posadero', 'Brígida la posadera', 'Aureliano el posadero'], n),
      );
      site.put(x + 5, y + 2, 'hitching-post');
      site.put(x + 5, y + 3, 'water-trough');
      site.put(x - 5, y + 3, 'hay-pile');
      site.put(x + 3, y + 1, 'lamp');
    },
  },
  {
    names: ['Campamento de los Hacheros', 'Obraje del Quebracho', 'Campamento del Hacha Mellada'],
    lands: ['main', 'jungle'],
    creatures: [],
    build(site, n) {
      const { x, y } = site.center;
      disk(site, 5, Terrain.Dirt);
      tentAt(site, x - 4, y - 4, ['bed', 'chest']);
      tentAt(site, x + 1, y - 4, ['bed', 'barrel']);
      site.put(x, y + 1, 'campfire');
      site.put(x + 3, y + 1, 'log-pile');
      site.put(x + 4, y + 2, 'log-pile');
      site.put(x - 3, y + 2, 'stump-axe');
      site.put(x - 4, y, 'sawhorse');
      site.put(x + 2, y + 4, 'plank-stack');
      site.npc(
        x,
        y + 3,
        'woodcutter',
        pick(['Braulio el leñador', 'Ceferino el hachero', 'Dominga la leñadora'], n),
      );
    },
  },
  {
    names: ['Campamento de los Tramperos', 'Rancho de los Cazadores', 'Apostadero del Ciervo'],
    lands: ['main', 'jungle'],
    creatures: [],
    build(site, n) {
      const { x, y } = site.center;
      disk(site, 4, Terrain.Dirt);
      tentAt(site, x - 4, y - 4, ['bed', 'chest']);
      tentAt(site, x + 1, y - 4, ['bed', 'weapon-rack']);
      site.put(x, y + 1, 'campfire');
      site.put(x + 3, y + 2, 'bones');
      site.put(x - 3, y + 1, 'weapon-rack');
      site.put(x + 4, y, 'barrel');
      site.npc(
        x - 1,
        y + 3,
        'bowyer',
        pick(['Ramona la trampera', 'Evaristo el cazador', 'Pancha la arquera'], n),
      );
    },
  },
  {
    names: ['Posta de las Caravanas', 'Posta del Arriero Tuerto', 'Parada de los Carreteros'],
    lands: ['main'],
    creatures: [],
    build(site, n) {
      const { x, y } = site.center;
      disk(site, 5, Terrain.Dirt);
      tentAt(site, x - 5, y - 4, ['bed', 'chest']);
      tentAt(site, x - 1, y - 5, ['crate', 'crate']);
      tentAt(site, x + 3, y - 4, ['bed', 'keg']);
      site.put(x, y + 1, 'campfire');
      site.put(x - 4, y + 2, 'crate');
      site.put(x - 3, y + 2, 'crate');
      site.put(x + 4, y + 1, 'barrel');
      site.put(x + 3, y + 2, 'keg');
      site.put(x + 5, y + 3, 'hitching-post');
      site.put(x - 5, y + 3, 'water-trough');
      site.put(x + 5, y - 1, 'hay-pile');
      site.npc(
        x,
        y + 3,
        'provisioner',
        pick(['Anacleto el caravanero', 'Rufina la arriera', 'Saturnino el carretero'], n),
      );
    },
  },
  {
    names: ['Campamento de los Peregrinos', 'Refugio de la Hermandad', 'Alto de los Romeros'],
    lands: ['main', 'jungle'],
    creatures: [],
    build(site, n) {
      const { x, y } = site.center;
      disk(site, 4, Terrain.Dirt);
      tentAt(site, x - 4, y - 4, ['bed', 'bed']);
      tentAt(site, x + 1, y - 4, ['bed', 'chest']);
      site.put(x, y + 1, 'campfire');
      site.put(x + 4, y + 1, 'shrine');
      site.put(x - 4, y + 1, 'bench-x');
      site.npc(
        x - 1,
        y + 3,
        'healer',
        pick(['Hermana Clara', 'Hermano Benigno', 'Madre Socorro'], n),
      );
    },
  },
  {
    names: [
      'Campamento de los Salteadores',
      'Madriguera de los Cuchilleros',
      'Campamento del Degüello',
    ],
    lands: ['main', 'jungle'],
    creatures: [['brigand', 4]],
    build(site) {
      const { x, y } = site.center;
      disk(site, 5, Terrain.Dirt);
      stockade(site, 6);
      tentAt(site, x - 4, y - 4, ['bed', 'chest']);
      tentAt(site, x + 2, y - 4, ['bed', 'keg']);
      site.put(x, y, 'campfire');
      site.put(x + 4, y + 2, 'chest');
      site.put(x - 4, y + 2, 'crate');
      site.put(x - 2, y + 4, 'bones');
    },
  },
];

function disk(site: Site, radius: number, terrain: Terrain): void {
  const { x, y } = site.center;
  for (let dy = -radius; dy <= radius; dy++)
    for (let dx = -radius; dx <= radius; dx++)
      if (dx * dx + dy * dy <= radius * radius + 1) site.ground(x + dx, y + dy, terrain);
}

/**
 * Quién vive en cada bioma (criaturas cada 1000 tiles). Los pueblos y sus
 * alrededores quedan tranquilos.
 */
const BIOME_CREATURES: Readonly<
  Partial<Record<Biome, readonly (readonly [CreatureKind, number])[]>>
> = {
  // Cuántas de cada una por cada mil tiles del bioma: casi todo fauna del lugar;
  // los monstruos fuertes quedan para las mazmorras.
  grassland: [
    ['rabbit', 1.2],
    ['hind', 0.4],
    ['boar', 0.3],
    ['swallow', 0.5],
    ['raven', 0.2],
    ['wolf', 0.15],
  ],
  forest: [
    ['hind', 0.6],
    ['great-hart', 0.3],
    ['boar', 0.6],
    ['black-bear', 0.35],
    ['brown-bear', 0.2],
    ['raven', 0.4],
    ['wolf', 0.5],
    ['cougar', 0.1],
    ['giant-spider', 0.25],
    ['orc', 0.15],
  ],
  meadow: [
    ['rabbit', 1.4],
    ['swallow', 0.8],
    ['hind', 0.4],
    ['sheep', 0.3],
    ['goat', 0.2],
  ],
  plains: [
    ['rabbit', 1],
    ['cow', 0.3],
    ['bull', 0.1],
    ['sheep', 0.3],
    ['swallow', 0.5],
    ['eagle', 0.1],
  ],
  swamp: [
    ['bullfrog', 1.2],
    ['alligator', 0.5],
    ['snake', 0.6],
    ['lizardman', 0.6],
    ['giant-spider', 0.4],
    ['raven', 0.3],
  ],
  desert: [
    ['scorpion', 0.7],
    ['snake', 0.5],
    ['king-cobra', 0.25],
    ['king-scorpion', 0.08],
    ['raven', 0.1],
  ],
  badlands: [
    ['scorpion', 0.6],
    ['king-scorpion', 0.15],
    ['snake', 0.4],
    ['cougar', 0.2],
    ['skeleton', 0.3],
  ],
  snow: [
    ['yeti', 0.25],
    ['frost-troll', 0.08],
    ['frost-mage', 0.05],
    ['white-wolf', 0.8],
    ['polar-bear', 0.3],
    ['snow-leopard', 0.25],
    ['walrus', 0.1],
    ['troll', 0.2],
  ],
  tundra: [
    ['white-wolf', 0.5],
    ['hind', 0.3],
    ['great-hart', 0.3],
    ['brown-bear', 0.2],
    ['snow-leopard', 0.1],
    ['walrus', 0.1],
    ['eagle', 0.2],
  ],
  foothill: [
    ['mountain-goat', 0.8],
    ['eagle', 0.4],
    ['grizzly', 0.3],
    ['cougar', 0.3],
    ['troll', 0.3],
    ['orc', 0.4],
  ],
  jungle: [
    ['tribal-warrior', 0.06],
    ['tribal-rider', 0.04],
    ['jaguar', 0.4],
    ['panther', 0.3],
    ['gorilla', 0.5],
    ['wild-elephant', 0.08],
    ['python', 0.25],
    ['snake', 0.6],
    ['king-cobra', 0.2],
    ['crocodile', 0.3],
    ['giant-spider', 0.4],
  ],
  savanna: [
    ['hind', 0.4],
    ['boar', 0.3],
    ['bull', 0.2],
    ['wild-elephant', 0.15],
    ['cougar', 0.2],
    ['eagle', 0.3],
    ['snake', 0.3],
    ['scorpion', 0.2],
  ],
  wasteland: [
    ['orc', 2.4],
    ['troll', 1],
    ['skeleton-mage', 0.3],
    ['drake', 0.3],
  ],
};

/** Dónde puede abrirse la boca de la cueva. */
const CAVE_GROUND: ReadonlySet<Terrain> = new Set<Terrain>([
  Terrain.Grass,
  Terrain.Dirt,
  Terrain.Snow,
  Terrain.Meadow,
  Terrain.Tundra,
  Terrain.DryGrass,
]);

/** Sin criaturas a menos de esta distancia de un pueblo. */
const QUIET_RADIUS = 14;
/** Gente de paz en los caminos: una cada tantos tiles de camino, hasta un máximo, separadas. */
const TRAVELER_EVERY = 90;
const TRAVELERS_MAX = 60;
const TRAVELER_GAP = 30;

/**
 * Ubica los lugares, la boca de la cueva y las criaturas sobre el continente.
 * El de la selva (`jungle`) tiene sus propios lugares y no tiene la cueva ni el paso.
 */
export function populateContinent(
  continent: Continent,
  seed: number,
  land: 'main' | 'jungle' = 'main',
): PopulatedContinent {
  const map = continent.map;
  const { width, height } = map;
  const terrain = Array.from({ length: width * height }, (_, i) =>
    map.terrainAt({ x: i % width, y: Math.floor(i / width) }),
  ) as Terrain[];
  const statics = new Map<number, StaticPlacement>();
  // Lo que cuelga de una pared (luces, estantes, carteles) comparte el tile con ella.
  const placed = new HungStatics(statics, width);
  for (const s of map.statics) placed.add(s);
  const index = (x: number, y: number): number => y * width + x;
  const random = new SeededRandom(seed + 41);
  const capital = continent.spawnPoint;
  const townAt = (name: string): Position | undefined => {
    const t = continent.towns.find((town) => town.name === name);
    return t ? { x: t.x + t.width / 2, y: t.y + t.height / 2 } : undefined;
  };
  const taken: { x: number; y: number; r: number }[] = continent.towns.map((t) => ({
    x: t.x + t.width / 2,
    y: t.y + t.height / 2,
    r: Math.max(t.width, t.height) / 2 + 8,
  }));
  const regions: RegionData[] = [...map.regions];
  const places: Place[] = [];
  const oldRoads = new Set<string>();
  const homes: { kind: CreatureKind; home: Position }[] = [];
  const placeNpcs: PlaceNpc[] = [];
  /** Escalones que suben los lugares (gradas, pirámides) sobre el suelo. */
  const lifts = new Map<number, number>();

  const scale = Math.max(1, Math.max(width, height) / 320);
  const free = (x: number, y: number): boolean => x > 1 && y > 1 && x < width - 2 && y < height - 2;

  for (const spec of land === 'jungle' ? JUNGLE_PLACES : PLACES) {
    const origin = (spec.near && townAt(spec.near)) || capital;
    // Si cerca del pueblo pedido no hay lugar, se busca desde la capital.
    const center = findSite(spec, origin) ?? (origin !== capital ? findSite(spec, capital) : null);
    if (!center) continue;
    taken.push({ ...center, r: spec.radius + 6 });
    const site = siteAt(center, spec.radius);
    // Se despeja el lugar antes de construir.
    for (let dy = -spec.radius - 1; dy <= spec.radius + 1; dy++)
      for (let dx = -spec.radius - 1; dx <= spec.radius + 1; dx++)
        statics.delete(index(center.x + dx, center.y + dy));
    spec.build(site);
    const region: RegionData = {
      name: spec.name,
      x: center.x - spec.radius - 1,
      y: center.y - spec.radius - 1,
      width: spec.radius * 2 + 3,
      height: spec.radius * 2 + 3,
      wild: true,
    };
    regions.push(region);
    const creatures = spec.creatures.flatMap(([kind, count]) =>
      Array.from({ length: count }, () => ({ kind, home: spotNear(center, spec.radius) })),
    );
    homes.push(...creatures);
    places.push({ name: spec.name, region, center, creatures });
    if (spec.oldRoad) oldRoads.add(spec.name);
  }

  // En la selva, restos sueltos del imperio antiguo: cabezas colosales y
  // estelas perdidas entre los árboles, lejos de los pueblos y los lugares.
  if (land === 'jungle') {
    const relics: [StaticKind, number][] = [
      ['colossal-head', Math.round(4 * scale)],
      ['stela', Math.round(6 * scale)],
    ];
    for (const [relic, count] of relics)
      for (let placed = 0, tries = 0; placed < count && tries < count * 200; tries++) {
        const x = 3 + Math.floor(random.next() * (width - 6));
        const y = 3 + Math.floor(random.next() * (height - 6));
        const i = index(x, y);
        if (continent.biomes[i] !== 'jungle' || continent.roads.has(i)) continue;
        if (taken.some((t) => Math.hypot(t.x - x, t.y - y) < t.r + 4)) continue;
        if (isWater(terrain[i]) || map.regionAt({ x, y })) continue;
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) statics.delete(index(x + dx, y + dy));
        statics.set(i, { kind: relic, x, y });
        placed++;
      }
  }

  // Paso de montaña: donde un camino cruza la cordillera.
  // El tramo de camino entre montañas más alejado de los pueblos.
  const pass = [...(land === 'main' ? continent.passes : [])]
    .filter((p) => !taken.some((t) => Math.hypot(t.x - p.x, t.y - p.y) < t.r))
    .sort((a, b) => distanceToTowns(b) - distanceToTowns(a))[0];
  if (pass) {
    const region: RegionData = {
      name: 'Paso del Cuervo',
      x: pass.x - 6,
      y: pass.y - 6,
      width: 13,
      height: 13,
      wild: true,
    };
    regions.push(region);
    const creatures = [
      { kind: 'troll' as const, home: spotNear(pass, 5) },
      { kind: 'wolf' as const, home: spotNear(pass, 5) },
      { kind: 'wolf' as const, home: spotNear(pass, 5) },
    ];
    homes.push(...creatures);
    places.push({ name: 'Paso del Cuervo', region, center: pass, creatures });
  }

  const caveEntrance = land === 'main' ? findCaveEntrance() : null;
  const iceEntrance = land === 'main' ? findEntrance('snow') : null;
  const tombEntrance =
    land === 'main' ? (findEntrance('desert') ?? findEntrance('badlands')) : null;
  if (tombEntrance) {
    // Ruinas de arenisca alrededor de la escalinata que baja a la tumba.
    const { x: tx, y: ty } = tombEntrance;
    for (let dy = -4; dy <= 4; dy++)
      for (let dx = -4; dx <= 4; dx++) {
        if (!free(tx + dx, ty + dy) || Math.hypot(dx, dy) > 4.2) continue;
        terrain[index(tx + dx, ty + dy)] = Terrain.Ruins;
        statics.delete(index(tx + dx, ty + dy));
      }
    statics.set(index(tx, ty), { kind: 'stairs-stone', x: tx, y: ty });
    for (const [dx, dy, kind] of [
      [-3, -3, 'column'],
      [3, -3, 'column'],
      [-3, 3, 'fallen-column'],
      [3, 3, 'column'],
      [-4, 0, 'rubble'],
      [4, 1, 'rubble'],
      [0, -4, 'skull-pile'],
    ] as const)
      statics.set(index(tx + dx, ty + dy), { kind, x: tx + dx, y: ty + dy });
    const region: RegionData = {
      name: 'Entrada a la Tumba de los Reyes',
      x: tx - 5,
      y: ty - 5,
      width: 11,
      height: 11,
      wild: true,
    };
    regions.push(region);
    const creatures = [
      { kind: 'mummy' as const, home: spotNear(tombEntrance, 4) },
      { kind: 'skeleton' as const, home: spotNear(tombEntrance, 4) },
    ];
    homes.push(...creatures);
    places.push({ name: region.name, region, center: tombEntrance, creatures });
  }
  if (iceEntrance) {
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++)
        statics.delete(index(iceEntrance.x + dx, iceEntrance.y + dy));
    statics.set(index(iceEntrance.x, iceEntrance.y), { kind: 'cave-entrance', ...iceEntrance });
    // Hielo alrededor de la boca, y la región con nombre (sin protección).
    for (let dy = -3; dy <= 3; dy++)
      for (let dx = -3; dx <= 3; dx++) {
        const x = iceEntrance.x + dx;
        const y = iceEntrance.y + dy;
        if (free(x, y) && Math.hypot(dx, dy) + random.next() < 3.4 && (dx || dy))
          terrain[index(x, y)] = Terrain.Ice;
      }
    const region: RegionData = {
      name: 'Boca del Calabozo de Hielo',
      x: iceEntrance.x - 5,
      y: iceEntrance.y - 5,
      width: 11,
      height: 11,
      wild: true,
    };
    regions.push(region);
    const creatures = [
      { kind: 'yeti' as const, home: spotNear(iceEntrance, 5) },
      { kind: 'frost-troll' as const, home: spotNear(iceEntrance, 5) },
    ];
    homes.push(...creatures);
    places.push({ name: region.name, region, center: iceEntrance, creatures });
  }

  function distanceToTowns(p: Position): number {
    return Math.min(
      ...continent.towns.map((t) => Math.hypot(t.x + t.width / 2 - p.x, t.y + t.height / 2 - p.y)),
    );
  }
  if (caveEntrance) {
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++)
        statics.delete(index(caveEntrance.x + dx, caveEntrance.y + dy));
    statics.set(index(caveEntrance.x, caveEntrance.y), { kind: 'cave-entrance', ...caveEntrance });
    // La tierra se corrompe alrededor de la boca de la mazmorra.
    for (let dy = -4; dy <= 4; dy++)
      for (let dx = -4; dx <= 4; dx++) {
        const x = caveEntrance.x + dx;
        const y = caveEntrance.y + dy;
        if (!free(x, y) || Math.hypot(dx, dy) + random.next() * 1.4 > 4.2) continue;
        if (isWater(terrain[index(x, y)])) continue;
        terrain[index(x, y)] = Terrain.Corrupted;
      }
  }

  // Una cruz de la resurrección cerca de cada entrada a una mazmorra: quien muere
  // adentro no tiene que volver al pueblo como fantasma.
  for (const entrance of [caveEntrance, iceEntrance, tombEntrance])
    if (entrance) placeAnkh(entrance);

  /** La cruz, a unos pasos de la entrada: en un lugar libre y con suelo firme alrededor. */
  function placeAnkh(entrance: Position): void {
    const ground = (x: number, y: number): boolean => {
      const t = terrain[index(x, y)];
      return free(x, y) && t !== undefined && TERRAINS[t].walkable && !isWater(t);
    };
    for (let r = 3; r <= 6; r++)
      for (const [dx, dy] of [
        [r, 0],
        [-r, 0],
        [0, r],
        [0, -r],
        [r, r],
        [-r, r],
        [r, -r],
        [-r, -r],
      ] as const) {
        const x = entrance.x + dx;
        const y = entrance.y + dy;
        if (!ground(x, y) || statics.has(index(x, y))) continue;
        // Que se pueda llegar caminando: al menos dos vecinos libres.
        const around = [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ].filter(
          ([ax = 0, ay = 0]) => ground(x + ax, y + ay) && !statics.has(index(x + ax, y + ay)),
        );
        if (around.length < 2) continue;
        statics.set(index(x, y), { kind: 'ankh', x, y });
        return;
      }
  }

  // La red de caminos del campo: une lugares, bocas de mazmorras y encrucijadas.
  const roads = new Set(continent.roads);
  const entrances: Destination[] = [
    ...(caveEntrance
      ? [{ name: 'Cueva del Lamento', at: { x: caveEntrance.x, y: caveEntrance.y + 2 } }]
      : []),
    ...(iceEntrance
      ? [{ name: 'Calabozo de Hielo', at: { x: iceEntrance.x, y: iceEntrance.y + 2 } }]
      : []),
    ...(tombEntrance
      ? [{ name: 'Tumba de los Reyes', at: { x: tombEntrance.x, y: tombEntrance.y + 5 } }]
      : []),
  ];
  const network = buildRoadNetwork({
    width,
    height,
    terrain,
    statics,
    biomes: continent.biomes,
    roads,
    towns: continent.towns,
    // Los del camino antiguo del imperio siguen con su sendero empedrado.
    destinations: [
      ...places.filter((p) => !oldRoads.has(p.name)).map((p) => ({ name: p.name, at: p.center })),
      ...entrances,
    ],
    regions,
    random,
    seed: seed + 77,
    land,
  });
  regions.push(...network.regions);
  const networkSigns = network.signs;

  // Senderos: de cada lugar (y de la cueva) que no quedó en la red, hasta el camino más cercano.
  const townCenters = continent.towns.map((t) => ({
    x: t.x + Math.floor(t.width / 2),
    y: t.y + Math.floor(t.height / 2),
  }));
  // En la selva no hay caminos entre pueblos: cada sendero va al pueblo o al
  // lugar ya unido más cercano (una red, en vez de senderos larguísimos).
  const joined: Position[] = [...townCenters];
  const byDistance =
    land === 'jungle'
      ? [...places].sort((a, b) => nearest(a.center, townCenters) - nearest(b.center, townCenters))
      : places;
  for (const place of byDistance) {
    if (network.linked.has(place.name)) {
      joined.push(place.center);
      continue;
    }
    trail(
      place.center,
      place.region,
      oldRoads.has(place.name) ? Terrain.OldRoad : undefined,
      land === 'jungle' ? joined : townCenters,
    );
    joined.push(place.center);
  }
  if (caveEntrance && !network.linked.has('Cueva del Lamento'))
    trail({ x: caveEntrance.x, y: caveEntrance.y + 2 }, undefined, undefined, townCenters);
  if (iceEntrance && !network.linked.has('Calabozo de Hielo'))
    trail({ x: iceEntrance.x, y: iceEntrance.y + 2 }, undefined, undefined, townCenters);
  if (tombEntrance && !network.linked.has('Tumba de los Reyes'))
    trail({ x: tombEntrance.x, y: tombEntrance.y + 5 }, undefined, undefined, townCenters);

  function nearest(p: Position, targets: readonly Position[]): number {
    return Math.min(...targets.map((t) => Math.hypot(t.x - p.x, t.y - p.y)));
  }

  /**
   * Un sendero de tierra de dos tiles de ancho desde `from` hasta que toca un
   * camino o un pueblo; dentro del lugar no se toca nada.
   */
  function trail(
    from: Position,
    inside: RegionData | undefined,
    surface: Terrain | undefined,
    targets: readonly Position[],
  ): void {
    const meander = wanderField(seed + 50, Math.min(width, height));
    const target = [...targets]
      .filter((t) => t !== from)
      .sort(
        (a, b) => Math.hypot(a.x - from.x, a.y - from.y) - Math.hypot(b.x - from.x, b.y - from.y),
      )[0];
    if (!target) return;
    const within = (x: number, y: number, r: RegionData | undefined): boolean =>
      !!r && x >= r.x && y >= r.y && x < r.x + r.width && y < r.y + r.height;
    const cost = (x: number, y: number): number => {
      const i = index(x, y);
      if (roads.has(i)) return 0.3;
      const biome = continent.biomes[i];
      if (biome === 'ocean') return Infinity;
      if (statics.get(i)?.kind === 'mountain') return 40;
      if (isWater(terrain[i])) return 12;
      if (biome === 'swamp') return 2 + meander(x, y);
      return 1 + meander(x, y);
    };
    const straight = cheapestPath(width, height, from, target, cost, 2);
    if (!straight) return;
    const path = curvePath(straighten(straight, cost), cost, seed + from.x * 7 + from.y, 12, 3);
    const carved: number[] = [];
    for (const p of path) {
      const i = index(p.x, p.y);
      if (roads.has(i) || continent.towns.some((t) => within(p.x, p.y, { ...t, name: t.name })))
        break;
      // En la selva, el sendero termina al llegar a otro lugar.
      if (
        land === 'jungle' &&
        places.some((o) => o.region !== inside && within(p.x, p.y, o.region))
      )
        break;
      for (const [dx, dy] of [
        [0, 0],
        [1, 0],
        [0, 1],
        [1, 1],
      ] as const) {
        const x = p.x + dx;
        const y = p.y + dy;
        if (!free(x, y) || within(x, y, inside)) continue;
        const j = index(x, y);
        if (continent.biomes[j] === 'ocean') continue;
        terrain[j] =
          isWater(terrain[j]) || terrain[j] === Terrain.Wood
            ? Terrain.Wood
            : (surface ?? trailGround(terrain[j]));
        const kind = statics.get(j)?.kind;
        if (kind !== 'cave-entrance' && kind !== 'sign') statics.delete(j);
        carved.push(j);
      }
    }
    // En la selva, los senderos siguientes se unen a este.
    if (land === 'jungle') for (const j of carved) roads.add(j);
  }

  // Campamentos al costado de los caminos de la red: no figuran en el mapa,
  // se descubren al pasar.
  const camps: Position[] = [];
  {
    const candidates = [...network.tiles];
    for (let i = candidates.length - 1; i > 0; i--) {
      const j = Math.floor(random.next() * (i + 1));
      [candidates[i], candidates[j]] = [candidates[j] ?? 0, candidates[i] ?? 0];
    }
    const wanted = Math.min(land === 'jungle' ? 6 : 16, Math.round(candidates.length / 500));
    const order = shuffled(ROAD_CAMPS.filter((c) => c.lands.includes(land)));
    const used = new Set<string>();
    for (const tile of candidates) {
      if (camps.length >= wanted) break;
      const px = tile % width;
      const py = (tile - px) / width;
      if (camps.some((c) => Math.hypot(c.x - px, c.y - py) < 110)) continue;
      if (places.some((pl) => Math.hypot(pl.center.x - px, pl.center.y - py) < 30)) continue;
      const nearTown = continent.towns.some(
        (t) =>
          Math.max(t.x - px, 0, px - (t.x + t.width)) < 35 &&
          Math.max(t.y - py, 0, py - (t.y + t.height)) < 35,
      );
      if (nearTown) continue;
      // El campamento queda al norte del camino, mirando hacia él (las carpas abren al sur).
      const center = [0, -6, 6].map((dx) => ({ x: px + dx, y: py - 11 })).find((c) => campFits(c));
      if (!center) continue;
      const spec = order[camps.length % order.length];
      const name = spec?.names.find((n) => !used.has(n));
      if (!spec || !name) continue;
      used.add(name);
      camps.push(center);
      for (let dy = -7; dy <= 7; dy++)
        for (let dx = -7; dx <= 7; dx++) statics.delete(index(center.x + dx, center.y + dy));
      const site = siteAt(center, 6);
      spec.build(site, camps.length);
      regions.push({
        name,
        x: center.x - 7,
        y: center.y - 7,
        width: 15,
        height: 15,
        wild: true,
        hidden: true,
      });
      for (const [kind, count] of spec.creatures)
        for (let k = 0; k < count; k++) homes.push({ kind, home: spotNear(center, 5) });
      // Un sendero corto del portón al camino.
      for (let y = center.y + 7; y < height - 2; y++) {
        const i = index(center.x, y);
        if (roads.has(i)) break;
        for (const dx of [0, 1]) {
          const j = index(center.x + dx, y);
          terrain[j] = isWater(terrain[j]) ? Terrain.Wood : trailGround(terrain[j]);
          statics.delete(j);
        }
      }
    }
  }

  // Lugares sueltos por el campo (granjas, caseríos y rarezas): no figuran en
  // el mapa; se llega por un sendero corto desde el camino más cercano.
  const scattered: { center: Position; r: number }[] = [];
  for (const spec of shuffled(SCATTERED.filter((sp) => sp.lands.includes(land)))) {
    const names = shuffled(spec.names);
    const count = Math.min(
      names.length,
      land === 'jungle' ? Math.ceil(spec.count / 2) : spec.count,
    );
    for (let made = 0, tries = 0; made < count && tries < 4000; tries++) {
      const x = 12 + Math.floor(random.next() * (width - 24));
      const y = 12 + Math.floor(random.next() * (height - 24));
      if (!spec.biomes.includes(continent.biomes[index(x, y)] ?? 'ocean')) continue;
      const center = { x, y };
      if (!spotFits(center, spec.radius, Math.min(45, Math.round(15 * scale)))) continue;
      const name = names[made] ?? spec.names[0] ?? 'Lugar';
      made++;
      for (let dy = -spec.radius - 1; dy <= spec.radius + 1; dy++)
        for (let dx = -spec.radius - 1; dx <= spec.radius + 1; dx++)
          statics.delete(index(x + dx, y + dy));
      spec.build(siteAt(center, spec.radius), made + tries);
      scattered.push({ center, r: spec.radius });
      regions.push({
        name,
        x: x - spec.radius - 1,
        y: y - spec.radius - 1,
        width: spec.radius * 2 + 3,
        height: spec.radius * 2 + 3,
        wild: true,
        hidden: true,
      });
      for (const [kind, n] of spec.creatures)
        for (let k = 0; k < n; k++) homes.push({ kind, home: spotNear(center, spec.radius) });
      connect(center, spec.radius);
    }
  }

  /** ¿Entra un lugar de radio `r` acá, lejos de pueblos y otros lugares? */
  function spotFits(c: Position, r: number, apart: number): boolean {
    if (c.x - r < 10 || c.y - r < 10 || c.x + r >= width - 10 || c.y + r >= height - 10)
      return false;
    for (let dy = -r - 1; dy <= r + 1; dy++)
      for (let dx = -r - 1; dx <= r + 1; dx++) {
        const i = index(c.x + dx, c.y + dy);
        const biome = continent.biomes[i];
        if (biome === 'ocean' || biome === 'mountain' || biome === 'wasteland') return false;
        if (isWater(terrain[i]) || roads.has(i)) return false;
        if (statics.get(i)?.kind === 'mountain') return false;
      }
    if (
      continent.towns.some(
        (t) =>
          Math.max(t.x - c.x, 0, c.x - (t.x + t.width)) < apart &&
          Math.max(t.y - c.y, 0, c.y - (t.y + t.height)) < apart,
      )
    )
      return false;
    if (scattered.some((o) => Math.hypot(o.center.x - c.x, o.center.y - c.y) < apart + o.r + r))
      return false;
    if (camps.some((o) => Math.hypot(o.x - c.x, o.y - c.y) < apart)) return false;
    const pad = r + 6;
    return !regions.some(
      (q) =>
        q.x < c.x + pad &&
        q.x + q.width > c.x - pad &&
        q.y < c.y + pad &&
        q.y + q.height > c.y - pad,
    );
  }

  /**
   * Un sendero corto desde el borde sur del lugar hasta el camino más cercano
   * (si hay uno a menos de 90 pasos), por donde se pueda caminar.
   */
  function connect(center: Position, r: number): void {
    const start = index(center.x, center.y + r + 1);
    const came = new Map<number, number>([[start, -1]]);
    const queue = [start];
    let found = -1;
    for (let head = 0; head < queue.length && found < 0; head++) {
      const i = queue[head] ?? start;
      const x = i % width;
      const y = (i - x) / width;
      if (Math.abs(x - center.x) + Math.abs(y - center.y) > 90 + r) continue;
      for (const [nx, ny] of [
        [x, y + 1],
        [x + 1, y],
        [x - 1, y],
        [x, y - 1],
      ] as const) {
        if (!free(nx, ny)) continue;
        const j = index(nx, ny);
        if (came.has(j)) continue;
        // No se vuelve a entrar al lugar.
        if (Math.abs(nx - center.x) <= r && Math.abs(ny - center.y) <= r) continue;
        const biome = continent.biomes[j];
        if (biome === 'ocean' || biome === 'mountain' || statics.get(j)?.kind === 'mountain')
          continue;
        if (
          regions.some((q) => nx >= q.x && ny >= q.y && nx < q.x + q.width && ny < q.y + q.height)
        )
          continue;
        came.set(j, i);
        if (roads.has(j)) {
          found = j;
          break;
        }
        queue.push(j);
      }
    }
    for (let at = found; at >= 0; at = came.get(at) ?? -1) {
      if (roads.has(at) && at !== found) break;
      const x = at % width;
      const y = (at - x) / width;
      for (const [dx, dy] of [
        [0, 0],
        [1, 0],
      ] as const) {
        if (!free(x + dx, y + dy)) continue;
        const j = index(x + dx, y + dy);
        if (
          regions.some(
            (q) =>
              x + dx >= q.x && y + dy >= q.y && x + dx < q.x + q.width && y + dy < q.y + q.height,
          )
        )
          continue;
        terrain[j] = isWater(terrain[j]) ? Terrain.Wood : trailGround(terrain[j]);
        const kind = statics.get(j)?.kind;
        if (kind !== 'sign' && kind !== 'cave-entrance') statics.delete(j);
      }
    }
  }

  function shuffled<T>(list: readonly T[]): T[] {
    const out = [...list];
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(random.next() * (i + 1));
      [out[i], out[j]] = [out[j] as T, out[i] as T];
    }
    return out;
  }

  /** ¿Entra un campamento acá? Tierra firme, sin agua, caminos, montañas ni otros lugares. */
  function campFits(c: Position): boolean {
    if (c.x < 10 || c.y < 10 || c.x >= width - 10 || c.y >= height - 10) return false;
    for (let dy = -7; dy <= 7; dy++)
      for (let dx = -7; dx <= 7; dx++) {
        const i = index(c.x + dx, c.y + dy);
        const biome = continent.biomes[i];
        if (biome === 'ocean' || biome === 'mountain' || biome === 'wasteland') return false;
        if (isWater(terrain[i]) || roads.has(i)) return false;
        if (statics.get(i)?.kind === 'mountain') return false;
      }
    const x0 = c.x - 9;
    const y0 = c.y - 9;
    return !regions.some(
      (r) => r.x < x0 + 19 && r.x + r.width > x0 && r.y < y0 + 19 && r.y + r.height > y0,
    );
  }

  /** Las herramientas para construir un lugar alrededor de `center`. */
  function siteAt(center: Position, radius: number): Site {
    return {
      center,
      radius,
      random,
      ground(x, y, t) {
        if (!free(x, y)) return;
        terrain[index(x, y)] = t;
        statics.delete(index(x, y));
      },
      put(x, y, kind) {
        if (!free(x, y)) return;
        if (isWater(terrain[index(x, y)])) terrain[index(x, y)] = Terrain.Dirt;
        statics.set(index(x, y), { kind, x, y });
      },
      ocean(x, y) {
        return free(x, y) && continent.biomes[index(x, y)] === 'ocean';
      },
      moor(x, y, kind) {
        if (free(x, y)) statics.set(index(x, y), { kind, x, y });
      },
      npc(x, y, role, name) {
        if (!free(x, y)) return;
        statics.delete(index(x, y));
        placeNpcs.push({ role, position: { x, y }, ...(name ? { name } : {}) });
      },
      raise(x, y, levels) {
        if (free(x, y)) lifts.set(index(x, y), levels);
      },
      has(x, y) {
        return statics.has(index(x, y));
      },
    };
  }

  // Los senderos y lugares recortan montañas: no quedan picos sueltos.
  for (let pass = 0; pass < 3; pass++)
    for (const [i, s] of statics) {
      if (s.kind !== 'mountain') continue;
      let around = 0;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++)
          if ((dx || dy) && statics.get(index(s.x + dx, s.y + dy))?.kind === 'mountain') around++;
      if (around < 2) statics.delete(i);
    }
  // Las montañas toman forma al final (los lugares y senderos ya las recortaron).
  const baseHeights = map.toData().heights;
  const heights = baseHeights ? [...baseHeights] : undefined;
  // Las gradas de los lugares: el lugar se aplana a su suelo más bajo y encima suben las gradas.
  if (heights)
    for (const place of places) {
      const { x, y, width: w, height: h } = place.region;
      let lifted = false;
      for (let py = y; py < y + h && !lifted; py++)
        for (let px = x; px < x + w; px++) if (lifts.has(index(px, py))) lifted = true;
      if (!lifted) continue;
      let low = Infinity;
      for (let py = y; py < y + h; py++)
        for (let px = x; px < x + w; px++) low = Math.min(low, heights[index(px, py)] ?? 0);
      for (let py = y; py < y + h; py++)
        for (let px = x; px < x + w; px++)
          heights[index(px, py)] = low + (lifts.get(index(px, py)) ?? 0);
    }
  shapeMountains({ width, height, terrain, statics, heights, regions, spawn: capital, seed });
  const populated = new TileMap({
    width,
    height,
    terrain,
    statics: placed.all(),
    regions,
    signs: [...map.signs, ...networkSigns].filter(
      (s) => statics.get(index(s.x, s.y))?.kind === 'sign',
    ),
    ...(heights ? { heights } : {}),
  });
  homes.push(...biomeCreatures(populated), ...roadTravelers(populated), ...continent.townCreatures);
  return {
    ...continent,
    map: populated,
    places,
    caveEntrance,
    iceEntrance,
    tombEntrance,
    homes,
    npcs: [...continent.npcs, ...placeNpcs],
  };

  /** Un lugar del bioma pedido, a la distancia pedida y lejos de los demás. */
  function findSite(spec: PlaceSpec, origin: Position): Position | null {
    for (let attempt = 0; attempt < 12000; attempt++) {
      const angle = random.next() * Math.PI * 2;
      // Las distancias están pensadas para un mapa de 320: en uno más grande se estiran.
      const from = spec.from * Math.sqrt(scale);
      const to = spec.to * scale;
      const distance = from + random.next() * (to - from);
      const x = Math.round(origin.x + Math.cos(angle) * distance);
      const y = Math.round(origin.y + Math.sin(angle) * distance);
      const r = spec.radius;
      if (x - r - 2 < 2 || y - r - 2 < 2 || x + r + 2 >= width - 2 || y + r + 2 >= height - 2)
        continue;
      if (taken.some((t) => Math.hypot(t.x - x, t.y - y) < t.r + r)) continue;
      let ok = true;
      let coast = false;
      for (let dy = -r; dy <= r && ok; dy++) {
        for (let dx = -r; dx <= r && ok; dx++) {
          const i = index(x + dx, y + dy);
          const biome = continent.biomes[i];
          if (biome === 'mountain' || biome === 'ocean' || continent.roads.has(i)) ok = false;
          else if (!spec.coast && !spec.biomes.includes('swamp') && isWater(terrain[i])) ok = false;
          else if (map.regionAt({ x: x + dx, y: y + dy })) ok = false;
        }
      }
      if (!ok) continue;
      if (!spec.biomes.includes(continent.biomes[index(x, y)] ?? 'ocean')) continue;
      if (spec.coast) {
        for (let dy = -r - 2; dy <= r + 2; dy++)
          for (let dx = -r - 2; dx <= r + 2; dx++)
            if (continent.biomes[index(x + dx, y + dy)] === 'ocean') coast = true;
        if (!coast) continue;
      }
      return { x, y };
    }
    return null;
  }

  /** Un tile libre cerca de `center` (para el hogar de una criatura). */
  function spotNear(center: Position, radius: number): Position {
    for (let attempt = 0; attempt < 60; attempt++) {
      const x = center.x + Math.round((random.next() - 0.5) * radius * 2);
      const y = center.y + Math.round((random.next() - 0.5) * radius * 2);
      const i = index(x, y);
      const kind = statics.get(i)?.kind;
      const ground = terrain[i];
      if (ground !== undefined && TERRAINS[ground].walkable && !kind) return { x, y };
    }
    return center;
  }

  /** Un claro firme en un bioma, lejos de los pueblos y los lugares (la boca de un calabozo). */
  function findEntrance(biome: Biome): Position | null {
    const snowy: number[] = [];
    for (let i = 0; i < width * height; i += 7) if (continent.biomes[i] === biome) snowy.push(i);
    for (let attempt = 0; attempt < 6000 && snowy.length > 0; attempt++) {
      const i = snowy[Math.floor(random.next() * snowy.length)] ?? 0;
      const x = i % width;
      const y = (i - x) / width;
      if (x < 8 || y < 8 || x >= width - 8 || y >= height - 8) continue;
      if (taken.some((t) => Math.hypot(t.x - x, t.y - y) < t.r + 8)) continue;
      let ok = true;
      for (let dy = -2; dy <= 3 && ok; dy++)
        for (let dx = -2; dx <= 2 && ok; dx++) {
          const j = index(x + dx, y + dy);
          const t = terrain[j];
          ok =
            t !== undefined &&
            (CAVE_GROUND.has(t) || t === Terrain.Sand || t === Terrain.Clay) &&
            continent.biomes[j] === biome &&
            !map.regionAt({ x: x + dx, y: y + dy });
        }
      if (ok) {
        taken.push({ x, y, r: 10 });
        return { x, y };
      }
    }
    return null;
  }

  /** Al pie de la cordillera, un claro firme para la boca de la Cueva del Lamento. */
  function findCaveEntrance(): Position {
    // Primero, al pie de una montaña y lejos de la capital; si el mapa es muy
    // chico para eso, cualquier claro firme fuera de los pueblos.
    const hasMountains = continent.biomes.includes('mountain');
    for (const strict of [true, false]) {
      for (let attempt = 0; attempt < 20000; attempt++) {
        const angle = random.next() * Math.PI * 2;
        const distance = strict
          ? 28 + random.next() * Math.max(20, Math.min(width, height) * 0.3)
          : 6 + random.next() * Math.min(width, height) * 0.5;
        const x = Math.round(capital.x + Math.cos(angle) * distance);
        const y = Math.round(capital.y + Math.sin(angle) * distance);
        if (x < 4 || y < 4 || x >= width - 4 || y >= height - 4) continue;
        if (strict && taken.some((t) => Math.hypot(t.x - x, t.y - y) < t.r + 2)) continue;
        // Si hay montañas, la boca tiene que mirar a una.
        if (strict && hasMountains && continent.biomes[index(x, y - 2)] !== 'mountain') continue;
        let ok = true;
        for (let dy = -1; dy <= 2 && ok; dy++)
          for (let dx = -2; dx <= 2 && ok; dx++) {
            const t = terrain[index(x + dx, y + dy)];
            const biome = continent.biomes[index(x + dx, y + dy)];
            ok = t !== undefined && CAVE_GROUND.has(t) && biome !== 'mountain';
            if (map.regionAt({ x: x + dx, y: y + dy })) ok = false;
          }
        if (ok) return { x, y };
      }
    }
    throw new Error('No hay lugar en el continente para la entrada de la cueva');
  }

  /** Criaturas sueltas por bioma, proporcionales a su superficie. */
  /**
   * La gente de paz de los caminos (nombre azul): viajeros, buhoneras,
   * peregrinos y cazadoras, repartidos a lo largo de los caminos, fuera de
   * los pueblos y separados entre sí.
   */
  function roadTravelers(world: TileMap): { kind: CreatureKind; home: Position }[] {
    const kinds: readonly CreatureKind[] = ['traveler', 'peddler', 'pilgrim', 'huntress'];
    const tiles = [...continent.roads, ...network.tiles]
      .map((i) => ({ x: i % width, y: Math.floor(i / width) }))
      .filter((p) =>
        continent.towns.every(
          (t) =>
            p.x < t.x - QUIET_RADIUS ||
            p.y < t.y - QUIET_RADIUS ||
            p.x > t.x + t.width + QUIET_RADIUS ||
            p.y > t.y + t.height + QUIET_RADIUS,
        ),
      );
    const out: { kind: CreatureKind; home: Position }[] = [];
    const count = Math.min(TRAVELERS_MAX, Math.round(tiles.length / TRAVELER_EVERY));
    for (let tries = 0; out.length < count && tries < count * 40; tries++) {
      const p = tiles[Math.floor(random.next() * tiles.length)];
      if (!p || !world.isWalkable(p) || world.regionAt(p)) continue;
      if (out.some((o) => Math.abs(o.home.x - p.x) + Math.abs(o.home.y - p.y) < TRAVELER_GAP))
        continue;
      out.push({ kind: kinds[out.length % kinds.length] ?? 'traveler', home: p });
    }
    return out;
  }

  function biomeCreatures(world: TileMap): { kind: CreatureKind; home: Position }[] {
    const tiles = new Map<Biome, Position[]>();
    for (let y = 2; y < height - 2; y++) {
      for (let x = 2; x < width - 2; x++) {
        const biome = continent.biomes[index(x, y)];
        if (!biome || !BIOME_CREATURES[biome]) continue;
        let list = tiles.get(biome);
        if (!list) tiles.set(biome, (list = []));
        list.push({ x, y });
      }
    }
    const out: { kind: CreatureKind; home: Position }[] = [];
    const used = new Set<number>();
    const quiet = (p: Position): boolean =>
      continent.towns.some(
        (t) =>
          p.x > t.x - QUIET_RADIUS &&
          p.y > t.y - QUIET_RADIUS &&
          p.x < t.x + t.width + QUIET_RADIUS &&
          p.y < t.y + t.height + QUIET_RADIUS,
      );
    for (const [biome, positions] of tiles) {
      for (const [kind, density] of BIOME_CREATURES[biome] ?? []) {
        const count = Math.round((positions.length / 1000) * density);
        for (let placed = 0, tries = 0; placed < count && tries < count * 40; tries++) {
          const p = positions[Math.floor(random.next() * positions.length)];
          if (!p || used.has(index(p.x, p.y)) || quiet(p)) continue;
          if (!world.isWalkable(p) || world.regionAt(p) || isWater(world.terrainAt(p))) continue;
          used.add(index(p.x, p.y));
          out.push({ kind, home: p });
          placed++;
        }
      }
    }
    return out;
  }
}

/** Los senderos conservan la misma textura visible sobre nieve o arena. */
function trailGround(_ground: Terrain | undefined): Terrain {
  return Terrain.Path;
}
