import { describe, expect, it } from 'vitest';
import { Direction } from '../geometry/direction';
import { hasLineOfSight } from './line-of-sight';
import { canStep } from './movement';
import { Terrain } from '../world/terrain';
import { TileMap } from '../world/tile-map';
import { wallEdges, type StaticPlacement } from '../world/statics';

const meadow = (statics: StaticPlacement[]): TileMap =>
  new TileMap({
    width: 7,
    height: 7,
    terrain: new Array<Terrain>(49).fill(Terrain.Grass),
    statics,
  });

/** Un cuarto cerrado de 3 × 3 (de 2,2 a 4,4), armado como las casas. */
function room(): StaticPlacement[] {
  const walls: StaticPlacement[] = [{ kind: 'wall-corner', x: 2, y: 2 }];
  for (const i of [3, 4])
    walls.push({ kind: 'wall-x', x: i, y: 2 }, { kind: 'wall-y', x: 2, y: i });
  for (const i of [2, 3, 4])
    walls.push({ kind: 'wall-x', x: i, y: 5 }, { kind: 'wall-y', x: 5, y: i });
  return [...walls, { kind: 'wall-post', x: 5, y: 5 }];
}

describe('paredes finas: cierran el borde, no el tile', () => {
  it('se puede estar pegado a la pared de los dos lados, pero no cruzarla', () => {
    const map = meadow([{ kind: 'palisade-y', x: 3, y: 3 }]);
    expect(map.isWalkable({ x: 3, y: 3 })).toBe(true);
    // Hasta el tile de la pared, desde adelante, se llega.
    expect(canStep(map, { x: 4, y: 3 }, Direction.West)).toBe(true);
    expect(canStep(map, { x: 3, y: 3 }, Direction.West)).toBe(false);
    expect(canStep(map, { x: 2, y: 3 }, Direction.East)).toBe(false);
  });

  it('de un cuarto cerrado no se sale ni se ve por ningún lado, tampoco en diagonal', () => {
    const map = meadow(room());
    const inside = (x: number, y: number): boolean => x >= 2 && y >= 2 && x <= 4 && y <= 4;
    for (let y = 1; y <= 5; y++)
      for (let x = 1; x <= 5; x++)
        for (let d = 0; d < 8; d++) {
          const from = { x, y };
          const dx = [0, 1, 1, 1, 0, -1, -1, -1][d] ?? 0;
          const dy = [-1, -1, 0, 1, 1, 1, 0, -1][d] ?? 0;
          const to = { x: x + dx, y: y + dy };
          const crosses = inside(x, y) !== inside(to.x, to.y);
          expect(canStep(map, from, d as Direction), `${x},${y} → ${to.x},${to.y}`).toBe(!crosses);
          expect(hasLineOfSight(map, from, to), `vista ${x},${y} → ${to.x},${to.y}`).toBe(!crosses);
        }
  });

  it('una cerca baja frena pero deja ver; un árbol o una torre siguen ocupando su tile', () => {
    const map = meadow([{ kind: 'fence-x', x: 3, y: 3 }]);
    expect(canStep(map, { x: 3, y: 2 }, Direction.South)).toBe(false);
    expect(hasLineOfSight(map, { x: 3, y: 2 }, { x: 3, y: 3 })).toBe(true);
    for (const kind of ['oak', 'tower', 'cave-wall', 'bookshelf-x'] as const)
      expect(wallEdges(kind)).toBeNull();
  });
});
