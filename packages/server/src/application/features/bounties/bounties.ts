import { VENDOR_RANGE } from '@fenix/shared/economy/vendors';
import { tileDistance } from '@fenix/shared/geometry/position';
import { withinReach } from '@fenix/shared/items/item-rules';
import type { EntityId } from '@fenix/shared/protocol/messages';
import {
  HEAD_ROT_MS,
  MAX_PLEDGE,
  MURDER_FINE,
  PLEDGE_MS,
  cutsHeads,
  type WantedPoster,
} from '@fenix/shared/social/bounties';
import { MURDERER_KILLS } from '@fenix/shared/social/reputation';
import { directions, regionCenter } from '@fenix/shared/world/compass';
import type { Creature } from '../../../domain/creatures/creature';
import type { HeadMark, Item } from '../../../domain/items/item';
import { emptyChanges } from '../../../domain/items/items';
import { Npc } from '../../../domain/npcs/npc';
import type { Player } from '../../../domain/player';
import type { BountyRecord } from '../../../domain/social/bounty-record';
import type { GameKernel } from '../../kernel/game-kernel';
import { freeSpot, type WantedBandits } from './wanted-bandits';

/** Los capitanes de la guardia, uno por pueblo. */
const CAPTAINS = [
  'Capitán Lisandro Vega',
  'Capitana Aurelia Montes',
  'Capitán Fermín Robledo',
  'Capitana Jimena Arce',
  'Capitán Baldomero Ruiz',
  'Capitana Eulalia Prado',
  'Capitán Anselmo Quiroga',
  'Capitana Matilde Soria',
];

/** Lo que hay para hacer con la cabeza de un cuerpo. */
interface Neck {
  readonly name: string;
  readonly position: { readonly x: number; readonly y: number };
  readonly head: 'wanted' | 'crime';
  /** Bandido buscado: lo que se paga por él. */
  readonly price?: number;
}

const fold = (name: string): string => name.trim().toLocaleLowerCase();
const coins = (amount: number): string => `${amount} ${amount === 1 ? 'moneda' : 'monedas'} de oro`;

/**
 * Las recompensas (ver `@fenix/shared/social/bounties`): lleva la cuenta de
 * cada asesino, le cobra las multas, deja cortar cabezas y las paga con lo
 * juntado. Al cobrarse la cabeza de un jugador, sus muertes quedan saldadas
 * (la multa que no pagó, no) y lo juntado vuelve a cero; las cabezas cortadas antes del cobro dejan de valer.
 */
export class Bounties {
  private readonly records = new Map<string, BountyRecord>();
  private readonly captains = new Map<EntityId, string>();
  /** Cuerpos a los que ya les sacaron la cabeza. */
  private readonly beheaded = new Set<EntityId>();
  /** Víctimas que todavía pueden ofrecer oro por su asesino. */
  private readonly offers = new Map<EntityId, { killer: string; until: number }>();

  constructor(
    private readonly kernel: GameKernel,
    private readonly bandits: WantedBandits,
  ) {
    for (const record of kernel.bountyStore?.load() ?? [])
      this.records.set(fold(record.name), record);
  }

  /** Pone un capitán y su tablón al lado de la guardia de cada pueblo. */
  settle(): void {
    const { world, ids } = this.kernel;
    for (const guard of world.allNpcs().filter((n) => n.role === 'guard')) {
      const town = world.map.safeZoneAt(guard.position);
      if (!town || town.floor || [...this.captains.values()].includes(town.name)) continue;
      const inTown = (p: { x: number; y: number }): boolean =>
        world.map.safeZoneAt(p)?.name === town.name;
      const spot = freeSpot(world, guard.position, 4, inTown);
      if (!spot) continue;
      const name = CAPTAINS[this.captains.size % CAPTAINS.length] ?? 'Capitán de la guardia';
      const captain = new Npc(ids.next(), 'captain', spot, name);
      world.addNpc(captain);
      this.captains.set(captain.id, town.name);
      const post = freeSpot(
        world,
        spot,
        3,
        // A un costado en la pantalla, para que el capitán no lo tape.
        (p) => inTown(p) && !world.map.doorAt(p) && Math.abs(p.x - spot.x - (p.y - spot.y)) >= 3,
      );
      if (post) world.items.add(ids.next(), 'bounty-board', 1, { type: 'ground', position: post });
    }
  }

  // ── Las cuentas de los asesinos ───────────────────────────────

  joined(player: Player): void {
    const record = this.records.get(fold(player.name));
    if (record?.pardon) {
      record.pardon = false;
      this.forgive(player);
      this.say(
        player,
        'Mientras no estabas, alguien cobró la recompensa por tu cabeza. Tus muertes quedaron saldadas.',
      );
      this.save();
    }
    this.sync(player);
    this.collect(player);
  }

  leaving(player: Player): void {
    this.sync(player);
    this.collect(player);
    this.offers.delete(player.id);
  }

  /** Cada tanto: el tiempo perdona muertes, se cobran las multas que se deben y se olvidan los cuerpos y ofertas que ya no están. */
  tick(): void {
    const { world, clock } = this.kernel;
    for (const player of world.allPlayers()) {
      this.sync(player);
      this.collect(player);
    }
    for (const id of this.beheaded)
      if (!world.items.get(id) && !this.bandits.of(id)) this.beheaded.delete(id);
    for (const [id, offer] of this.offers) if (clock.now() >= offer.until) this.offers.delete(id);
  }

  playerSlain(killer: Player, victim: Player, innocent: boolean): void {
    this.sync(killer);
    if (!innocent) {
      this.say(killer, `Podés llevarle la cabeza de ${victim.name} al capitán de la guardia.`);
      return;
    }
    this.fine(killer);
    const max = Math.min(MAX_PLEDGE, this.bankedGold(victim));
    if (max === 0) return;
    this.offers.set(victim.id, {
      killer: killer.name,
      until: this.kernel.clock.now() + PLEDGE_MS,
    });
    this.kernel.notifier.send(victim.id, { type: 'bountyOffer', killer: killer.name, max });
  }

  creatureSlain(killer: Player, creature: Creature): void {
    this.sync(killer);
    if (creature.definition.innocent && !creature.contracted) this.fine(killer);
    const outlaw = this.bandits.of(creature.id);
    if (outlaw)
      this.say(
        killer,
        `¡${outlaw.bandit.name} estaba en el tablón de los buscados! Abrí el cuerpo, cortale la cabeza (el medallón de abajo) y llevásela a un capitán de la guardia: pagan ${coins(outlaw.bandit.price)}.`,
      );
  }

  /** La víctima pone oro de su banco por la cabeza de su asesino. */
  pledge(playerId: EntityId, amount: number): void {
    const player = this.kernel.world.get(playerId);
    const offer = this.offers.get(playerId);
    if (!player) return;
    if (!offer || this.kernel.clock.now() >= offer.until) {
      this.say(player, 'Ya pasó el momento de ofrecer una recompensa.');
      return;
    }
    if (amount > Math.min(MAX_PLEDGE, this.bankedGold(player))) {
      this.say(player, 'No tenés tanto oro en el banco.');
      return;
    }
    this.offers.delete(playerId);
    this.withdraw(player, amount);
    this.record(offer.killer).pledged += amount;
    this.save();
    this.say(
      player,
      `Ofreciste ${coins(amount)} por la cabeza de ${offer.killer}. Las cobra quien se la lleve a la guardia.`,
    );
  }

  /** Mató a un inocente: la multa se le cobra del banco, y lo que falte queda debiéndolo. */
  private fine(killer: Player): void {
    this.record(killer.name).debt += MURDER_FINE;
    this.say(
      killer,
      `La guardia te puso una multa de ${coins(MURDER_FINE)}. Sale de tu banco y es el precio de tu cabeza.`,
    );
    if (!this.collect(killer)) {
      this.say(killer, this.owing(killer));
      this.save();
    }
  }

  /** Pasa del banco del asesino al precio de su cabeza lo que debe (o lo que tenga). */
  private collect(player: Player): boolean {
    const record = this.records.get(fold(player.name));
    if (!record || record.debt === 0) return false;
    const amount = Math.min(record.debt, this.bankedGold(player));
    if (amount === 0) return false;
    this.withdraw(player, amount);
    record.debt -= amount;
    record.pledged += amount;
    this.save();
    this.say(player, `Pagaste ${coins(amount)} de multa con tu banco. ${this.owing(player)}`);
    return true;
  }

  private owing(player: Player): string {
    const debt = this.records.get(fold(player.name))?.debt ?? 0;
    return debt > 0
      ? `Debés ${coins(debt)}: se te van a descontar cuando deposites.`
      : 'No debés nada más.';
  }

  // ── Las cabezas ───────────────────────────────────────────────

  /** Abrió un cuerpo: se le avisa si puede sacarle la cabeza. */
  corpseOpened(player: Player, corpseId: EntityId): void {
    const neck = this.neck(player, corpseId);
    if (neck)
      this.kernel.notifier.send(player.id, { type: 'corpseHead', corpseId, head: neck.head });
  }

  takeHead(playerId: EntityId, corpseId: EntityId): void {
    const { world, ids, items, notifier, clock, social } = this.kernel;
    const player = world.get(playerId);
    const neck = player && this.neck(player, corpseId);
    if (!player || !neck || player.combat.isDead) return;
    if (!withinReach(player.position, neck.position)) {
      this.say(player, 'Acercate al cuerpo.');
      return;
    }
    const blades = [...world.items.equipmentOf(playerId), ...world.items.backpackOf(playerId)];
    if (!blades.some((i) => cutsHeads(i.kind))) {
      this.say(player, 'Necesitás algo que corte: un cuchillo, una espada o un hacha.');
      return;
    }
    if (neck.head === 'crime' && player.safety) {
      this.say(player, `${neck.name} era inocente, y tenés el seguro puesto.`);
      return;
    }
    const id = ids.next();
    const changes = emptyChanges();
    if (!world.items.addToBackpack(playerId, 'severed-head', 1, () => id, changes)) {
      this.say(player, 'No te entra nada más en la mochila.');
      return;
    }
    const mark: HeadMark = {
      name: neck.name,
      rotLeft: HEAD_ROT_MS,
      ...(neck.price !== undefined
        ? { price: neck.price }
        : { round: this.records.get(fold(neck.name))?.round ?? 0 }),
    };
    const head = world.items.get(id);
    if (head) head.head = mark;
    this.beheaded.add(corpseId);
    items.publish(changes, playerId);
    notifier.sendMany(
      world.playersNear(neck.position).map((p) => p.id),
      { type: 'corpseHead', corpseId, head: null },
    );
    const price = this.worth(mark);
    this.say(
      player,
      price > 0
        ? `Te llevás la cabeza de ${neck.name}. Un capitán de la guardia paga ${coins(price)} por ella; no tardes, que se pudre.`
        : `Te llevás la cabeza de ${neck.name}. Por ahora no hay oro juntado por ella.`,
    );
    if (neck.head !== 'crime') return;
    const changed = player.reputation.markCriminal(clock.now());
    this.say(player, `${neck.name} era inocente: lo que hiciste es un crimen.`);
    if (changed) social.statusChanged(player);
    else social.sendSocial(player);
  }

  /** Pasó el tiempo: las cabezas se pudren y queda la calavera. */
  rot(elapsed: number): void {
    const { world, ids, items } = this.kernel;
    for (const item of world.items.all()) {
      if (item.kind !== 'severed-head' || !item.head) continue;
      const { name, rotLeft } = item.head;
      if (rotLeft > elapsed) {
        item.head = { ...item.head, rotLeft: rotLeft - elapsed };
        continue;
      }
      const changes = emptyChanges();
      const { location } = item;
      world.items.destroy(item.id, changes);
      const skull = world.items.add(ids.next(), 'skull', 1, location);
      skull.head = { name, rotLeft: 0 };
      if (location.type === 'ground') changes.groundAdded.push(skull);
      else world.items.touch(skull, changes);
      // No lo hizo nadie: así, si estaba en un cuerpo, no cuenta como saqueo.
      items.publish(changes, item.id);
    }
  }

  // ── El tablón y el capitán ────────────────────────────────────

  readBoard(playerId: EntityId, itemId: EntityId): void {
    const { world, notifier } = this.kernel;
    const player = world.get(playerId);
    const at = world.items.get(itemId)?.location;
    if (!player || at?.type !== 'ground') return;
    if (tileDistance(player.position, at.position) > VENDOR_RANGE) {
      this.say(player, 'Acercate al tablón para leerlo.');
      return;
    }
    const town = world.map.regionAt(at.position)?.name ?? '';
    notifier.send(playerId, { type: 'bountyBoard', town, wanted: this.posters(town) });
  }

  openCaptain(playerId: EntityId, npcId: EntityId): void {
    const found = this.captainNear(playerId, npcId);
    if (!found) return;
    const { player, captain, town } = found;
    this.kernel.notifier.send(playerId, {
      type: 'bountyBoard',
      town,
      wanted: this.posters(town),
      captain: {
        id: captain.id,
        name: captain.name,
        heads: this.heads(player).map((h) => ({ name: h.mark.name, price: this.worth(h.mark) })),
      },
    });
  }

  /** Entrega todas las cabezas que valen algo y cobra. */
  deliver(playerId: EntityId, npcId: EntityId): void {
    const found = this.captainNear(playerId, npcId);
    if (!found) return;
    const { player, captain, town } = found;
    const { world, ids, items } = this.kernel;
    const changes = emptyChanges();
    const paid: string[] = [];
    let total = 0;
    for (const { item, mark } of this.heads(player)) {
      if (fold(mark.name) === fold(player.name) && mark.price === undefined) continue;
      const price = this.worth(mark);
      if (price === 0) continue;
      world.items.destroy(item.id, changes);
      total += price;
      paid.push(mark.name);
      if (mark.price === undefined) this.settleDebt(mark.name, town);
    }
    if (total === 0) {
      this.say(player, `${captain.name}: No traés ninguna cabeza por la que se pague.`);
      return;
    }
    world.items.addToBackpack(playerId, 'gold', total, () => ids.next(), changes);
    items.publish(changes, playerId);
    this.say(player, `${captain.name}: ${paid.join(', ')}. Buen trabajo: ${coins(total)}.`);
    this.openCaptain(playerId, npcId);
  }

  talk(player: Player, npc: Npc, words: string): string | null {
    if (npc.role !== 'captain') return null;
    if (/\b(multas?|deudas?|debo)\b/.test(words))
      return `Por cada inocente que matás, ${coins(MURDER_FINE)} de multa, y ese oro es para quien me traiga tu cabeza. ${this.owing(player)}`;
    if (!/\b(recompensas?|buscad[oa]s?|cabezas?|tablon|bandidos?|asesinos?|trabajo)\b/.test(words))
      return null;
    const worth = this.heads(player).some((h) => this.worth(h.mark) > 0);
    if (worth) return 'Veo que traés algo para mí. Acercate y cobrá.';
    const [first] = this.posters(this.captains.get(npc.id) ?? '');
    return first
      ? `El que más me interesa es ${first.name}: ${coins(first.price)}. ${first.where ?? ''} Los demás están en el tablón. Traeme la cabeza y cobrás.`
      : 'Hoy no buscamos a nadie. Disfrutalo, que no dura.';
  }

  // ── Por dentro ────────────────────────────────────────────────

  /** Los buscados, del más caro al más barato, con el rumbo desde ese pueblo. */
  private posters(town: string): WantedPoster[] {
    const region = this.kernel.world.map.regions.find((r) => r.name === town);
    const from = region && regionCenter(region);
    const bandits = this.bandits.atLarge().map(({ bandit, haunt, crowded }): WantedPoster => ({
      name: bandit.name,
      price: bandit.price,
      kind: bandit.kind,
      crime: bandit.crime,
      gang: crowded ? 'camp' : bandit.gang.length,
      ...(haunt.near
        ? {
            where: directions(
              haunt.near.center,
              { name: haunt.name, center: haunt.at },
              haunt.near.name,
            ),
          }
        : from
          ? { where: directions(from, { name: haunt.name, center: haunt.at }, town) }
          : {}),
    }));
    const murderers = [...this.records.values()]
      .filter((r) => r.victims >= MURDERER_KILLS)
      .map((r): WantedPoster => ({
        name: r.name,
        price: r.pledged,
        crime: `Mató a ${r.victims} inocentes.${r.debt > 0 ? ` Todavía debe ${coins(r.debt)} de multa: cuando pague, su cabeza va a valer más.` : ''}`,
      }));
    return [...bandits, ...murderers].sort((a, b) => b.price - a.price);
  }

  /** El cuerpo, si todavía tiene una cabeza que este jugador pueda sacar. */
  private neck(player: Player, corpseId: EntityId): Neck | null {
    if (this.beheaded.has(corpseId)) return null;
    const outlaw = this.bandits.of(corpseId);
    if (outlaw)
      return outlaw.leader.combat.isDead && !outlaw.leader.gone
        ? {
            name: outlaw.bandit.name,
            position: outlaw.leader.position,
            head: 'wanted',
            price: outlaw.bandit.price,
          }
        : null;
    const item = this.kernel.world.items.get(corpseId);
    if (item?.kind !== 'player-corpse' || !item.corpse || item.location.type !== 'ground')
      return null;
    if (fold(item.corpse.name) === fold(player.name)) return null;
    return {
      name: item.corpse.name,
      position: item.location.position,
      head: item.corpse.innocent ? 'crime' : 'wanted',
    };
  }

  private heads(player: Player): { item: Item; mark: HeadMark }[] {
    return this.kernel.world.items
      .backpackOf(player.id)
      .flatMap((item) =>
        item.kind === 'severed-head' && item.head ? [{ item, mark: item.head }] : [],
      );
  }

  /** Lo que se paga hoy por una cabeza. */
  private worth(mark: HeadMark): number {
    if (mark.price !== undefined) return mark.price;
    const record = this.records.get(fold(mark.name));
    if (!record || record.round !== mark.round) return 0;
    return record.pledged;
  }

  /** Se cobró su cabeza: sus muertes vuelven a cero, pero la multa que no pagó la sigue debiendo. */
  private settleDebt(name: string, town: string): void {
    const record = this.record(name);
    record.victims = 0;
    record.pledged = 0;
    record.round += 1;
    const player = this.kernel.world.findByName(name);
    if (player) {
      this.forgive(player);
      this.say(
        player,
        `Tu cabeza fue entregada en ${town}. Tus muertes quedaron saldadas.${record.debt > 0 ? ` ${this.owing(player)}` : ''}`,
      );
    } else record.pardon = true;
    this.save();
  }

  private forgive(player: Player): void {
    if (player.reputation.pardon(this.kernel.clock.now())) this.kernel.social.statusChanged(player);
    else this.kernel.social.sendSocial(player);
  }

  /** La cuenta sigue a las muertes que el jugador tiene encima (el tiempo las perdona; la multa no). */
  private sync(player: Player): void {
    const { murders } = player.reputation;
    if ((this.records.get(fold(player.name))?.victims ?? 0) === murders) return;
    this.record(player.name).victims = murders;
    this.save();
  }

  private record(name: string): BountyRecord {
    const known = this.records.get(fold(name));
    if (known) return known;
    const record: BountyRecord = { name, victims: 0, pledged: 0, debt: 0, pardon: false, round: 0 };
    this.records.set(fold(name), record);
    return record;
  }

  private save(): void {
    this.kernel.bountyStore?.save(
      [...this.records.values()].filter(
        (r) => r.victims || r.pledged || r.debt || r.pardon || r.round,
      ),
    );
  }

  private banked(player: Player): Item[] {
    return this.kernel.world.items.bankOf(player.id).filter((i) => i.kind === 'gold');
  }

  private bankedGold(player: Player): number {
    return this.banked(player).reduce((sum, i) => sum + i.amount, 0);
  }

  /** Saca oro del banco (quien llama ya miró que alcance). */
  private withdraw(player: Player, amount: number): void {
    const changes = emptyChanges();
    let left = amount;
    for (const stack of this.banked(player)) {
      if (left === 0) break;
      const used = Math.min(left, stack.amount);
      left -= used;
      if (used === stack.amount) this.kernel.world.items.destroy(stack.id, changes);
      else stack.amount -= used;
      changes.inventories.add(player.id);
    }
    this.kernel.items.publish(changes, player.id);
  }

  private captainNear(
    playerId: EntityId,
    npcId: EntityId,
  ): { player: Player; captain: Npc; town: string } | null {
    const player = this.kernel.world.get(playerId);
    const captain = this.kernel.world.getMobile(npcId);
    const town = this.captains.get(npcId);
    if (!player || !(captain instanceof Npc) || town === undefined) return null;
    if (player.combat.isDead) {
      this.say(player, 'Los fantasmas no cobran recompensas.');
      return null;
    }
    if (tileDistance(player.position, captain.position) > VENDOR_RANGE) {
      this.say(player, `Acercate a ${captain.name}.`);
      return null;
    }
    return { player, captain, town };
  }

  private say(player: Player, text: string): void {
    this.kernel.say(player.id, text);
  }
}
