import { directionBetween } from '@fenix/shared/geometry/direction';
import { tileDistance, type Position } from '@fenix/shared/geometry/position';
import { hasLineOfSight } from '@fenix/shared/rules/line-of-sight';
import { canStep } from '@fenix/shared/rules/movement';
import { FLEE_EXTRA, FLEE_RANGE, FLEE_SHOUT_MS, FLEE_STEP_MS } from '@fenix/shared/social/dread';
import type { Npc } from '../../../domain/npcs/npc';
import type { Player } from '../../../domain/player';
import type { World } from '../../../domain/world';
import type { MobileNotifications } from '../../kernel/mobile-notifications';
import type { Notifier, RandomSource } from '../../ports';

const SCREAMS = [
  '¡Un asesino! ¡Corran!',
  '¡Auxilio! ¡Es un asesino!',
  '¡No me hagas nada, por favor!',
  '¡Ahí viene! ¡Escóndanse!',
];

/** Los que no se escapan: los guardias pelean y el mendigo ya no le teme a nada. */
const BRAVE: ReadonlySet<string> = new Set(['guard', 'beggar']);

/**
 * El miedo a los asesinos: los vecinos que caminan se escapan de un asesino a
 * la vista (gritando la primera vez) y vuelven a su vida cuando se va. Los
 * comerciantes no dejan su puesto, y en un pueblo sin ley nadie se asusta.
 */
export class Dread {
  private readonly shouted = new Map<string, number>();

  constructor(
    private readonly world: World,
    private readonly mobiles: MobileNotifications,
    private readonly notifier: Notifier,
    private readonly random: RandomSource,
  ) {}

  tick(now: number): void {
    const feared = this.world
      .allPlayers()
      .filter((p) => p.notoriety === 'murderer' && !p.combat.isDead && !p.hidden);
    if (feared.length === 0) return;
    for (const npc of this.world.allNpcs()) {
      if (npc.wander === 0 || BRAVE.has(npc.role)) continue;
      const near = feared
        .filter((p) => this.scares(p, npc))
        .sort(
          (a, b) => tileDistance(a.position, npc.position) - tileDistance(b.position, npc.position),
        )[0];
      if (near) this.flee(npc, near, now);
    }
  }

  private scares(murderer: Player, npc: Npc): boolean {
    if (tileDistance(murderer.position, npc.position) > FLEE_RANGE) return false;
    const region = this.world.map.regionAt(npc.position);
    if (region?.town && region.wild) return false;
    return hasLineOfSight(this.world.map, npc.position, murderer.position);
  }

  private flee(npc: Npc, from: Player, now: number): void {
    // Deja lo que estaba haciendo: ni charla ni paseo (`nextMoveAt` frena el paseo del pueblo).
    npc.attention = null;
    npc.goal = null;
    if (now - (this.shouted.get(npc.id) ?? -Infinity) >= FLEE_SHOUT_MS) {
      this.shouted.set(npc.id, now);
      this.shout(npc, SCREAMS[Math.floor(this.random.next() * SCREAMS.length)] ?? '');
    }
    if (now < (this.stepAt.get(npc.id) ?? 0)) return;
    this.stepAt.set(npc.id, now + FLEE_STEP_MS);
    npc.nextMoveAt = now + FLEE_STEP_MS * 8;
    const next = this.away(npc, from.position);
    if (!next) return;
    const before = this.mobiles.watchers(npc);
    npc.direction = directionBetween(npc.position, next) ?? npc.direction;
    npc.position = next;
    this.mobiles.moved(npc, before);
  }

  private readonly stepAt = new Map<string, number>();

  /** El paso que más lo aleja, sin irse demasiado de su casa (null: acorralado, se queda). */
  private away(npc: Npc, danger: Position): Position | null {
    const here = npc.position;
    const gap = (p: Position): number => Math.hypot(p.x - danger.x, p.y - danger.y);
    let best: Position | null = null;
    let most = gap(here);
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const next = { x: here.x + dx, y: here.y + dy };
        const heading = directionBetween(here, next);
        if (heading === null || tileDistance(next, npc.home) > npc.wander + FLEE_EXTRA) continue;
        if (gap(next) <= most || !canStep(this.world.map, here, heading)) continue;
        if (this.world.isOccupied(next, npc.id)) continue;
        best = next;
        most = gap(next);
      }
    return best;
  }

  private shout(npc: Npc, text: string): void {
    this.notifier.sendMany(
      this.world.playersNear(npc.position).map((p) => p.id),
      { type: 'chat', id: npc.id, name: npc.name, text, channel: 'say' },
    );
  }
}
