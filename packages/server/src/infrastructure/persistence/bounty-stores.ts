import type { BountyStore } from '../../application/ports';
import { parseBountyList, type BountyRecord } from '../../domain/social/bounty-record';
import { JsonFileListStore } from './list-stores';

/** Las recompensas pendientes en un archivo JSON. */
export class JsonFileBountyStore extends JsonFileListStore<BountyRecord> implements BountyStore {
  constructor(path: string) {
    super(path, parseBountyList);
  }
}
