import {
  CRIME_KARMA,
  CRIMINAL_MS,
  FAME_MAX,
  KARMA_MAX,
  MURDER_DECAY_MS,
  clamp,
  notorietyOf,
  type Notoriety,
} from '@fenix/shared/social/reputation';

/** Fama, karma y marcas de crimen de un jugador. */
export class Reputation {
  fame = 0;
  karma = 0;
  murders = 0;
  criminalUntil = 0;
  /** Cuándo se olvida la próxima muerte de un inocente. */
  murderDecayAt = 0;
  private current: Notoriety = 'innocent';

  get notoriety(): Notoriety {
    return this.current;
  }

  /** Recalcula la reputación con el paso del tiempo. Devuelve true si cambió. */
  refresh(now: number): boolean {
    if (this.murders > 0 && now >= this.murderDecayAt) {
      this.murders -= 1;
      this.murderDecayAt = now + MURDER_DECAY_MS;
    }
    const next = notorietyOf(this.murders, this.criminalUntil, now);
    if (next === this.current) return false;
    this.current = next;
    return true;
  }

  /**
   * Un crimen (lastimar a un inocente, robar, saquear su cuerpo): criminal por
   * un rato y el karma baja. Seguir pegándole mientras ya es criminal solo
   * estira la marca (no le baja el karma en cada golpe).
   */
  markCriminal(now: number): boolean {
    if (this.criminalUntil <= now) this.loseKarma(CRIME_KARMA);
    this.criminalUntil = now + CRIMINAL_MS;
    return this.refresh(now);
  }

  /** Un acto criminal que no deja marca (robar sin que te vean, fisgonear): solo baja el karma. */
  loseKarma(amount: number): void {
    this.karma = clamp(this.karma - amount, KARMA_MAX);
  }

  /** Matar a un inocente suma una muerte, que se olvida con el tiempo. */
  addMurder(now: number): boolean {
    if (this.murders === 0) this.murderDecayAt = now + MURDER_DECAY_MS;
    this.murders += 1;
    this.karma = clamp(this.karma - 500, KARMA_MAX);
    return this.refresh(now);
  }

  /** Saldó sus muertes (cobraron su cabeza): vuelve a empezar de cero. */
  pardon(now: number): boolean {
    this.murders = 0;
    return this.refresh(now);
  }

  /** Vuelve a la reputación guardada; las muertes empiezan a olvidarse desde ahora. */
  restore(saved: { fame: number; karma: number; murders: number }, now: number): void {
    this.fame = clamp(saved.fame, FAME_MAX);
    this.karma = clamp(saved.karma, KARMA_MAX);
    this.murders = Math.max(0, saved.murders);
    this.murderDecayAt = now + MURDER_DECAY_MS;
    this.refresh(now);
  }

  award(fame: number, karma: number): void {
    this.fame = clamp(this.fame + fame, FAME_MAX);
    this.karma = clamp(this.karma + karma, KARMA_MAX);
  }
}
