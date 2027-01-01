import { CHEST_ART } from '../housing/furniture';
import type { StaticKind } from '../world/statics';
import type { ItemKind } from './item-catalog';

/**
 * Objetos fijos del suelo que se ven como una pieza del mundo, a su tamaño:
 * los cofres de las casas y el tablón de recompensas.
 */
export const FIXTURE_ART: Readonly<Partial<Record<ItemKind, StaticKind>>> = {
  ...CHEST_ART,
  'bounty-board': 'bounty-board',
};
