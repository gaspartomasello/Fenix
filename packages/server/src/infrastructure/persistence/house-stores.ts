import type { HouseStore } from '../../application/ports';
import { parseHouseList, type SavedHouse } from '../../domain/persistence/saved-house';
import { JsonFileListStore } from './list-stores';

/** Las casas en un archivo JSON. */
export class JsonFileHouseStore extends JsonFileListStore<SavedHouse> implements HouseStore {
  constructor(path: string) {
    super(path, parseHouseList);
  }
}
