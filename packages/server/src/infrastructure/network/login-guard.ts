import { RateLimiter } from './rate-limiter';

/** Contraseñas equivocadas seguidas en una cuenta antes de hacer esperar. */
const FREE_FAILURES = 5;
const FIRST_WAIT_MS = 30_000;
const LONGEST_WAIT_MS = 15 * 60_000;
/** Pasado este tiempo sin fallar, se olvida. */
const FORGET_MS = 60 * 60_000;
/** Intentos de cualquier cuenta desde una misma dirección: 20 de golpe y después uno cada 6 s. */
const ATTEMPTS = 20;
const ATTEMPTS_PER_SECOND = 1 / 6;
/** Cuentas nuevas desde una misma dirección: 5 de golpe y después una cada 10 minutos. */
const ACCOUNTS = 5;
const ACCOUNTS_PER_SECOND = 1 / 600;
/** Contraseñas que se calculan a la vez entre todos. */
const MAX_PENDING = 32;
const CLEANUP_MS = 60_000;

interface Failures {
  count: number;
  last: number;
  blockedUntil: number;
}

interface Address {
  readonly attempts: RateLimiter;
  readonly accounts: RateLimiter;
  last: number;
}

/**
 * Frena a quien prueba contraseñas. Las equivocadas se cuentan por dirección y
 * cuenta juntas: así nadie puede dejar afuera al dueño fallando a propósito
 * desde otro lado. `address` es null si no se sabe de dónde viene.
 */
export class LoginGuard {
  private readonly failures = new Map<string, Failures>();
  private readonly addresses = new Map<string, Address>();
  private pending = 0;
  private nextCleanup = 0;

  constructor(private readonly now: () => number) {}

  /** ¿Puede probar? Devuelve por qué no, o null. Si puede, hay que avisar con `finish`. */
  begin(address: string | null, account: string, create: boolean): string | null {
    const now = this.now();
    this.cleanUp(now);
    const wait = (this.failures.get(pair(address, account))?.blockedUntil ?? 0) - now;
    if (wait > 0) return `Demasiados intentos. Probá de nuevo en ${duration(wait)}.`;
    if (this.pending >= MAX_PENDING) return 'Hay mucha gente entrando. Probá en un momento.';
    if (address !== null) {
      const from = this.from(address, now);
      if (!from.attempts.tryConsume()) return 'Demasiados intentos. Esperá un minuto.';
      if (create && !from.accounts.tryConsume())
        return 'Se crearon muchas cuentas desde tu conexión. Probá más tarde.';
    }
    this.pending += 1;
    return null;
  }

  /** Cómo terminó: `failed` si la contraseña estaba mal; `entered` si entró. */
  finish(address: string | null, account: string, outcome: 'entered' | 'failed' | 'other'): void {
    this.pending -= 1;
    const key = pair(address, account);
    if (outcome === 'entered') this.failures.delete(key);
    if (outcome !== 'failed') return;
    const now = this.now();
    const count = (this.failures.get(key)?.count ?? 0) + 1;
    const wait =
      count < FREE_FAILURES
        ? 0
        : Math.min(LONGEST_WAIT_MS, FIRST_WAIT_MS * 2 ** (count - FREE_FAILURES));
    this.failures.set(key, { count, last: now, blockedUntil: now + wait });
  }

  private from(address: string, now: number): Address {
    let from = this.addresses.get(address);
    if (!from) {
      from = {
        attempts: new RateLimiter(ATTEMPTS, ATTEMPTS_PER_SECOND, this.now),
        accounts: new RateLimiter(ACCOUNTS, ACCOUNTS_PER_SECOND, this.now),
        last: now,
      };
      this.addresses.set(address, from);
    }
    from.last = now;
    return from;
  }

  /** Olvida lo viejo, para que probar miles de nombres no llene la memoria. */
  private cleanUp(now: number): void {
    if (now < this.nextCleanup) return;
    this.nextCleanup = now + CLEANUP_MS;
    for (const [key, { last }] of this.failures)
      if (now - last > FORGET_MS) this.failures.delete(key);
    for (const [key, { last }] of this.addresses)
      if (now - last > FORGET_MS) this.addresses.delete(key);
  }
}

const pair = (address: string | null, account: string): string =>
  `${address ?? '?'} ${account.trim().toLocaleLowerCase()}`;

function duration(ms: number): string {
  const seconds = Math.ceil(ms / 1000);
  if (seconds < 60) return `${seconds} ${seconds === 1 ? 'segundo' : 'segundos'}`;
  const minutes = Math.ceil(seconds / 60);
  return `${minutes} ${minutes === 1 ? 'minuto' : 'minutos'}`;
}
