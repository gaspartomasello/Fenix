import { DEFAULT_APPEARANCE } from '@fenix/shared/character/appearance';
import { CREATURES, CREATURE_KINDS } from '@fenix/shared/creatures/creature-catalog';
import type { EntityId, ServerMessage } from '@fenix/shared/protocol/messages';
import { HEAD_ROT_MS, NEXT_BANDIT_MS, WANTED_BANDITS } from '@fenix/shared/social/bounties';
import { Terrain } from '@fenix/shared/world/terrain';
import { TileMap } from '@fenix/shared/world/tile-map';
import { describe, expect, it } from 'vitest';
import { emptyChanges } from '../domain/items/items';
import { Creature } from '../domain/creatures/creature';
import { Npc } from '../domain/npcs/npc';
import type { Player } from '../domain/player';
import { World } from '../domain/world';
import { WorldClock } from '../domain/world-clock';
import {
  FakeBountyStore,
  FakeCharacterStore,
  FakeClock,
  FixedRandom,
  RecordingNotifier,
  SequentialIds,
} from '../test-support/fakes';
// <módulos>
import { gameWith } from '../test-support/game';
import { bountiesModule } from './features/bounties/bounties.module';
import { combatModule } from './features/combat/combat.module';
import { corpsesModule } from './features/corpses/corpses.module';
import { economyModule } from './features/economy/economy.module';
import { itemsModule } from './features/items/items.module';
import { movementModule } from './features/movement/movement.module';
// </módulos>

const newGame = gameWith([
  movementModule,
  combatModule,
  itemsModule,
  economyModule,
  corpsesModule,
  bountiesModule,
]);

const WIDTH = 120;
const HEIGHT = 40;

function createArena(store = new FakeBountyStore(), characters = new FakeCharacterStore()) {
  const map = new TileMap({
    width: WIDTH,
    height: HEIGHT,
    terrain: new Array<Terrain>(WIDTH * HEIGHT).fill(Terrain.Grass),
    regions: [
      { name: 'Roca Alta', x: 0, y: 0, width: 20, height: 20 },
      { name: 'Torre Hueca', x: 100, y: 20, width: 10, height: 10, wild: true },
    ],
  });
  const clock = new FakeClock(0);
  const notifier = new RecordingNotifier();
  const world = new World(map, { x: 40, y: 10 });
  const ids = new SequentialIds();
  world.addNpc(new Npc('guardia', 'guard', { x: 10, y: 10 }));
  const app = newGame({
    world,
    worldClock: new WorldClock(0),
    clock,
    ids,
    random: new FixedRandom(0.2),
    notifier,
    bounties: store,
    characters,
  });
  const captain = world.allNpcs().find((n) => n.role === 'captain');
  if (!captain) throw new Error('sin capitán');
  const join = (name: string): Player => {
    const result = app.join({ type: 'join', name, appearance: DEFAULT_APPEARANCE });
    if (!result.ok) throw new Error(result.reason);
    app.announceJoin(result.playerId);
    const player = world.get(result.playerId);
    if (!player) throw new Error('sin jugador');
    // Sin el oro inicial, para contar solo lo cobrado.
    for (const i of [...world.items.backpackOf(player.id), ...world.items.bankOf(player.id)])
      if (i.kind === 'gold') world.items.remove(i.id);
    return player;
  };
  const deposit = (player: Player, amount: number): void => {
    const location = { type: 'bank', ownerId: player.id, position: { x: 0, y: 0 } } as const;
    world.items.add(ids.next(), 'gold', amount, location);
  };
  const banked = (player: Player): number =>
    world.items.bankOf(player.id).reduce((sum, i) => sum + (i.kind === 'gold' ? i.amount : 0), 0);
  const give = (player: Player, kind: 'dagger' | 'mace'): void => {
    world.items.addToBackpack(player.id, kind, 1, () => ids.next(), emptyChanges());
  };
  const slay = (victim: Parameters<typeof combat.slay>[0], by: Player): void =>
    combat.slay(victim, by, clock.now());
  const combat = app.kernel.services.get('combat');
  /** Mata a la víctima y la revive, tantas veces como se pida. */
  const murder = (killer: Player, victim: Player, times: number): void => {
    for (let i = 0; i < times; i++) {
      slay(victim, killer);
      if (i < times - 1) victim.combat.resurrect(1, 0);
    }
  };
  const bodyOf = (name: string): EntityId => {
    const body = world.items.all().find((i) => i.corpse?.name === name);
    if (!body) throw new Error('sin cuerpo');
    return body.id;
  };
  const head = (player: Player) =>
    world.items.backpackOf(player.id).find((i) => i.kind === 'severed-head');
  const gold = (player: Player): number => world.items.countInBackpack(player.id, 'gold');
  const last = (player: Player, type: ServerMessage['type']): ServerMessage | undefined =>
    notifier
      .ofType(type)
      .filter((d) => d.to === player.id)
      .at(-1)?.message;
  const tick = (ms: number): void => {
    clock.advance(ms);
    app.tick(clock.now());
  };
  /** Mata a un buscado, le corta la cabeza y va con el capitán. */
  const deliver = (player: Player): void => {
    player.teleport({ x: captain.position.x + 1, y: captain.position.y + 1 });
    app.handle(player.id, { type: 'deliverHeads', npcId: captain.id });
  };
  return {
    app,
    world,
    clock,
    store,
    characters,
    captain,
    join,
    deposit,
    banked,
    give,
    slay,
    murder,
    bodyOf,
    head,
    gold,
    last,
    tick,
    deliver,
  };
}

/** Ana, con oro para las multas, mató tres veces a Beto; Caro la mata a ella. */
function redAna(a = createArena()) {
  const [ana, beto, caro] = [a.join('Ana'), a.join('Beto'), a.join('Caro')];
  a.deposit(ana, 1500);
  a.murder(ana, beto, 3);
  expect(ana.notoriety).toBe('murderer');
  a.slay(ana, caro);
  caro.teleport(ana.position);
  return { a, ana, beto, caro, body: a.bodyOf('Ana') };
}

describe('recompensas y cabezas', () => {
  it('cada pueblo con guardia tiene su capitán y su tablón, y el tablón lista a los buscados', () => {
    const a = createArena();
    const ana = a.join('Ana');
    const board = a.world.items.all().find((i) => i.kind === 'bounty-board');
    if (board?.location.type !== 'ground') throw new Error('sin tablón');
    a.app.handle(ana.id, { type: 'useItem', itemId: board.id });
    expect(a.last(ana, 'bountyBoard')).toBeUndefined();
    ana.teleport(board.location.position);
    a.app.handle(ana.id, { type: 'useItem', itemId: board.id });
    const message = a.last(ana, 'bountyBoard');
    if (message?.type !== 'bountyBoard') throw new Error('sin tablón');
    expect(message.town).toBe('Roca Alta');
    expect(message.wanted).toHaveLength(1);
    expect(message.wanted[0]?.where).toContain('Torre Hueca queda hacia');
  });

  it('la cabeza de un asesino paga las multas que le cobraron, y sus muertes quedan saldadas', () => {
    const { a, ana, caro, body } = redAna();
    a.app.handle(caro.id, { type: 'openCorpse', corpseId: body });
    expect(a.last(caro, 'corpseHead')).toMatchObject({ corpseId: body, head: 'wanted' });
    // Con una maza no se corta nada.
    a.give(caro, 'mace');
    for (const i of [...a.world.items.equipmentOf(caro.id), ...a.world.items.backpackOf(caro.id)])
      if (i.kind !== 'mace') a.world.items.remove(i.id);
    a.app.handle(caro.id, { type: 'takeHead', corpseId: body });
    expect(a.head(caro)).toBeUndefined();
    a.give(caro, 'dagger');
    a.app.handle(caro.id, { type: 'takeHead', corpseId: body });
    a.app.handle(caro.id, { type: 'takeHead', corpseId: body });
    expect(a.world.items.backpackOf(caro.id).filter((i) => i.kind === 'severed-head')).toHaveLength(
      1,
    );
    expect(caro.notoriety).toBe('innocent');
    a.deliver(caro);
    expect(a.gold(caro)).toBe(1500);
    expect(a.head(caro)).toBeUndefined();
    expect(ana.reputation.murders).toBe(0);
    expect(ana.notoriety).not.toBe('murderer');
  });

  it('una cabeza cortada antes del cobro ya no vale, aunque vuelva a matar', () => {
    const { a, ana, beto, caro, body } = redAna();
    a.give(caro, 'dagger');
    a.app.handle(caro.id, { type: 'takeHead', corpseId: body });
    const dora = a.join('Dora');
    a.give(dora, 'dagger');
    ana.combat.resurrect(1, 0);
    a.slay(ana, dora);
    const second = a.world.items
      .all()
      .find((i) => i.kind === 'player-corpse' && i.corpse?.name === 'Ana' && i.id !== body);
    dora.teleport(ana.position);
    a.app.handle(dora.id, { type: 'takeHead', corpseId: second?.id ?? '' });
    a.deliver(caro);
    ana.combat.resurrect(1, 0);
    beto.combat.resurrect(1, 0);
    a.murder(ana, beto, 3);
    a.deliver(dora);
    expect(a.gold(dora)).toBe(0);
    expect(a.head(dora)).toBeDefined();
  });

  it('nadie cobra por su propia cabeza', () => {
    const { a, ana, caro, body } = redAna();
    a.give(caro, 'dagger');
    a.app.handle(caro.id, { type: 'takeHead', corpseId: body });
    const mine = a.head(caro);
    if (!mine) throw new Error('sin cabeza');
    mine.location = { type: 'backpack', ownerId: ana.id, position: { x: 0, y: 0 } };
    ana.combat.resurrect(1, 0);
    a.deliver(ana);
    expect(a.gold(ana)).toBe(0);
    expect(ana.notoriety).toBe('murderer');
  });

  it('la víctima suma oro de su banco, una sola vez', () => {
    const a = createArena();
    const [ana, beto] = [a.join('Ana'), a.join('Beto')];
    a.world.items.add('oro', 'gold', 800, {
      type: 'bank',
      ownerId: beto.id,
      position: { x: 0, y: 0 },
    });
    a.slay(beto, ana);
    expect(a.last(beto, 'bountyOffer')).toMatchObject({ killer: 'Ana', max: 800 });
    a.app.handle(beto.id, { type: 'pledgeBounty', amount: 900 });
    a.app.handle(beto.id, { type: 'pledgeBounty', amount: 300 });
    a.app.handle(beto.id, { type: 'pledgeBounty', amount: 300 });
    expect(a.world.items.get('oro')?.amount).toBe(500);
    expect(a.store.load()).toMatchObject([{ name: 'Ana', victims: 1, pledged: 300 }]);
  });

  it('la multa sale del banco del asesino: entre amigos no se gana nada', () => {
    const { a, ana, caro, body } = redAna();
    expect(a.banked(ana)).toBe(0);
    a.give(caro, 'dagger');
    a.app.handle(caro.id, { type: 'takeHead', corpseId: body });
    a.deliver(caro);
    a.deliver(caro);
    expect(a.gold(caro) + a.banked(ana) + a.gold(ana)).toBe(1500);
  });

  it('lo que no alcanza a pagar lo debe, se descuenta al depositar y no se borra con el cobro', () => {
    const a = createArena();
    const [ana, beto, caro] = [a.join('Ana'), a.join('Beto'), a.join('Caro')];
    a.deposit(ana, 200);
    a.murder(ana, beto, 3);
    expect(a.store.load()).toMatchObject([{ name: 'Ana', victims: 3, pledged: 200, debt: 1300 }]);
    a.deposit(ana, 400);
    a.tick(5000);
    expect(a.banked(ana)).toBe(0);
    a.slay(ana, caro);
    caro.teleport(ana.position);
    a.give(caro, 'dagger');
    a.app.handle(caro.id, { type: 'takeHead', corpseId: a.bodyOf('Ana') });
    a.deliver(caro);
    expect(a.gold(caro)).toBe(600);
    expect(ana.reputation.murders).toBe(0);
    a.deposit(ana, 1000);
    a.tick(5000);
    expect(a.banked(ana)).toBe(100);
    expect(a.store.load()).toMatchObject([{ victims: 0, pledged: 900, debt: 0 }]);
  });

  it('matar gente de paz también lleva multa, salvo por un encargo del gremio', () => {
    const a = createArena();
    const ana = a.join('Ana');
    a.deposit(ana, 2000);
    const kind = CREATURE_KINDS.find((k) => CREATURES[k].innocent);
    if (!kind) throw new Error('sin gente de paz');
    const neighbour = new Creature('vecino', kind, { x: 42, y: 10 });
    const target = new Creature('encargo', kind, { x: 43, y: 10 });
    target.contracted = true;
    for (const c of [neighbour, target]) a.world.addCreature(c);
    a.slay(target, ana);
    expect(a.banked(ana)).toBe(2000);
    a.slay(neighbour, ana);
    expect(a.banked(ana)).toBe(1500);
    expect(ana.reputation.murders).toBe(2);
  });

  it('cortarle la cabeza a un inocente es un crimen, y con el seguro puesto no se puede', () => {
    const a = createArena();
    const [ana, beto, caro] = [a.join('Ana'), a.join('Beto'), a.join('Caro')];
    a.slay(beto, ana);
    a.give(caro, 'dagger');
    caro.teleport(beto.position);
    const body = a.bodyOf('Beto');
    a.app.handle(caro.id, { type: 'takeHead', corpseId: body });
    expect(a.head(caro)).toBeUndefined();
    caro.safety = false;
    a.app.handle(caro.id, { type: 'takeHead', corpseId: body });
    expect(a.head(caro)).toBeDefined();
    expect(caro.notoriety).toBe('criminal');
  });

  it('a los siete días del juego la cabeza es una calavera que no se cobra', () => {
    const { a, caro, body } = redAna();
    a.give(caro, 'dagger');
    a.app.handle(caro.id, { type: 'takeHead', corpseId: body });
    a.tick(HEAD_ROT_MS - 60_000);
    expect(a.head(caro)).toBeDefined();
    a.tick(60_000);
    expect(a.head(caro)).toBeUndefined();
    const skull = a.world.items.backpackOf(caro.id).find((i) => i.kind === 'skull');
    expect(skull?.toBackpackSnapshot()).toMatchObject({ headOf: 'Ana' });
    a.deliver(caro);
    expect(a.gold(caro)).toBe(0);
  });

  it('se cobra aunque el asesino no esté, también después de reiniciar', () => {
    const store = new FakeBountyStore();
    const characters = new FakeCharacterStore();
    const { a, ana, caro, body } = redAna(createArena(store, characters));
    a.give(caro, 'dagger');
    a.app.handle(caro.id, { type: 'takeHead', corpseId: body });
    a.app.leave(ana.id);
    a.app.leave(caro.id);

    const b = createArena(store, characters);
    const again = b.join('Caro');
    expect(b.head(again)?.head).toMatchObject({ name: 'Ana' });
    b.deliver(again);
    expect(b.gold(again)).toBe(1500);
    const back = b.join('Ana');
    expect(back.reputation.murders).toBe(0);
    expect(b.store.load()).toMatchObject([{ name: 'Ana', victims: 0, pardon: false, round: 1 }]);
  });

  it('un bandido buscado deja cabeza con precio, y al rato aparece otro', () => {
    const a = createArena();
    const caro = a.join('Caro');
    a.give(caro, 'dagger');
    const names = new Map(WANTED_BANDITS.map((b) => [b.name, b]));
    const outlaw = a.world.allCreatures().find((c) => names.has(c.name));
    if (!outlaw) throw new Error('sin bandido');
    const bandit = names.get(outlaw.name);
    expect(outlaw.combat.current.hits).toBeGreaterThan(outlaw.definition.maxHits);
    caro.teleport({ x: outlaw.position.x, y: outlaw.position.y });
    a.slay(outlaw, caro);
    a.app.handle(caro.id, { type: 'openCorpse', corpseId: outlaw.id });
    expect(a.last(caro, 'corpseHead')).toMatchObject({ head: 'wanted' });
    a.app.handle(caro.id, { type: 'takeHead', corpseId: outlaw.id });
    const before = a.gold(caro);
    a.deliver(caro);
    expect(a.gold(caro) - before).toBe(bandit?.price);
    a.tick(130_000);
    a.tick(5000);
    a.tick(5000);
    const loose = () =>
      a.world.allCreatures().filter((c) => names.has(c.name) && !c.combat.isDead && !c.gone);
    expect(loose()).toHaveLength(0);
    a.tick(NEXT_BANDIT_MS);
    expect(loose()).toHaveLength(1);
  });
});
