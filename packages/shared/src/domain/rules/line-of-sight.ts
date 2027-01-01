import type { Position } from '../geometry/position';
import type { TileMap } from '../world/tile-map';

/**
 * Línea de visión: entre dos lugares no tiene que haber nada que
 * tape la vista (una pared, una reja, una puerta cerrada, la roca). Se recorre
 * la recta tile por tile sin contar las puntas; al pasar en diagonal entre dos
 * tiles tapados (una esquina de pared) tampoco se ve. Además, los dos lugares
 * tienen que estar en el mismo nivel: desde un piso alto no se ve la calle.
 */
export function hasLineOfSight(map: TileMap, from: Position, to: Position): boolean {
  if (map.levelAt(from) !== map.levelAt(to)) return false;
  let x = from.x;
  let y = from.y;
  const dx = Math.abs(to.x - x);
  const dy = Math.abs(to.y - y);
  const sx = to.x > x ? 1 : -1;
  const sy = to.y > y ? 1 : -1;
  let error = dx - dy;
  while (x !== to.x || y !== to.y) {
    const doubled = error * 2;
    const stepX = doubled > -dy;
    const stepY = doubled < dx;
    const here = { x, y };
    const next = { x: stepX ? x + sx : x, y: stepY ? y + sy : y };
    if (stepX && stepY) {
      const shut = (side: Position): boolean =>
        map.blocksSight(side) ||
        map.wallBetween(here, side, true) ||
        map.wallBetween(side, next, true);
      if (shut({ x: next.x, y }) && shut({ x, y: next.y })) return false;
    } else if (map.wallBetween(here, next, true)) return false;
    if (stepX) {
      error -= dy;
      x += sx;
    }
    if (stepY) {
      error += dx;
      y += sy;
    }
    if ((x !== to.x || y !== to.y) && map.blocksSight({ x, y })) return false;
  }
  return true;
}
