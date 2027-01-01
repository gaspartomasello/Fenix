import { directionOffset, type Direction } from '../geometry/direction';
import type { Position } from '../geometry/position';
import type { TileMap } from '../world/tile-map';

/** Tiempos de movimiento a pie, iguales a los del juego (ms por tile). */
export const MOVE_DURATION_MS = {
  walk: 400,
  run: 200,
} as const;

export type MoveMode = keyof typeof MOVE_DURATION_MS;

export function isMoveMode(value: unknown): value is MoveMode {
  return value === 'walk' || value === 'run';
}

/** Montado: al paso se va como corriendo a pie y al galope, al doble. */
export const MOUNTED_MOVE_DURATION_MS = {
  walk: 200,
  run: 100,
} as const;

export function moveDuration(mode: MoveMode, mounted = false): number {
  return (mounted ? MOUNTED_MOVE_DURATION_MS : MOVE_DURATION_MS)[mode];
}

/**
 * Regla compartida de paso: el destino debe ser transitable, sin una pared en
 * el borde que se cruza. En diagonal hace falta poder ir por alguno de los dos
 * costados: no se "cortan esquinas" ni se pasa por donde se juntan dos paredes.
 */
export function canStep(map: TileMap, from: Position, direction: Direction): boolean {
  const offset = directionOffset(direction);
  const target = { x: from.x + offset.x, y: from.y + offset.y };
  if (!map.isWalkable(target)) return false;

  const isDiagonal = offset.x !== 0 && offset.y !== 0;
  if (!isDiagonal) return !map.wallBetween(from, target);

  const sideA = { x: from.x + offset.x, y: from.y };
  const sideB = { x: from.x, y: from.y + offset.y };
  const opens = (side: Position): boolean =>
    map.isWalkable(side) && !map.wallBetween(from, side) && !map.wallBetween(side, target);
  return opens(sideA) || opens(sideB);
}

/**
 * Resbalar contra una pared: un paso en diagonal de la grilla
 * (arriba, abajo, izquierda o derecha en la pantalla) que choca prueba las
 * dos direcciones vecinas y sigue por la que esté libre; si las dos lo
 * están, va hacia donde tira más el jugador (`lean`). De frente contra algo
 * (norte, sur, este u oeste de la grilla) no hay hacia dónde resbalar: se
 * frena. Devuelve la dirección en que se puede dar el paso, o null.
 */
export function slideDirection(
  map: TileMap,
  from: Position,
  direction: Direction,
  lean?: Direction,
): Direction | null {
  if (canStep(map, from, direction)) return direction;
  if (direction % 2 === 0) return null;
  const left = ((direction + 7) % 8) as Direction;
  const right = ((direction + 1) % 8) as Direction;
  const order = lean === right ? [right, left] : [left, right];
  return order.find((d) => canStep(map, from, d)) ?? null;
}
