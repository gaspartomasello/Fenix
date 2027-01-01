import type { CreatureKind } from '@fenix/shared/creatures/creature-catalog';
import { tileDistance, type Position } from '@fenix/shared/geometry/position';
import type { EntityId } from '@fenix/shared/protocol/messages';
import {
  BANDIT_HAUNTS,
  NEXT_BANDIT_MS,
  WANTED_AT_ONCE,
  WANTED_BANDITS,
  type WantedBandit,
} from '@fenix/shared/social/bounties';
import { regionCenter } from '@fenix/shared/world/compass';
import { Combatant } from '../../../domain/combat/combatant';
import { Creature } from '../../../domain/creatures/creature';
import type { World } from '../../../domain/world';
import type { MobileNotifications } from '../../kernel/mobile-notifications';
import type { GameServices } from '../../kernel/services';
import type { IdGenerator, RandomSource } from '../../ports';

/** Hasta qué distancia de un lugar conocido sirve una encrucijada (en casilleros). */
const CROSSROADS_RANGE = 120;

/** Hasta qué distancia del jefe cuenta la gente del campamento. */
const CAMP_RANGE = 12;

/** Un escondite: un lugar con nombre o una encrucijada. */
interface Haunt {
  readonly name: string;
  readonly at: Position;
  /** Encrucijada: al lado de qué lugar del mapa queda. */
  readonly near?: { readonly name: string; readonly center: Position };
}

/** Un bandido suelto (o su cuerpo, hasta que se deshace). */
export interface Outlaw {
  readonly bandit: WantedBandit;
  readonly haunt: Haunt;
  readonly leader: Creature;
  readonly gang: readonly Creature[];
  /** Está en un campamento que ya tenía su gente. */
  readonly crowded: boolean;
}

/**
 * Los bandidos buscados: siempre hay algunos sueltos, cada uno en su
 * escondite y con su gente. Cuando uno cae, al rato aparece otro en otro lado.
 */
export class WantedBandits {
  private readonly outlaws: Outlaw[] = [];
  private readonly places: readonly Haunt[];
  private readonly crossroads: readonly Haunt[];
  private nextAt = 0;

  constructor(
    private readonly world: World,
    private readonly ids: IdGenerator,
    private readonly random: RandomSource,
    private readonly mobiles: MobileNotifications,
    private readonly combat: GameServices['combat'],
  ) {
    const { map } = world;
    this.places = map.regions
      .filter((r) => BANDIT_HAUNTS.includes(r.name) && !r.floor)
      .map((r) => ({ name: r.name, at: regionCenter(r) }));
    // Los carteles de los caminos marcan las encrucijadas; sirven las que están
    // cerca de un lugar que figura en el mapa (si no, no habría cómo encontrarlas).
    const known = map.regions
      .filter((r) => !r.floor && !r.dungeon && !r.hidden)
      .map((r) => ({ name: r.name, center: regionCenter(r) }));
    this.crossroads = map.signs
      .filter((s) => !map.regionAt(s))
      .flatMap((s) => {
        const far = (k: { center: Position }): number =>
          Math.hypot(k.center.x - s.x, k.center.y - s.y);
        const near = known.reduce<(typeof known)[number] | null>(
          (best, k) => (!best || far(k) < far(best) ? k : best),
          null,
        );
        return near && far(near) <= CROSSROADS_RANGE
          ? [{ name: 'La encrucijada', at: { x: s.x, y: s.y }, near }]
          : [];
      });
  }

  /** Los que siguen sueltos. */
  atLarge(): readonly Outlaw[] {
    return this.outlaws.filter((o) => alive(o.leader));
  }

  /** El bandido de esa criatura (viva o muerta), si es uno. */
  of(creatureId: EntityId): Outlaw | undefined {
    return this.outlaws.find((o) => o.leader.id === creatureId);
  }

  tick(now: number): void {
    for (let i = this.outlaws.length - 1; i >= 0; i--) {
      const outlaw = this.outlaws[i];
      if (!outlaw?.leader.gone) continue;
      // Sin jefe, los suyos se dispersan.
      for (const member of outlaw.gang) if (alive(member)) this.combat.dismiss(member);
      this.outlaws.splice(i, 1);
      this.nextAt = now + NEXT_BANDIT_MS;
    }
    if (now < this.nextAt) return;
    while (this.outlaws.length < WANTED_AT_ONCE) if (!this.release()) return;
  }

  /** Suelta un bandido nuevo en un escondite libre y sin nadie mirando. */
  private release(): boolean {
    const bandit = this.pick(
      WANTED_BANDITS.filter((b) => !this.outlaws.some((o) => o.bandit === b)),
    );
    const free = (haunts: readonly Haunt[]): Haunt[] =>
      haunts.filter(
        (h) =>
          !this.outlaws.some((o) => o.haunt === h) && this.world.playersNear(h.at).length === 0,
      );
    // La mitad en lugares con nombre y la mitad en los caminos.
    const lists = [free(this.places), free(this.crossroads)];
    if (this.random.next() < 0.5) lists.reverse();
    const haunt = this.pick(lists.find((l) => l.length > 0) ?? []);
    const spot = haunt && this.freeNear(haunt.at, 5);
    if (!bandit || !haunt || !spot) return false;
    // Un campamento con su propia gente ya lo cuida: no hace falta que traiga más.
    const crowded =
      this.world
        .allCreatures()
        .filter((c) => c.definition.humanoid && !c.definition.innocent && !c.ownerId)
        .filter((c) => tileDistance(c.home, spot) <= CAMP_RANGE).length >= 3;
    const leader = this.spawn(bandit.kind, spot, bandit);
    const gang = crowded
      ? []
      : bandit.gang.map((kind) => this.spawn(kind, this.freeNear(spot, 3) ?? spot));
    this.outlaws.push({ bandit, haunt, leader, gang, crowded });
    return true;
  }

  private spawn(kind: CreatureKind, at: Position, bandit?: WantedBandit): Creature {
    const creature = new Creature(this.ids.next(), kind, at);
    if (bandit) {
      const { strength, dexterity, maxHits } = creature.definition;
      creature.name = bandit.name;
      creature.combat = new Combatant(
        { strength, dexterity, intelligence: 0 },
        Math.round(maxHits * bandit.toughness),
      );
    }
    creature.temporary = true;
    this.world.addCreature(creature);
    this.mobiles.appear(creature);
    return creature;
  }

  private pick<T>(list: readonly T[]): T | undefined {
    return list[Math.floor(this.random.next() * list.length)];
  }

  private freeNear(at: Position, radius: number): Position | null {
    return freeSpot(this.world, at, radius);
  }
}

const alive = (creature: Creature): boolean => !creature.gone && !creature.combat.isDead;

/** El tile libre más cercano, de adentro hacia afuera. */
export function freeSpot(
  world: World,
  at: Position,
  radius: number,
  fits: (p: Position) => boolean = () => true,
): Position | null {
  const x0 = Math.floor(at.x);
  const y0 = Math.floor(at.y);
  for (let r = 0; r <= radius; r++)
    for (let dy = -r; dy <= r; dy++)
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const p = { x: x0 + dx, y: y0 + dy };
        if (world.map.isWalkable(p) && !world.isOccupied(p) && fits(p)) return p;
      }
  return null;
}
