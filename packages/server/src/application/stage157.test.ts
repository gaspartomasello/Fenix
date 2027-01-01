import { DEFAULT_APPEARANCE } from '@fenix/shared/character/appearance';
import { VENDORS } from '@fenix/shared/economy/vendors';
import { tileDistance } from '@fenix/shared/geometry/position';
import { MURDERER_KILLS } from '@fenix/shared/social/reputation';
import { Terrain } from '@fenix/shared/world/terrain';
import { TileMap, type RegionData } from '@fenix/shared/world/tile-map';
import { describe, expect, it } from 'vitest';
import { emptyChanges } from '../domain/items/items';
import { Npc } from '../domain/npcs/npc';
import { World } from '../domain/world';
import { WorldClock } from '../domain/world-clock';
import { FakeClock, FixedRandom, RecordingNotifier, SequentialIds } from '../test-support/fakes';
// <módulos>
import { gameWith } from '../test-support/game';
import { dreadModule } from './features/dread/dread.module';
import { economyModule } from './features/economy/economy.module';
import { townLifeModule } from './features/town-life/town-life.module';
import { combatModule } from './features/combat/combat.module';
// </módulos>

const newGame = gameWith([economyModule, combatModule, townLifeModule, dreadModule]);

function setup(region: Partial<RegionData> = {}) {
  const map = new TileMap({
    width: 40,
    height: 40,
    terrain: new Array<Terrain>(1600).fill(Terrain.Grass),
    regions: [{ name: 'Lugar', x: 0, y: 0, width: 40, height: 40, ...region }],
  });
  const world = new World(map, { x: 20, y: 20 });
  const clock = new FakeClock(0);
  const notifier = new RecordingNotifier();
  const ids = new SequentialIds();
  const app = newGame({
    world,
    worldClock: new WorldClock(0),
    clock,
    ids,
    random: new FixedRandom(0.5),
    notifier,
  });
  const result = app.join({ type: 'join', name: 'Rufo', appearance: DEFAULT_APPEARANCE });
  if (!result.ok) throw new Error(result.reason);
  const rufo = world.get(result.playerId);
  if (!rufo) throw new Error('sin jugador');
  rufo.teleport({ x: 20, y: 20 });
  const makeMurderer = (): void => {
    for (let i = 0; i < MURDERER_KILLS; i++) rufo.reputation.addMurder(clock.now());
  };
  const run = (ms: number): void => {
    for (let t = 0; t < ms; t += 100) {
      clock.advance(100);
      app.tick(clock.now());
    }
  };
  const gold = (): number => world.items.countInBackpack(rufo.id, 'gold');
  const lastSystem = (): string =>
    (notifier.ofType('system').at(-1)?.message as { text: string } | undefined)?.text ?? '';
  return { app, world, rufo, makeMurderer, run, gold, lastSystem, notifier, ids };
}

describe('etapa 157: el mundo reacciona a los asesinos', () => {
  it('un vecino se escapa gritando de un asesino, y de un inocente no', () => {
    const { world, rufo, makeMurderer, run, notifier } = setup({ wild: true });
    const marta = new Npc('npc-1', 'townsfolk', { x: 23, y: 20 }, 'Marta');
    world.addNpc(marta);
    run(2000);
    expect(tileDistance(marta.position, rufo.position)).toBe(3);
    makeMurderer();
    run(3000);
    expect(tileDistance(marta.position, rufo.position)).toBeGreaterThan(6);
    const screams = notifier
      .ofType('chat')
      .filter((m) => (m.message as { id: string }).id === 'npc-1');
    expect(screams).toHaveLength(1);
  });

  it('en un pueblo sin ley nadie se asusta ni cobra de más', () => {
    const { app, world, rufo, makeMurderer, run, gold, ids } = setup({ wild: true, town: true });
    world.addNpc(new Npc('npc-1', 'townsfolk', { x: 23, y: 20 }, 'Marta'));
    world.addNpc(new Npc('npc-2', 'provisioner', { x: 21, y: 20 }));
    makeMurderer();
    run(2000);
    expect(world.getNpc('npc-1')?.position).toEqual({ x: 23, y: 20 });
    const offer = VENDORS.provisioner.sells[0];
    if (!offer) throw new Error('sin ofertas');
    world.items.addToBackpack(rufo.id, 'gold', 500, () => ids.next(), emptyChanges());
    const before = gold();
    app.handle(rufo.id, { type: 'buy', vendorId: 'npc-2', kind: offer.kind, amount: 1 });
    expect(before - gold()).toBe(offer.price);
  });

  it('en el campo un comerciante le cobra el doble; en un pueblo con guardias no lo atiende', () => {
    for (const wild of [true, false]) {
      const { app, world, rufo, makeMurderer, run, gold, lastSystem, ids } = setup({ wild });
      world.addNpc(new Npc('npc-2', 'provisioner', { x: 21, y: 20 }));
      makeMurderer();
      run(200);
      const offer = VENDORS.provisioner.sells[0];
      if (!offer) throw new Error('sin ofertas');
      world.items.addToBackpack(rufo.id, 'gold', 500, () => ids.next(), emptyChanges());
      const before = gold();
      app.handle(rufo.id, { type: 'buy', vendorId: 'npc-2', kind: offer.kind, amount: 1 });
      expect(before - gold()).toBe(wild ? offer.price * 2 : 0);
      if (!wild) expect(lastSystem()).toMatch(/asesinos/);
    }
  });

  it('un guardia reconoce a un asesino desde más lejos que a un criminal', () => {
    for (const murderer of [false, true]) {
      const { world, rufo, makeMurderer, run } = setup();
      world.addNpc(new Npc('npc-3', 'guard', { x: 20, y: 3 }, 'guardia'));
      if (murderer) makeMurderer();
      else rufo.reputation.markCriminal(0);
      run(3500);
      expect(rufo.combat.isDead).toBe(murderer);
    }
  });
});
