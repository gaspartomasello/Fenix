import type { Position } from '../geometry/position';
import type { TileMap } from '../world/tile-map';
import type { Notoriety } from './reputation';

/**
 * Cómo reacciona el mundo ante los asesinos: la gente se escapa, los
 * comerciantes les cobran más (o no los atienden) y los guardias los
 * reconocen de más lejos. En el Refugio de los Bandidos a nadie le importa.
 */

/** A cuántos tiles un vecino ve venir a un asesino y se escapa. */
export const FLEE_RANGE = 7;
/** Cuánto más de lo que pasea se aleja de su casa al escapar. */
export const FLEE_EXTRA = 4;
/** Entre paso y paso de quien escapa (corre). */
export const FLEE_STEP_MS = 250;
/** Cada cuánto vuelve a gritar el mismo vecino. */
export const FLEE_SHOUT_MS = 20_000;

/** A qué distancia un guardia ve a un criminal o a una fiera dentro de la ciudad. */
export const GUARD_SIGHT = 14;
/** A un asesino lo reconoce desde más lejos. */
export const MURDERER_SIGHT = 18;

export interface TradeTerms {
  /** No le vende ni le compra. */
  readonly refuses: boolean;
  /** Cuánto más cobra (y cuánto menos paga): 1 es lo normal. */
  readonly factor: number;
}

const NORMAL: TradeTerms = { refuses: false, factor: 1 };

/**
 * Las condiciones de un comerciante parado en `at`. En un pueblo con guardias
 * no atiende asesinos; en el campo les cobra el doble. A los criminales, un
 * cuarto más. En un pueblo sin ley, el precio es el mismo para todos.
 */
export function tradeTerms(notoriety: Notoriety, map: TileMap, at: Position): TradeTerms {
  if (notoriety === 'innocent' || notoriety === 'invulnerable') return NORMAL;
  const region = map.regionAt(at);
  if (region?.town && region.wild) return NORMAL;
  if (notoriety === 'criminal') return { refuses: false, factor: 1.25 };
  return { refuses: map.safeZoneAt(at) !== undefined, factor: 2 };
}

/** Lo que cobra por algo que vale `price`. */
export function askedPrice(price: number, terms: TradeTerms): number {
  return Math.ceil(price * terms.factor);
}

/** Lo que paga por algo que vale `price` (nunca menos de una moneda). */
export function offeredPrice(price: number, terms: TradeTerms): number {
  return Math.max(1, Math.floor(price / terms.factor));
}

/** Lo que se aclara en la tienda (null si atiende como siempre). */
export function termsNote(terms: TradeTerms): string | null {
  if (terms.refuses) return 'No atiende asesinos.';
  if (terms.factor >= 2) return 'Te reconoce: cobra el doble y paga la mitad.';
  return terms.factor > 1 ? 'Desconfía de vos: cobra más caro y paga menos.' : null;
}
