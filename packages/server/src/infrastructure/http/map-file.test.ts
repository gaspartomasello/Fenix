import type { AddressInfo } from 'node:net';
import { decodeMap, type CompactMapData } from '@fenix/shared/world/map-codec';
import { afterEach, describe, expect, it } from 'vitest';
import { generateIslandMap } from '../content/procedural-map';
import { MapFile } from './map-file';
import { createHttpServer } from './static-server';

const { map } = generateIslandMap({ width: 48, height: 48, seed: 7 });

describe('el mapa para bajar', () => {
  let stop: (() => void) | undefined;
  afterEach(() => stop?.());

  it('llega comprimido, se guarda en el navegador y es igual al del servidor', async () => {
    const file = new MapFile(map.toData());
    const http = createHttpServer(null, file);
    await new Promise<void>((resolve) => http.listen(0, '127.0.0.1', resolve));
    stop = () => http.close();
    const base = `http://127.0.0.1:${(http.address() as AddressInfo).port}`;
    for (const encoding of ['br', 'gzip']) {
      const response = await fetch(base + file.url, { headers: { 'accept-encoding': encoding } });
      expect(response.headers.get('content-encoding')).toBe(encoding);
      expect(response.headers.get('cache-control')).toMatch(/immutable/);
      const received = decodeMap((await response.json()) as CompactMapData);
      expect(received.statics).toEqual(map.toData().statics);
      expect(Array.from(received.terrain)).toEqual(Array.from(map.toData().terrain));
    }
    expect((await fetch(`${base}/mundo/otro.json`)).status).toBe(404);
  });

  it('un mundo distinto tiene otra dirección', () => {
    const other = generateIslandMap({ width: 48, height: 48, seed: 8 }).map;
    expect(new MapFile(other.toData()).url).not.toBe(new MapFile(map.toData()).url);
  });
});
