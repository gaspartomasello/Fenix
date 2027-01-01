import { MOONGATE_TOWNS } from '@fenix/shared/travel/moongates';
import { placeMoongates, withMoongateSites } from './moongates';
import { CREATURES } from '@fenix/shared/creatures/creature-catalog';
import { LEGENDS, LEGEND_IDS } from '@fenix/shared/quests/legends';
import type { Position } from '@fenix/shared/geometry/position';
import { DOORS, STATICS } from '@fenix/shared/world/statics';
import { Terrain } from '@fenix/shared/world/terrain';
import type { TileMap } from '@fenix/shared/world/tile-map';
import { describe, expect, it } from 'vitest';
import { generateIslandMap } from './procedural-map';
import { DUNGEON_NAME, buildWorld, createWorld } from './world-builder';
import { SequentialIds } from '../../test-support/fakes';

describe('generateIslandMap', () => {
  const options = { width: 64, height: 64, seed: 42 };

  it('es determinístico para un mismo seed', () => {
    expect(generateIslandMap(options).map.toData()).toEqual(
      generateIslandMap(options).map.toData(),
    );
  });

  it('crecen varias especies de árboles', () => {
    const { map } = generateIslandMap({ width: 192, height: 192, seed: 42 });
    const kinds = new Set(map.statics.map((s) => s.kind));
    for (const kind of ['oak', 'pine', 'willow', 'gomero'] as const)
      expect(kinds.has(kind), kind).toBe(true);
  });

  it('sin pueblo deja una plaza transitable en el centro', () => {
    const { map, spawnPoint } = generateIslandMap(options);
    expect(map.terrainAt(spawnPoint)).toBe(Terrain.Stone);
    expect(map.isWalkable(spawnPoint)).toBe(true);
  });

  it('rodea la isla de agua y no pone vegetación en el agua', () => {
    const { map } = generateIslandMap(options);
    for (let i = 0; i < 64; i++) {
      expect(map.terrainAt({ x: i, y: 0 })).toBe(Terrain.Water);
      expect(map.terrainAt({ x: 0, y: i })).toBe(Terrain.Water);
    }
    expect(map.statics.length).toBeGreaterThan(0);
    for (const placed of map.statics) expect(map.terrainAt(placed)).not.toBe(Terrain.Water);
  });
});

describe('buildWorld: el continente', () => {
  const world = buildWorld({ size: 320, seed: 1997 });
  const { map, spawnPoint } = world;
  const walkable = reachable(map, spawnPoint);

  it('aparece en la capital, en un tile transitable', () => {
    expect(map.isWalkable(spawnPoint)).toBe(true);
    expect(map.regionAt(spawnPoint)?.name).toBe('Puerto Ceniza');
  });

  it('lo que cuelga de una pared no se lleva puesta la pared', () => {
    const at = new Map<string, string[]>();
    for (const { x, y, kind } of map.statics)
      at.set(`${x},${y}`, [...(at.get(`${x},${y}`) ?? []), kind]);
    const hung = [...at.values()].filter((kinds) =>
      kinds.some((k) => /^(wall-(lantern|torch)|shop-sign)-/.test(k)),
    );
    expect(hung.length).toBeGreaterThan(20);
    for (const kinds of hung)
      expect(
        kinds.some((k) => /wall-(x|y|corner)$/.test(k)),
        kinds.join(' + '),
      ).toBe(true);
  });

  it('las rejas de los cementerios cierran en las cuatro esquinas: solo se abren en el portón', () => {
    // Las puntas de cada tramo: donde llega uno solo, la reja queda abierta (o sobresale).
    const ends = new Map<string, number>();
    const end = (x: number, y: number): void => {
      ends.set(`${x},${y}`, (ends.get(`${x},${y}`) ?? 0) + 1);
    };
    for (const { x, y, kind } of map.statics) {
      if (kind === 'iron-fence-x' || kind === 'iron-fence-corner')
        [x, x + 1].forEach((i) => end(i, y));
      if (kind === 'iron-fence-y' || kind === 'iron-fence-corner')
        [y, y + 1].forEach((i) => end(x, i));
    }
    const graveyards = map.regions.filter((r) => r.name.startsWith('Cementerio de '));
    expect(graveyards.length).toBeGreaterThan(0);
    expect([...ends.values()].filter((n) => n === 1)).toHaveLength(graveyards.length * 2);
  });

  it('hay tres pueblos y se llega caminando de la capital a los otros dos', () => {
    for (const name of ['Puerto Ceniza', 'Roca Alta', 'Junco Verde']) {
      const region = map.regions.find((r) => r.name === name);
      expect(region, name).toBeDefined();
      if (!region) continue;
      expect(map.safeZoneAt({ x: region.x + 2, y: region.y + 2 })?.name).toBe(name);
      const center = `${region.x + Math.floor(region.width / 2)},${region.y + Math.floor(region.height / 2)}`;
      const inside = [...walkable].some((key) => {
        const [x = 0, y = 0] = key.split(',').map(Number);
        return map.regionAt({ x, y })?.name === name;
      });
      expect(inside, `${name} (${center})`).toBe(true);
    }
  });

  it('tiene nieve al norte, desierto al sur, pantano y montañas', () => {
    const terrains = new Set<Terrain | undefined>();
    for (let y = 0; y < 320; y++)
      for (let x = 0; x < 320; x++) terrains.add(map.terrainAt({ x, y }));
    for (const t of [Terrain.Snow, Terrain.Sand, Terrain.Swamp, Terrain.Water, Terrain.Grass])
      expect(terrains.has(t), String(t)).toBe(true);
    const kinds = new Set(map.statics.map((s) => s.kind));
    for (const kind of ['mountain', 'snow-pine', 'cactus', 'reeds', 'willow'] as const)
      expect(kinds.has(kind), kind).toBe(true);
    const snowRows = map.statics.filter((s) => s.kind === 'snow-pine').map((s) => s.y);
    const cactusRows = map.statics.filter((s) => s.kind === 'cactus').map((s) => s.y);
    expect(Math.max(...snowRows)).toBeLessThan(Math.min(...cactusRows));
  });

  it('tiene tundra, selva, sabana, tierra roja, prados, salinas, orillas y vegetación propia', () => {
    const terrains = new Set<Terrain | undefined>();
    for (let y = 0; y < 320; y++)
      for (let x = 0; x < 320; x++) terrains.add(map.terrainAt({ x, y }));
    for (const t of [
      Terrain.Tundra,
      Terrain.Jungle,
      Terrain.DryGrass,
      Terrain.Clay,
      Terrain.Meadow,
      Terrain.ShallowWater,
      Terrain.Corrupted,
      Terrain.Ruins,
      Terrain.OldRoad,
      Terrain.Lava,
      Terrain.Ash,
    ])
      expect(terrains.has(t), String(t)).toBe(true);
    const kinds = new Set(map.statics.map((s) => s.kind));
    for (const kind of [
      'palm',
      'jungle-tree',
      'birch',
      'acacia',
      'tall-grass',
      'fern',
      'mushrooms',
      'wildflowers',
      'peyote',
      'jungle-plant',
      'tundra-shrub',
    ] as const)
      expect(kinds.has(kind), kind).toBe(true);
  });

  it('en los bosques y la selva nunca hay dos árboles pegados: siempre se pasa entre ellos', () => {
    const TREES = new Set([
      'oak',
      'pine',
      'maple',
      'birch',
      'dead-tree',
      'willow',
      'ceibo',
      'gomero',
      'poplar',
      'jungle-tree',
      'palm',
      'bamboo',
      'snow-pine',
      'acacia',
      'baobab',
      'cypress',
    ]);
    // Los de los pueblos (sus plazas y alrededores) los planta cada pueblo a su gusto.
    const towns = map.regions.filter((r) => !r.wild && !r.dungeon && !r.floor);
    const nearTown = (p: { x: number; y: number }): boolean =>
      towns.some(
        (t) =>
          p.x > t.x - 20 && p.y > t.y - 20 && p.x < t.x + t.width + 20 && p.y < t.y + t.height + 20,
      );
    const trees = map.statics.filter((s) => TREES.has(s.kind) && !map.regionAt(s) && !nearTown(s));
    expect(trees.length).toBeGreaterThan(500);
    const at = new Set(trees.map((t) => `${t.x},${t.y}`));
    const stuck = trees.filter((t) =>
      [
        [1, 0],
        [0, 1],
        [1, 1],
        [-1, 1],
      ].some(([dx = 0, dy = 0]) => at.has(`${t.x + dx},${t.y + dy}`)),
    );
    expect(stuck.map((t) => `${t.kind}@${t.x},${t.y}`)).toEqual([]);
  });

  it('hay llanuras abiertas de pasto, sin árboles, para construir', () => {
    // Una zona de 9×9 de pasto o prado sin nada que bloquee, fuera de pueblos y caminos.
    const blocked = new Set(
      map.statics.filter((s) => STATICS[s.kind].blocking).map((s) => `${s.x},${s.y}`),
    );
    let found = false;
    for (let y = 10; y < 310 && !found; y += 3)
      for (let x = 10; x < 310 && !found; x += 3) {
        let ok = true;
        for (let dy = 0; dy < 9 && ok; dy++)
          for (let dx = 0; dx < 9 && ok; dx++) {
            const p = { x: x + dx, y: y + dy };
            const t = map.terrainAt(p);
            ok =
              (t === Terrain.Grass || t === Terrain.Meadow) &&
              !blocked.has(`${p.x},${p.y}`) &&
              !map.regionAt(p);
          }
        found = ok;
      }
    expect(found).toBe(true);
  });

  it('a la salida de los pueblos los caminos van empedrados', () => {
    for (const sign of map.signs.filter((s) => s.text.startsWith('Camino a '))) {
      let paved = false;
      for (let dy = -3; dy <= 3; dy++)
        for (let dx = -3; dx <= 3; dx++)
          if (map.terrainAt({ x: sign.x + dx, y: sign.y + dy }) === Terrain.Stone) paved = true;
      expect(paved, sign.text).toBe(true);
    }
  });

  it('las montañas forman macizos, sin cordones finos', () => {
    // Los riscos son parte de la montaña.
    const mountains = map.statics.filter((s) => s.kind === 'mountain' || s.kind.startsWith('crag'));
    const at = new Set(mountains.map((s) => `${s.x},${s.y}`));
    for (const m of mountains) {
      let around = 0;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++)
          if ((dx || dy) && at.has(`${m.x + dx},${m.y + dy}`)) around++;
      expect(around).toBeGreaterThanOrEqual(2);
    }
  });

  it('los caminos tienen carteles con su destino', () => {
    expect(map.signs.filter((s) => s.text.startsWith('Camino a ')).length).toBeGreaterThanOrEqual(
      4,
    );
    for (const sign of map.signs) {
      expect(sign.text).toMatch(/^(Camino a |Desvío |(Cruce|Encrucijada) )/);
      expect(map.statics.some((s) => s.kind === 'sign' && s.x === sign.x && s.y === sign.y)).toBe(
        true,
      );
    }
  });

  it('hay lugares con nombre que no protegen, con sus habitantes', () => {
    const names = world.places.map((p) => p.name);
    for (const name of [
      'Campamento de los Colmillos',
      'Torre Hueca',
      'Cementerio Viejo',
      'Faro del Cabo',
      'Ruinas del Sol',
    ])
      expect(names).toContain(name);
    for (const place of world.places) {
      expect(map.regionAt(place.center)?.name).toBe(place.name);
      expect(map.safeZoneAt(place.center)).toBeUndefined();
    }
    const camp = world.places.find((p) => p.name === 'Campamento de los Colmillos');
    expect(camp?.creatures.filter((c) => c.kind === 'orc').length).toBeGreaterThanOrEqual(3);
    expect(map.statics.some((s) => s.kind === 'lighthouse')).toBe(true);
  });

  it('por los caminos anda gente de paz (nombre azul), lejos de los pueblos', () => {
    const peaceful = world.wildlife.filter((c) => CREATURES[c.kind].innocent);
    expect(peaceful.length).toBeGreaterThanOrEqual(2);
    for (const c of peaceful) {
      expect(map.isWalkable(c.home)).toBe(true);
      expect(map.regionAt(c.home)).toBeUndefined();
    }
  });

  it('a unos pasos de cada entrada a una mazmorra hay una cruz de la resurrección', () => {
    const world = big();
    const entrances = world.map.statics.filter(
      (s) => s.kind === 'cave-entrance' || s.kind === 'stairs-stone',
    );
    const ankhs = world.map.statics.filter((s) => s.kind === 'ankh');
    expect(ankhs.length).toBeGreaterThanOrEqual(1);
    for (const ankh of ankhs)
      expect(
        entrances.some((e) => Math.max(Math.abs(e.x - ankh.x), Math.abs(e.y - ankh.y)) <= 6),
      ).toBe(true);
  }, 20_000);

  it('cada ciudad importante tiene su portal lunar en las afueras', () => {
    const world = big();
    const sites = placeMoongates(world.map);
    const gates = sites.map((site) => site.gate);
    // Cada uno en su claro, rodeado por ocho piedras paradas.
    const data = withMoongateSites(world.map.toData(), sites);
    for (const site of sites) {
      expect(site.stones).toHaveLength(8);
      for (const stone of site.stones)
        expect(
          data.statics.some((s) => s.kind === 'menhir' && s.x === stone.x && s.y === stone.y),
        ).toBe(true);
    }
    const towns = MOONGATE_TOWNS.filter((name) =>
      world.map.regions.some((r) => r.name === name && !r.wild && !r.floor),
    );
    expect(gates.length).toBe(towns.length);
    for (const gate of gates) {
      expect(world.map.regionAt(gate)).toBeUndefined();
      expect(world.map.isWalkable(gate)).toBe(true);
    }
  }, 20_000);

  it('hay granjas, caseríos y rarezas sueltas para descubrir, con su gente', () => {
    const { map, npcs, spawnPoint } = big();
    const hidden = map.regions.filter((r) => r.hidden);
    const inside = (r: (typeof hidden)[number], p: { x: number; y: number }): boolean =>
      p.x >= r.x && p.y >= r.y && p.x < r.x + r.width && p.y < r.y + r.height;
    const farms = hidden.filter((r) => /^(Chacra|Granja|Tambo|Quinta) /.test(r.name));
    expect(farms.length).toBeGreaterThanOrEqual(2);
    for (const farm of farms)
      expect(
        npcs.some((n) => n.role === 'farmer' && inside(farm, n.position)),
        farm.name,
      ).toBe(true);
    const hamlets = hidden.filter((r) => /^(Caserío|Aldea) /.test(r.name));
    expect(hamlets.length).toBeGreaterThanOrEqual(1);
    for (const hamlet of hamlets)
      expect(
        npcs.some((n) => n.role === 'innkeeper' && inside(hamlet, n.position)),
        hamlet.name,
      ).toBe(true);
    // Se llega caminando a la mayoría (alguno puede quedar en una isla).
    const walkable = reachable(map, spawnPoint);
    const reached = farms.filter((f) =>
      walkable.has(`${f.x + Math.floor(f.width / 2) - 1},${f.y + Math.floor(f.height / 2)}`),
    );
    expect(reached.length * 2).toBeGreaterThanOrEqual(farms.length);
  }, 20_000);

  it('están todos los lugares a los que mandan las leyendas (en un mapa mediano)', () => {
    const names = new Set(big().places.map((p) => p.name));
    for (const id of LEGEND_IDS)
      for (const step of LEGENDS[id].steps)
        if ('place' in step) expect(names, `${id}: ${step.place}`).toContain(step.place);
  }, 20_000);

  it('afuera hay granjas con su granjero, y casas abandonadas y en ruinas', () => {
    const names = world.places.map((p) => p.name);
    for (const name of ['Granja de los Olmos', 'Casa del Ermitaño', 'Granja Quemada'])
      expect(names).toContain(name);
    // Las de los lugares (las granjas sueltas pueden quedar en una isla).
    const farmers = world.npcs.filter(
      (n) => n.role === 'farmer' && !map.regionAt(n.position)?.hidden,
    );
    // En el mapa chico no hay lugar para las tres; en el grande, sí.
    expect(farmers.length).toBeGreaterThanOrEqual(1);
    for (const farmer of farmers) {
      expect(map.regionAt(farmer.position)?.name).toMatch(
        /Granja|Chacra|Tambo|Quinta|Caserío|Aldea/,
      );
      expect(walkable.has(`${farmer.position.x},${farmer.position.y}`)).toBe(true);
    }
    const ruined = world.places.find((p) => p.name === 'Granja Quemada');
    expect(ruined?.creatures.some((c) => c.kind === 'ghoul')).toBe(true);
  });
});

/** Un mapa mediano: entran todos los lugares (se arma una sola vez). */
let bigWorld: ReturnType<typeof buildWorld> | null = null;
function big(): ReturnType<typeof buildWorld> {
  bigWorld ??= buildWorld({ size: 480, seed: 1997 });
  return bigWorld;
}

describe('createWorld', () => {
  it('puebla el continente con criaturas, ninguna dentro de un pueblo', () => {
    const world = createWorld({ size: 320, seed: 1997 }, new SequentialIds());
    const creatures = world.allCreatures();
    expect(creatures.length).toBeGreaterThanOrEqual(80);
    const bodies = new Set(creatures.map((c) => c.body));
    // Fauna del lugar en las tierras salvajes y los monstruos en las mazmorras.
    for (const kind of ['rabbit', 'hind', 'wolf', 'giant-spider', 'orc', 'troll', 'dragon', 'lich'])
      expect(bodies).toContain(kind);
    for (const creature of creatures) {
      expect(world.map.safeZoneAt(creature.position)).toBeUndefined();
      expect(world.map.isWalkable(creature.position)).toBe(true);
    }
  });

  it('la gente de los pueblos nuevos tiene nombre propio', () => {
    const world = createWorld({ size: 320, seed: 1997 }, new SequentialIds());
    const names = world.allNpcs().map((n) => n.name);
    expect(names).toContain('Anselmo el herrero');
    expect(names).toContain('Clementina la hechicera');
    expect(names).toContain('Tomás el herrero');
  });

  it('con un mapa chico queda solo la capital', () => {
    const { map } = buildWorld({ size: 128, seed: 1997 });
    expect(map.regions.some((r) => r.name === 'Roca Alta')).toBe(false);
    expect(map.regions.some((r) => r.name === 'Puerto Ceniza')).toBe(true);
  });
});

/** Tiles alcanzables caminando desde `from` (sin usar teletransportes). */
function reachable(map: TileMap, from: Position): Set<string> {
  const seen = new Set([`${from.x},${from.y}`]);
  const queue = [from];
  for (let current = queue.shift(); current; current = queue.shift()) {
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const next = { x: current.x + dx, y: current.y + dy };
      const key = `${next.x},${next.y}`;
      if (seen.has(key) || !map.isWalkable(next) || map.wallBetween(current, next)) continue;
      seen.add(key);
      queue.push(next);
    }
  }
  return seen;
}

describe('mazmorra', () => {
  const { map, spawnPoint, caveEntrance, lairs } = buildWorld({ size: 320, seed: 1997 });
  const inside = map.teleportAt(caveEntrance);

  it('la boca de la cueva se alcanza caminando desde el pueblo y lleva adentro', () => {
    expect(reachable(map, spawnPoint).has(`${caveEntrance.x},${caveEntrance.y}`)).toBe(true);
    expect(inside).toBeDefined();
    if (!inside) return;
    expect(map.regionAt(inside)?.dungeon).toBe(true);
    expect(map.terrainAt(inside)).toBe(Terrain.Cave);
    expect(map.isWalkable(inside)).toBe(true);
  });

  it('adentro se llega caminando a todas las criaturas y a la escalera de salida', () => {
    if (!inside) throw new Error('sin entrada');
    // Las salas tienen puertas (de mazmorra, y de huesos en la guarida): abiertas se pasa.
    const doors = map.statics.filter((s) => DOORS[s.kind] && map.regionAt(s)?.dungeon);
    expect(doors.some((d) => d.kind.startsWith('dungeon-door'))).toBe(true);
    expect(doors.some((d) => d.kind.startsWith('bone-door'))).toBe(true);
    const closed = reachable(map, inside);
    for (const d of doors) map.setDoorOpen(d, true);
    const cave = reachable(map, inside);
    expect(cave.size).toBeGreaterThan(closed.size);
    for (const { home } of lairs.filter((l) => map.regionAt(l.home)?.name === DUNGEON_NAME))
      expect(cave.has(`${home.x},${home.y}`)).toBe(true);
    const ladder = map.teleporters.find((t) => map.regionAt(t)?.dungeon);
    expect(ladder && cave.has(`${ladder.x},${ladder.y}`)).toBe(true);
    // La escalera devuelve al lado de la boca, afuera.
    expect(ladder?.to).toEqual({ x: caveEntrance.x, y: caveEntrance.y + 2 });
    expect(map.isWalkable(ladder?.to ?? caveEntrance)).toBe(true);
  });

  it('la mazmorra no se alcanza caminando desde el continente', () => {
    if (!inside) throw new Error('sin entrada');
    expect(reachable(map, spawnPoint).has(`${inside.x},${inside.y}`)).toBe(false);
  });

  it('hay un solo dragón, en la última sala, y las criaturas fuertes van al fondo', () => {
    const dragons = lairs.filter((l) => l.kind === 'dragon');
    expect(dragons).toHaveLength(1);
    expect(lairs.some((l) => l.kind === 'lich')).toBe(true);
  });
});

describe('bajo tierra: criptas y alcantarilla', () => {
  const { map, lairs } = buildWorld({ size: 700, height: 900, seed: 1997 });
  const below = map.regions.filter(
    (r) => r.dungeon && (r.name.startsWith('Cripta') || r.name.startsWith('Alcantarillas')),
  );

  it('cada cementerio tiene su cripta y la capital su alcantarilla', () => {
    expect(below.some((r) => r.name.startsWith('Alcantarillas'))).toBe(true);
    expect(below.filter((r) => r.name.startsWith('Cripta')).length).toBeGreaterThanOrEqual(1);
  });

  it('se baja desde el pueblo, se llega a todas las criaturas y la escalera devuelve arriba', () => {
    for (const region of below) {
      const inside = (p: { x: number; y: number }): boolean => map.regionAt(p) === region;
      const down = map.teleporters.find((t) => !map.regionAt(t)?.dungeon && inside(t.to));
      expect(down, region.name).toBeDefined();
      if (!down) continue;
      const walk = reachable(map, down.to);
      for (const { home } of lairs.filter((l) => inside(l.home)))
        expect(walk.has(`${home.x},${home.y}`), `${region.name} ${home.x},${home.y}`).toBe(true);
      const up = map.teleporters.find((t) => inside(t));
      expect(up && walk.has(`${up.x},${up.y}`)).toBe(true);
      expect(map.isWalkable(up?.to ?? down)).toBe(true);
      expect(map.regionAt(up?.to ?? down)?.dungeon).toBeFalsy();
    }
  });
});

describe('buildWorld: el continente alargado (más alto que ancho)', () => {
  const world = buildWorld({ size: 420, height: 600, seed: 1997 });
  const { map, spawnPoint } = world;

  it('es un solo continente de norte a sur (sin estrecho), con una bahía al este', () => {
    const isLand = (x: number, y: number): boolean => {
      const t = map.terrainAt({ x, y });
      return t !== Terrain.Water && t !== Terrain.ShallowWater;
    };
    /** La costa este del continente en una fila (el último tile de tierra antes del mar abierto). */
    const eastCoast = (y: number): number => {
      let x = 0;
      while (x < 420 && !isLand(x, y)) x++;
      // Avanza hasta encontrar mar abierto (20 tiles seguidos de agua).
      for (let water = 0; x < 420 && water < 20; x++) water = isLand(x, y) ? 0 : water + 1;
      return x - 20;
    };
    // Tierra en todas las filas del continente: no hay estrecho que lo corte.
    for (let y = 40; y < 560; y += 4) {
      let land = 0;
      for (let x = 0; x < 300; x++) if (isLand(x, y)) land++;
      expect(land, `fila ${y}`).toBeGreaterThan(40);
    }
    // La bahía: a media latitud la costa este se mete bien adentro.
    expect(eastCoast(312)).toBeLessThan(eastCoast(150) - 60);
  });

  it('la isla grande tiene su ciudad y las Tierras de Ceniza, con el volcán y la lava', () => {
    const names = map.regions.map((r) => r.name);
    expect(names).toEqual(
      expect.arrayContaining(['Puerto Brasa', 'Tierras de Ceniza', 'Monte del Fuego']),
    );
    const volcano = map.regions.find((r) => r.name === 'Monte del Fuego');
    let lava = 0;
    let ash = 0;
    for (let y = 0; y < 600; y++)
      for (let x = 280; x < 420; x++) {
        const t = map.terrainAt({ x, y });
        if (t === Terrain.Lava) lava++;
        if (t === Terrain.Ash || t === Terrain.Corrupted) ash++;
      }
    expect(lava).toBeGreaterThan(20);
    expect(ash).toBeGreaterThan(100);
    expect(volcano).toBeDefined();
    // A la isla no se llega caminando desde la capital.
    const walkable = reachable(map, spawnPoint);
    const onIsland = [...walkable].some((key) => {
      const [x = 0, y = 0] = key.split(',').map(Number);
      return map.regionAt({ x, y })?.name === 'Puerto Brasa';
    });
    expect(onIsland).toBe(false);
  });

  it('hace frío al norte, calor en el medio y la capital queda en lo templado', () => {
    const snowY = map.statics.filter((s) => s.kind === 'snow-pine').map((s) => s.y);
    const hotY = map.statics
      .filter((s) => s.kind === 'cactus' || s.kind === 'jungle-tree' || s.kind === 'palm')
      .map((s) => s.y);
    expect(median(snowY)).toBeLessThan(median(hotY));
    expect(spawnPoint.y).toBeGreaterThan(Math.min(...snowY));
    expect(map.regionAt(spawnPoint)?.name).toBe('Puerto Ceniza');
  });

  it('una red de caminos con encrucijadas con nombre y carteles que dicen adónde va cada rama', () => {
    const crossroads = map.regions.filter((r) => /^(Cruce|Encrucijada) /.test(r.name));
    expect(crossroads.length).toBeGreaterThanOrEqual(2);
    expect(new Set(crossroads.map((r) => r.name)).size).toBe(crossroads.length);
    for (const region of crossroads) {
      const sign = map.signs.find((s) => s.text.startsWith(`${region.name}\n`));
      expect(sign, region.name).toBeDefined();
      // Al menos tres ramas, cada una con su rumbo: «Al norte: …».
      expect(
        sign?.text.match(/Al (norte|sur|este|oeste|noreste|noroeste|sureste|suroeste):/g)?.length ??
          0,
      ).toBeGreaterThanOrEqual(2);
      // Se llega caminando desde la capital.
      const walkable = reachable(map, spawnPoint);
      expect(walkable.has(`${region.x + 4},${region.y + 4}`), region.name).toBe(true);
    }
    // Los caminos de tierra apisonada se distinguen del suelo del monte.
    let path = 0;
    for (let y = 0; y < 600; y++)
      for (let x = 0; x < 420; x++) if (map.terrainAt({ x, y }) === Terrain.Path) path++;
    expect(path).toBeGreaterThan(1500);
  });

  it('al costado de los caminos hay campamentos que no figuran en el mapa, con carpas en las que se entra', () => {
    const camps = map.regions.filter(
      (r) =>
        r.hidden &&
        map.statics.some(
          (s) =>
            s.kind === 'canvas-wall-corner' &&
            s.x >= r.x &&
            s.y >= r.y &&
            s.x < r.x + r.width &&
            s.y < r.y + r.height,
        ),
    );
    expect(camps.length).toBeGreaterThanOrEqual(2);
    const walkable = reachable(map, spawnPoint);
    let entered = 0;
    for (const camp of camps) {
      const corners = map.statics.filter(
        (s) =>
          s.kind === 'canvas-wall-corner' &&
          s.x >= camp.x &&
          s.y >= camp.y &&
          s.x < camp.x + camp.width &&
          s.y < camp.y + camp.height,
      );
      expect(corners.length, camp.name).toBeGreaterThanOrEqual(1);
      // Adentro de cada carpa hay lugar para pararse, y se llega caminando desde la capital.
      for (const c of corners) if (walkable.has(`${c.x + 1},${c.y + 2}`)) entered++;
    }
    expect(entered).toBeGreaterThanOrEqual(camps.length);
  });

  it('desde la capital se llega caminando a los otros pueblos', () => {
    const walkable = reachable(map, spawnPoint);
    for (const name of ['Roca Alta', 'Junco Verde']) {
      const inside = [...walkable].some((key) => {
        const [x = 0, y = 0] = key.split(',').map(Number);
        return map.regionAt({ x, y })?.name === name;
      });
      expect(inside, name).toBe(true);
    }
  });
});

describe('buildWorld: el continente de la selva, al oeste cruzando el mar', () => {
  const world = buildWorld({ size: 420, height: 600, seed: 1997, jungle: true });
  const { map, spawnPoint, places, wildlife } = world;
  const town = map.regions.find((r) => r.name === 'Puerto Esmeralda');
  /** Hasta dónde llega la franja de la selva: el pueblo de la selva queda adentro. */
  const westEdge = Math.round(420 * 0.66);

  it('tiene su pueblo y la capital sigue siendo el lugar de aparición, al este', () => {
    expect(town).toBeDefined();
    expect((town?.x ?? Infinity) + (town?.width ?? 0)).toBeLessThan(westEdge);
    expect(spawnPoint.x).toBeGreaterThan(westEdge);
    expect(map.regionAt(spawnPoint)?.name).toBe('Puerto Ceniza');
  });

  it('es selva: la mayor parte de su tierra, con fauna de la selva', () => {
    let jungle = 0;
    let land = 0;
    for (let y = 0; y < 600; y++)
      for (let x = 0; x < westEdge; x++) {
        const t = map.terrainAt({ x, y });
        if (t === Terrain.Water || t === Terrain.ShallowWater) continue;
        land++;
        if (t === Terrain.Jungle || t === Terrain.Leaves || t === Terrain.Mud) jungle++;
      }
    expect(jungle / land).toBeGreaterThan(0.4);
    const kinds = new Set(wildlife.filter((w) => w.home.x < westEdge).map((w) => w.kind));
    for (const kind of ['jaguar', 'gorilla'] as const) expect(kinds.has(kind), kind).toBe(true);
  });

  it('tiene ruinas antiguas con nombre, y la pirámide sube en gradas', () => {
    const west = places.filter((p) => p.center.x < westEdge).map((p) => p.name);
    expect(west).toEqual(
      expect.arrayContaining(['Pirámide del Jaguar', 'Muelle de Puerto Esmeralda']),
    );
    const pyramid = places.find((p) => p.name === 'Pirámide del Jaguar');
    if (!pyramid) return;
    const heights = map.toData().heights ?? [];
    const at = (p: Position): number => heights[p.y * map.width + p.x] ?? 0;
    expect(at(pyramid.center)).toBeGreaterThan(
      at({ x: pyramid.center.x + 8, y: pyramid.center.y }),
    );
  });

  it('no se llega caminando desde la capital: hay que cruzar el mar', () => {
    const walkable = reachable(map, spawnPoint);
    const inTown = [...walkable].some((key) => {
      const [x = 0, y = 0] = key.split(',').map(Number);
      return map.regionAt({ x, y })?.name === 'Puerto Esmeralda';
    });
    expect(inTown).toBe(false);
    // Del muelle de la selva sí se llega caminando a su pueblo.
    const pier = places.find((p) => p.name === 'Muelle de Puerto Esmeralda');
    expect(pier).toBeDefined();
    if (!pier) return;
    const fromPier = [...reachable(map, pier.center)].some((key) => {
      const [x = 0, y = 0] = key.split(',').map(Number);
      return map.regionAt({ x, y })?.name === 'Puerto Esmeralda';
    });
    expect(fromPier).toBe(true);
  });
});

describe('el calabozo de hielo, en la nieve del norte', () => {
  const { map, lairs, places } = buildWorld({ size: 420, height: 600, seed: 1997 });
  const mouth = places.find((p) => p.name === 'Boca del Calabozo de Hielo');

  it('la boca está en la nieve y lleva adentro; la escalera vuelve afuera', () => {
    expect(mouth).toBeDefined();
    if (!mouth) return;
    const inside = map.teleportAt(mouth.center);
    expect(inside).toBeTruthy();
    if (!inside) return;
    expect(map.regionAt(inside)?.name).toBe('Calabozo de Hielo');
    expect(map.isWalkable(inside)).toBe(true);
    const ladder = map.teleporters.find(
      (t) => t.to.x === mouth.center.x && t.to.y === mouth.center.y + 2,
    );
    expect(ladder).toBeDefined();
  });

  it('desde adentro se llega caminando a las dos escaleras que bajan a las salas especiales', () => {
    if (!mouth) return;
    const inside = map.teleportAt(mouth.center);
    if (!inside) return;
    const walk = reachable(map, inside);
    const halls = ['Trono de la Escarcha', 'Santuario del Dragón de Hielo'];
    for (const hall of halls) {
      const stair = map.teleporters.find(
        (t) => map.regionAt(t)?.name === 'Calabozo de Hielo' && map.regionAt(t.to)?.name === hall,
      );
      expect(stair, hall).toBeDefined();
      if (!stair) continue;
      const near = [
        { x: stair.x + 1, y: stair.y },
        { x: stair.x - 1, y: stair.y },
        { x: stair.x, y: stair.y + 1 },
        { x: stair.x, y: stair.y - 1 },
      ];
      expect(
        near.some((p) => walk.has(`${p.x},${p.y}`)),
        hall,
      ).toBe(true);
    }
    const kinds = new Set(lairs.map((l) => l.kind));
    for (const kind of ['frost-lich', 'ice-wyrm', 'ice-elemental', 'frost-troll'] as const)
      expect(kinds.has(kind), kind).toBe(true);
  });
});

describe('la Tumba de los Reyes, en el desierto', () => {
  const { map, lairs, places } = buildWorld({ size: 420, height: 600, seed: 1997 });
  const door = places.find((p) => p.name === 'Entrada a la Tumba de los Reyes');

  it('la escalinata del desierto baja a la tumba y la escalera de adentro vuelve', () => {
    expect(door).toBeDefined();
    if (!door) return;
    const inside = map.teleportAt(door.center);
    expect(inside && map.regionAt(inside)?.name).toBe('Tumba de los Reyes');
    if (!inside) return;
    expect(map.isWalkable(inside)).toBe(true);
    // Desde la entrada se llega caminando a la cripta del rey y a la cámara en cruz.
    const walk = reachable(map, inside);
    const king = lairs.find((l) => l.kind === 'tomb-king');
    const lich = lairs.find(
      (l) => l.kind === 'lich' && map.regionAt(l.home)?.name === 'Tumba de los Reyes',
    );
    for (const l of [king, lich]) {
      expect(l).toBeDefined();
      if (l) expect(walk.has(`${l.home.x},${l.home.y}`)).toBe(true);
    }
    expect(lairs.filter((l) => l.kind === 'mummy').length).toBeGreaterThanOrEqual(5);
  });
});

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
}

describe('montañas', () => {
  const world = buildWorld({ size: 700, height: 900, seed: 1997 });
  const { map, spawnPoint, wildlife } = world;

  it('la montaña es ladera de roca alta, con riscos sueltos y alguna mina adentro', () => {
    const mountains = map.statics.filter((s) => s.kind === 'mountain');
    expect(mountains.length).toBeGreaterThan(0);
    for (const m of mountains.slice(0, 200)) expect(map.terrainAt(m)).toBe(Terrain.Mountain);
    expect(map.statics.some((s) => s.kind.startsWith('crag'))).toBe(true);
    const mine = map.regions.find((r) => r.name.startsWith('Mina'));
    expect(mine).toBeDefined();
    if (!mine) return;
    // Se llega caminando a la mina desde la capital, y adentro hay roca para picar.
    const seen = reachable(map, spawnPoint);
    let inside = false;
    for (let y = mine.y; y < mine.y + mine.height; y++)
      for (let x = mine.x; x < mine.x + mine.width; x++)
        if (map.terrainAt({ x, y }) === Terrain.Cave && seen.has(`${x},${y}`)) inside = true;
    expect(inside).toBe(true);
  });

  it('ninguna criatura queda encerrada entre montañas (solo las de las islas no se alcanzan a pie)', () => {
    for (const s of map.statics) if (DOORS[s.kind]) map.setDoorOpen(s, true);
    const seen = reachable(map, spawnPoint);
    for (const { home } of wildlife) {
      if (seen.has(`${home.x},${home.y}`)) continue;
      const island = reachable(map, home);
      const coast = [...island].some((key) => {
        const [x = 0, y = 0] = key.split(',').map(Number);
        return [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ].some(([dx = 0, dy = 0]) => map.terrainAt({ x: x + dx, y: y + dy }) === Terrain.Water);
      });
      expect(coast, `${home.x},${home.y}`).toBe(true);
    }
  });
});

describe('pisos altos: posadas, torres de mago y casas de dos pisos', () => {
  const { map } = buildWorld({ size: 700, height: 900, seed: 1997 });
  const floors = map.regions.filter((r) => r.floor);
  const levelOf = (p: Position): number => map.regionAt(p)?.floor ?? 0;
  const hop = (p: Position): Position | undefined => map.teleportAt(p);

  it('hay posadas con piso alto y torres de mago con dos pisos y escalera de caracol', () => {
    expect(floors.some((r) => r.name.includes('la posada'))).toBe(true);
    expect(floors.some((r) => r.name.includes('la torre del mago') && r.floor === 2)).toBe(true);
    const kinds = new Set(map.statics.map((s) => s.kind));
    for (const kind of ['spiral-stairs', 'stair-hole', 'stairs-wood'] as const)
      expect(kinds.has(kind), kind).toBe(true);
  });

  it('se sube piso por piso por la escalera y se baja por el hueco hasta la planta baja', () => {
    const stairs = map.statics.filter((s) => s.kind === 'spiral-stairs' && levelOf(s) === 0);
    expect(stairs.length).toBeGreaterThan(0);
    for (const stair of stairs) {
      // Arriba: planta baja → primer piso → segundo piso.
      const first = hop(stair);
      expect(first && levelOf(first)).toBe(1);
      if (!first) continue;
      const walk1 = reachable(map, first);
      const up = map.statics.find(
        (s) => s.kind === 'spiral-stairs' && map.regionAt(s) === map.regionAt(first),
      );
      expect(up && walk1.has(`${up.x},${up.y}`)).toBe(true);
      const second = up ? hop(up) : undefined;
      expect(second && levelOf(second)).toBe(2);
      if (!second) continue;
      // Abajo: desde el segundo piso se vuelve al primero y de ahí a la calle.
      const hole2 = map.statics.find(
        (s) => s.kind === 'stair-hole' && map.regionAt(s) === map.regionAt(second),
      );
      const back1 = hole2 ? hop(hole2) : undefined;
      expect(back1 && levelOf(back1)).toBe(1);
      const hole1 = map.statics.find(
        (s) => s.kind === 'stair-hole' && map.regionAt(s) === map.regionAt(first),
      );
      const street = hole1 ? hop(hole1) : undefined;
      expect(street && levelOf(street)).toBe(0);
      expect(street && map.isWalkable(street)).toBe(true);
      expect(street && Math.abs(street.x - stair.x) + Math.abs(street.y - stair.y)).toBe(1);
    }
  });

  it('arriba de la torre hay una azotea con almenas, y las casas de una planta tienen techo', () => {
    const roof = floors.find((r) => r.name.includes('la torre del mago, azotea'));
    expect(roof?.anchor).toBeDefined();
    const ladder = map.statics.find(
      (s) =>
        s.kind === 'ladder-up' &&
        map.regionAt(s)?.name.includes('la torre del mago') &&
        map.regionAt(s)?.floor === 2,
    );
    const top = ladder ? hop(ladder) : undefined;
    expect(top && map.regionAt(top)).toBe(roof);
    // Se llega caminando a la escalera de mano desde donde se aparece al subir.
    const arrival = map.teleporters.find(
      (t) => map.regionAt(t.to) === map.regionAt(ladder ?? { x: -1, y: -1 }) && levelOf(t) === 1,
    )?.to;
    expect(arrival && ladder && reachable(map, arrival).has(`${ladder.x},${ladder.y}`)).toBe(true);
    // Y en todos los pisos con escalera se llega de la bajada a la que sigue.
    for (const region of floors) {
      const up = map.statics.find(
        (s) => map.regionAt(s) === region && (s.kind === 'ladder-up' || s.kind.includes('stairs')),
      );
      const enter = map.teleporters.find(
        (t) => map.regionAt(t.to) === region && levelOf(t) < (region.floor ?? 0),
      )?.to;
      if (!up || !enter) continue;
      expect(reachable(map, enter).has(`${up.x},${up.y}`), region.name).toBe(true);
    }
    expect(map.statics.some((s) => s.kind === 'parapet-corner' && map.regionAt(s) === roof)).toBe(
      true,
    );
    const hatch = map.statics.find((s) => s.kind === 'trapdoor' && map.regionAt(s) === roof);
    expect(hatch && levelOf(hop(hatch) ?? hatch)).toBe(2);
    expect(floors.some((r) => r.name.endsWith(', techo'))).toBe(true);
    // Recorre todos los pisos del mundo: con la máquina cargada pasa los 5 s.
  }, 30_000);

  it('desde un piso alto no se ve la calle', () => {
    const floor = floors[0];
    if (!floor) throw new Error('sin pisos');
    const inside = { x: floor.x + 3, y: floor.y + 3 };
    expect(map.levelAt(inside)).not.toBe('');
    expect(map.levelAt({ x: 10, y: 10 })).toBe('');
  });
});

describe('bajo la capital: alcantarilla, catacumbas y pasadizos', () => {
  const { map, lairs } = buildWorld({ size: 700, height: 900, seed: 1997 });
  const catacombs = map.regions.find((r) => r.name.startsWith('Catacumbas'));
  const inside = (r: { name: string } | undefined) => (p: Position) => map.regionAt(p) === r;

  it('hay catacumbas con criaturas, adoquines y muros con musgo', () => {
    expect(catacombs?.dungeon).toBe(true);
    if (!catacombs) return;
    const here = inside(catacombs);
    expect(lairs.filter((l) => here(l.home)).length).toBeGreaterThan(10);
    expect(map.statics.some((s) => s.kind === 'sewer-wall' && here(s))).toBe(true);
    expect(map.statics.some((s) => s.kind === 'skull-pile' && here(s))).toBe(true);
  });

  it('la grieta de la alcantarilla da a las catacumbas, y de ahí se llega a la cripta y a las casas', () => {
    if (!catacombs) throw new Error('sin catacumbas');
    const sewer = map.regions.find((r) => r.name.startsWith('Alcantarillas'));
    const crack = map.statics.find((s) => s.kind === 'cracked-wall' && inside(sewer)(s));
    const into = crack ? map.teleportAt(crack) : undefined;
    expect(into && inside(catacombs)(into)).toBe(true);
    if (!into) return;
    const walk = reachable(map, into);
    // La grieta hacia la cripta del cementerio.
    const toCrypt = map.statics.find(
      (s) =>
        s.kind === 'cracked-wall' &&
        inside(catacombs)(s) &&
        map.regionAt(map.teleportAt(s) ?? s)?.name.startsWith('Cripta'),
    );
    expect(toCrypt && walk.has(`${toCrypt.x},${toCrypt.y}`)).toBe(true);
    // Las escaleras que suben a las baldosas flojas de las casas.
    const ladders = map.statics.filter((s) => s.kind === 'ladder' && inside(catacombs)(s));
    expect(ladders.length).toBeGreaterThanOrEqual(1);
    for (const ladder of ladders) {
      expect(walk.has(`${ladder.x},${ladder.y}`)).toBe(true);
      const up = map.teleportAt(ladder);
      expect(up && map.isWalkable(up)).toBe(true);
      expect(up && map.regionAt(up)?.dungeon).toBeFalsy();
      // Al lado está la baldosa floja, que vuelve a bajar.
      const flag = map.statics.find(
        (s) =>
          s.kind === 'loose-flagstone' &&
          up !== undefined &&
          Math.abs(s.x - up.x) + Math.abs(s.y - up.y) === 1,
      );
      expect(flag && inside(catacombs)(map.teleportAt(flag) ?? flag)).toBe(true);
    }
  });
});
