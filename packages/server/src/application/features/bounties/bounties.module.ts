import type { ModuleFactory } from '../../kernel/game-module';
import { Bounties } from './bounties';
import { WantedBandits } from './wanted-bandits';

/** Cada cuánto se ponen al día los precios y los bandidos, y cuánto se pudren las cabezas. */
const CHECK_MS = 5000;
const ROT_CHECK_MS = 30_000;

/**
 * Recompensas: el tablón y el capitán de la guardia de cada pueblo, las
 * cabezas de los asesinos y los bandidos buscados.
 */
export const bountiesModule: ModuleFactory = (kernel) => {
  const bandits = new WantedBandits(
    kernel.world,
    kernel.ids,
    kernel.random,
    kernel.mobiles,
    kernel.services.lazy('combat'),
  );
  const bounties = new Bounties(kernel, bandits);
  bounties.settle();
  bandits.tick(kernel.clock.now());
  kernel.dialogue.add((player, npc, words) => bounties.talk(player, npc, words));
  kernel.itemUses.on('kind:bounty-board', (playerId, itemId) =>
    bounties.readBoard(playerId, itemId),
  );
  kernel.events.on('playerSlain', (e) => bounties.playerSlain(e.killer, e.victim, e.innocent));
  kernel.events.on('creatureSlain', (e) => bounties.creatureSlain(e.killer, e.creature));
  kernel.events.on('corpseOpened', (e) => bounties.corpseOpened(e.player, e.corpseId));
  let nextCheckAt = 0;
  let lastRotAt = kernel.clock.now();
  return {
    name: 'bounties',
    handles: {
      openBounties: (playerId, m) => bounties.openCaptain(playerId, m.npcId),
      deliverHeads: (playerId, m) => bounties.deliver(playerId, m.npcId),
      takeHead: (playerId, m) => bounties.takeHead(playerId, m.corpseId),
      pledgeBounty: (playerId, m) => bounties.pledge(playerId, m.amount),
    },
    joined: (player) => bounties.joined(player),
    leaving: (player) => bounties.leaving(player),
    tick: (now) => {
      if (now >= nextCheckAt) {
        nextCheckAt = now + CHECK_MS;
        bandits.tick(now);
        bounties.tick();
      }
      if (now - lastRotAt >= ROT_CHECK_MS) {
        bounties.rot(now - lastRotAt);
        lastRotAt = now;
      }
    },
  };
};
