import { describe, expect, it } from 'vitest';
import { Terrain } from '@fenix/shared/world/terrain';
import { drawTerrainTile, TERRAIN_ART_SIZE, TERRAIN_VARIANTS } from './terrain-art';

describe.each([
  ['adoquines de azotea', Terrain.RoofCobble],
  ['lajas', Terrain.Flagstone],
  ['tablones', Terrain.Wood],
  ['tejuelas', Terrain.RoofShake],
])('%s', (_name, terrain) => {
  const tiles = Array.from({ length: TERRAIN_VARIANTS }, (_, v) => drawTerrainTile(terrain, v));

  it('cada variante tiene sus piedras, para que no se note la repetición', () => {
    const drawings = new Set(tiles.map((t) => Array.from(t.data).join()));
    expect(drawings.size).toBe(TERRAIN_VARIANTS);
  });

  it('en los bordes todas las variantes son iguales: empalman en cualquier orden', () => {
    const half = TERRAIN_ART_SIZE / 2;
    for (let y = 0; y < TERRAIN_ART_SIZE; y++)
      for (let x = 0; x < TERRAIN_ART_SIZE; x++) {
        const reach = Math.abs(x + 0.5 - half) + Math.abs(y + 0.5 - half);
        if (reach > half || reach < half - 0.5) continue;
        const at = (y * TERRAIN_ART_SIZE + x) * 4;
        const colors = new Set(tiles.map((t) => Array.from(t.data.slice(at, at + 4)).join()));
        expect(colors.size, `${x},${y}`).toBe(1);
      }
  });
});
