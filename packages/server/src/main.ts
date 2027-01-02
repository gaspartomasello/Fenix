import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createGame } from './application/game';
import { WorldClock } from './domain/world-clock';
import { loadConfig } from './infrastructure/config';
import { createWorld } from './infrastructure/content/world-builder';
import { MapFile } from './infrastructure/http/map-file';
import { createHttpServer } from './infrastructure/http/static-server';
import { GameSocketServer } from './infrastructure/network/game-socket-server';
import { SessionRegistry } from './infrastructure/network/session-registry';
import { JsonFileAccountStore } from './infrastructure/persistence/account-stores';
import { JsonFileCharacterStore } from './infrastructure/persistence/json-file-character-store';
import { JsonFileBountyStore } from './infrastructure/persistence/bounty-stores';
import { JsonFileHouseStore } from './infrastructure/persistence/house-stores';
import { ScryptPasswordHasher } from './infrastructure/system/scrypt-password-hasher';
import { SeededRandom } from './infrastructure/system/seeded-random';
import { SystemClock } from './infrastructure/system/system-clock';
import { startTicker } from './infrastructure/system/ticker';
import { UuidGenerator } from './infrastructure/system/uuid-generator';

/** Raíz de composición: el único lugar que conoce todas las piezas concretas. */
function main(): void {
  // src/main.ts y dist/main.js están al mismo nivel: el cliente queda en ../../client/dist.
  const config = loadConfig(fileURLToPath(new URL('../../client/dist', import.meta.url)));
  const ids = new UuidGenerator();
  const world = createWorld(
    { size: config.mapSize, height: config.mapHeight, seed: config.mapSeed },
    ids,
  );
  const mapFile = new MapFile(world.map.toData());
  const sessions = new SessionRegistry();
  const clock = new SystemClock();
  const characters = new JsonFileCharacterStore(join(config.dataDir, 'personajes.json'));
  const accounts = new JsonFileAccountStore(join(config.dataDir, 'cuentas.json'));
  const houses = new JsonFileHouseStore(join(config.dataDir, 'casas.json'));
  const bounties = new JsonFileBountyStore(join(config.dataDir, 'recompensas.json'));
  const app = createGame({
    world,
    worldClock: new WorldClock(clock.now(), config.startHour),
    clock,
    ids,
    random: new SeededRandom(Date.now()),
    notifier: sessions,
    characters,
    accounts,
    houses,
    bounties,
    passwords: new ScryptPasswordHasher(),
    testCharacters: config.testCharacters,
    admins: config.admins,
    mapLink: { url: mapFile.url },
    onError: errorLog(),
  });
  warnAboutNames(
    config.admins,
    config.testCharacters,
    (name) => characters.find(name) !== undefined,
  );

  const stopTicker = startTicker(
    (now) => app.tick(now),
    () => clock.now(),
  );
  const httpServer = createHttpServer(config.clientDist, mapFile);
  const sockets = new GameSocketServer(httpServer, app, sessions, {
    trustProxy: config.trustProxy,
  });

  httpServer.listen(config.port, config.host, () => {
    console.info(`[fenix] servidor escuchando en http://${config.host}:${config.port}`);
  });

  const shutdown = (): void => {
    console.info('[fenix] apagando…');
    stopTicker();
    app.saveAll();
    characters.flush();
    accounts.flush();
    houses.flush();
    bounties.flush();
    void sockets.close().then(() => httpServer.close(() => process.exit(0)));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

/** Anota los errores de los módulos: el mismo, como mucho una vez por minuto. */
function errorLog(): (where: string, error: unknown) => void {
  const last = new Map<string, number>();
  return (where, error) => {
    const now = Date.now();
    if (now - (last.get(where) ?? 0) < 60_000) return;
    last.set(where, now);
    console.error(`[fenix] error en «${where}»:`, error);
  };
}

/** Avisa de lo que no conviene en un servidor abierto. */
function warnAboutNames(
  admins: readonly string[],
  testCharacters: readonly string[],
  exists: (name: string) => boolean,
): void {
  if (testCharacters.length > 0)
    console.warn('[fenix] TEST_CHARACTERS tiene nombres: esos personajes son administradores.');
  for (const name of admins)
    if (!exists(name))
      console.warn(
        `[fenix] ADMINS nombra a «${name}», que todavía no existe. Su nombre queda reservado: ` +
          'para crearlo, sacarlo de ADMINS, crear el personaje y volver a ponerlo.',
      );
}

main();
