import type { BountyStore } from '../../application/ports';
import { parseBountyList, type BountyRecord } from '../../domain/social/bounty-record';
import type { KeyValueStorage } from './key-value-character-store';

const STORAGE_KEY = 'fenix.recompensas';

/** Las recompensas guardadas en el navegador (modo solo); si no deja guardar, duran la partida. */
export class KeyValueBountyStore implements BountyStore {
  constructor(private readonly storage: KeyValueStorage) {}

  load(): BountyRecord[] {
    try {
      const raw = this.storage.getItem(STORAGE_KEY);
      return raw ? parseBountyList(raw) : [];
    } catch {
      return [];
    }
  }

  save(records: readonly BountyRecord[]): void {
    try {
      this.storage.setItem(STORAGE_KEY, JSON.stringify(records));
    } catch {
      // Sin espacio o sin permiso: se conservan en memoria mientras dure la partida.
    }
  }
}
