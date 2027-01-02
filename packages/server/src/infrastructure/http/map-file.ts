import { createHash } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { brotliCompressSync, constants, gzipSync } from 'node:zlib';
import { encodeMap } from '@fenix/shared/world/map-codec';
import type { TileMapData } from '@fenix/shared/world/tile-map';

/**
 * El mapa, listo para bajar: se arma y se comprime una sola vez al arrancar.
 * Su dirección sale del contenido, así el navegador lo guarda para siempre y
 * un mundo nuevo tiene otra. (Mandarlo entero a cada uno que entraba congelaba
 * el juego para todos.)
 */
export class MapFile {
  readonly url: string;
  private readonly gzip: Buffer;
  private readonly brotli: Buffer;

  constructor(map: TileMapData) {
    const raw = Buffer.from(JSON.stringify(encodeMap(map)));
    this.gzip = gzipSync(raw);
    this.brotli = brotliCompressSync(raw, {
      params: {
        [constants.BROTLI_PARAM_QUALITY]: 6,
        [constants.BROTLI_PARAM_LGWIN]: constants.BROTLI_MAX_WINDOW_BITS,
        [constants.BROTLI_PARAM_SIZE_HINT]: raw.length,
      },
    });
    const mark = createHash('sha256').update(raw).digest('hex').slice(0, 16);
    this.url = `/mundo/${mark}.json`;
  }

  /** Lo que pesa al bajarlo. */
  get bytes(): number {
    return this.brotli.length;
  }

  serve(req: IncomingMessage, res: ServerResponse): void {
    const brotli = /\bbr\b/.test(String(req.headers['accept-encoding'] ?? ''));
    const body = brotli ? this.brotli : this.gzip;
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Encoding': brotli ? 'br' : 'gzip',
      'Content-Length': body.length,
      'Cache-Control': 'public, max-age=31536000, immutable',
      Vary: 'Accept-Encoding',
    });
    res.end(req.method === 'HEAD' ? undefined : body);
  }
}
