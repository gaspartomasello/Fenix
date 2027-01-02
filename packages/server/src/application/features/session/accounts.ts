import { DEFAULT_APPEARANCE } from '@fenix/shared/character/appearance';
import { ACCOUNT_CHARACTERS, type CharacterCreation } from '@fenix/shared/character/creation';
import { validateCharacterName } from '@fenix/shared/character/name';
import { validatePassword } from '@fenix/shared/character/password';
import type { AccountMessage } from '@fenix/shared/protocol/messages';
import { SKILL_KEYS } from '@fenix/shared/skills/skill-catalog';
import type { SavedCharacter } from '../../../domain/persistence/saved-character';
import { isTestCharacter } from '../../../domain/testing/test-character';
import type { CharacterPersistence } from './character-persistence';
import type { AccountRecord, AccountStore, PasswordHasher } from '../../ports';
import type { JoinWorld, JoinWorldResult } from './join-world';

export type AccountResult =
  /** `created`: la cuenta es nueva. */
  | { ok: true; account: AccountRecord; created?: boolean }
  /** `guess`: pudo ser alguien probando nombres o contraseñas. */
  | { ok: false; reason: string; guess?: boolean };

/** Una cuenta de contraseñas, que tarda: la hace quien lleva los pasos. */
type PasswordWork =
  { type: 'hash'; password: string } | { type: 'verify'; password: string; hash: string };

/**
 * Cuentas: cada una tiene su contraseña y hasta cinco personajes. Sin
 * almacén se guardan en memoria (pruebas); sin hasher (modo solo) no se pide
 * contraseña. Los personajes de antes de las cuentas pasan a una cuenta con
 * su mismo nombre la primera vez que se entra con su contraseña.
 */
export class Accounts {
  private readonly memory = new Map<string, AccountRecord>();

  constructor(
    private readonly store: AccountStore | undefined,
    private readonly characters: CharacterPersistence,
    private readonly hasher: PasswordHasher | undefined,
    private readonly joinWorld: JoinWorld,
    /** Nombres de los personajes de prueba: su cuenta ya trae ese personaje. */
    private readonly testCharacters: readonly string[] = [],
    /** Nombres de los administradores: nadie puede crear un personaje que se llame así. */
    private readonly admins: readonly string[] = [],
  ) {}

  /** ¿Hay que escribir contraseña? (en el modo solo, no) */
  get askPassword(): boolean {
    return this.hasher !== undefined;
  }

  /** Entra a una cuenta, o la crea con `create`. */
  login(name: string, password: string | undefined, create: boolean): AccountResult {
    const steps = this.loginSteps(name, password, create);
    let step = steps.next();
    while (!step.done) step = steps.next(this.work(step.value));
    return step.value;
  }

  /** Lo mismo, con las contraseñas calculadas aparte para no frenar el mundo. */
  async loginInBackground(
    name: string,
    password: string | undefined,
    create: boolean,
  ): Promise<AccountResult> {
    const steps = this.loginSteps(name, password, create);
    const background = this.hasher?.background;
    let step = steps.next();
    while (!step.done) {
      const work = step.value;
      const answer = !background
        ? this.work(work)
        : work.type === 'hash'
          ? await background.hash(work.password)
          : await background.verify(work.password, work.hash);
      step = steps.next(answer);
    }
    return step.value;
  }

  private work(work: PasswordWork): string | boolean {
    if (!this.hasher) return false;
    return work.type === 'hash'
      ? this.hasher.hash(work.password)
      : this.hasher.verify(work.password, work.hash);
  }

  /** Los pasos para entrar: cada `yield` pide una cuenta de contraseñas y recibe su resultado. */
  private *loginSteps(
    name: string,
    password: string | undefined,
    create: boolean,
  ): Generator<PasswordWork, AccountResult, string | boolean> {
    const validation = validateCharacterName(name);
    if (!validation.ok) return { ok: false, reason: 'El nombre de la cuenta no es válido.' };
    if (this.hasher && password === undefined)
      return { ok: false, reason: 'Escribí la contraseña.' };
    const existing = this.find(validation.name);
    if (existing) {
      if (!(yield* this.checkPassword(existing.passwordHash, password)))
        return { ok: false, reason: 'Contraseña incorrecta.', guess: true };
      return { ok: true, account: this.withTestCharacter(this.find(validation.name) ?? existing) };
    }
    // Un personaje de antes de las cuentas: se entra con su contraseña y pasa a tener cuenta.
    const legacy = this.characters.find(validation.name);
    if (legacy && legacy.account === undefined) {
      if (yield* this.checkPassword(legacy.passwordHash, password))
        return { ok: true, account: this.withTestCharacter(this.adoptLegacy(legacy)) };
      return {
        ok: false,
        reason: 'Ya hay un personaje con ese nombre: entrá con su contraseña.',
        guess: true,
      };
    }
    if (!create && this.hasher)
      return { ok: false, reason: 'No existe esa cuenta. Creala primero.', guess: true };
    let passwordHash: string | null = null;
    if (this.hasher) {
      const strength = validatePassword(password ?? '', validation.name);
      if (!strength.ok) return strength;
      const hash = yield { type: 'hash', password: password ?? '' };
      // Mientras se calculaba, otro pudo crear la misma cuenta.
      if (this.find(validation.name)) return { ok: false, reason: 'Ya existe esa cuenta.' };
      passwordHash = String(hash);
    }
    const account: AccountRecord = { name: validation.name, passwordHash, characters: [] };
    this.save(account);
    return { ok: true, account: this.withTestCharacter(account), created: true };
  }

  /** La lista de personajes para la pantalla de elegir. */
  describe(account: AccountRecord): AccountMessage {
    const current = this.find(account.name) ?? account;
    return {
      type: 'account',
      name: current.name,
      slots: ACCOUNT_CHARACTERS,
      characters: current.characters.map((name) => {
        const saved = this.characters.find(name);
        const topSkills = saved
          ? [...SKILL_KEYS]
              .map((skill) => ({ skill, value: saved.skills[skill] }))
              .sort((a, b) => b.value - a.value)
              .slice(0, 3)
          : [];
        return {
          name: saved?.name ?? name,
          appearance: saved?.appearance ?? DEFAULT_APPEARANCE,
          topSkills,
        };
      }),
    };
  }

  /** Crea un personaje en la cuenta y entra al mundo con él. */
  createCharacter(account: AccountRecord, creation: CharacterCreation): JoinWorldResult {
    const current = this.find(account.name) ?? account;
    if (current.characters.length >= ACCOUNT_CHARACTERS)
      return {
        ok: false,
        reason: `La cuenta ya tiene ${ACCOUNT_CHARACTERS} personajes: borrá uno para crear otro.`,
      };
    // Ese personaje tendría los poderes del administrador: se crea antes de nombrarlo en ADMINS.
    if (this.hasher && isTestCharacter(creation.name, this.admins))
      return { ok: false, reason: 'Ese nombre está reservado.' };
    if (this.characters.find(creation.name) || this.ownedByAnyone(creation.name))
      return { ok: false, reason: 'Ya existe un personaje con ese nombre.' };
    const result = this.joinWorld.create(creation, current);
    if (result.ok) this.save({ ...current, characters: [...current.characters, creation.name] });
    return result;
  }

  /** Entra al mundo con uno de los personajes de la cuenta. */
  play(account: AccountRecord, name: string): JoinWorldResult {
    const current = this.find(account.name) ?? account;
    const owned = current.characters.find((c) => c.toLowerCase() === name.toLowerCase());
    if (!owned) return { ok: false, reason: 'Ese personaje no es de esta cuenta.' };
    return this.joinWorld.enter(owned, current);
  }

  /** Borra para siempre un personaje de la cuenta (no puede estar en el mundo). */
  deleteCharacter(account: AccountRecord, name: string, inWorld: boolean): AccountResult {
    const current = this.find(account.name) ?? account;
    const owned = current.characters.find((c) => c.toLowerCase() === name.toLowerCase());
    if (!owned) return { ok: false, reason: 'Ese personaje no es de esta cuenta.' };
    if (inWorld) return { ok: false, reason: 'Ese personaje está en el mundo.' };
    this.characters.remove(owned);
    const updated = { ...current, characters: current.characters.filter((c) => c !== owned) };
    this.save(updated);
    return { ok: true, account: updated };
  }

  private find(name: string): AccountRecord | undefined {
    return this.store ? this.store.find(name) : this.memory.get(name.toLowerCase());
  }

  private save(account: AccountRecord): void {
    if (this.store) this.store.save(account);
    else this.memory.set(account.name.toLowerCase(), account);
  }

  private *checkPassword(
    hash: string | null,
    password: string | undefined,
  ): Generator<PasswordWork, boolean, string | boolean> {
    if (!this.hasher) return true;
    if (hash === null || password === undefined) return false;
    return (yield { type: 'verify', password, hash }) === true;
  }

  /** ¿Algún personaje guardado pertenece ya a otra cuenta con ese nombre? */
  private ownedByAnyone(name: string): boolean {
    return this.characters.find(name)?.account !== undefined;
  }

  /** La cuenta de un personaje de antes de las cuentas se crea con él adentro. */
  private adoptLegacy(saved: SavedCharacter): AccountRecord {
    const account: AccountRecord = {
      name: saved.name,
      passwordHash: saved.passwordHash,
      characters: [saved.name],
    };
    this.save(account);
    return account;
  }

  /** La cuenta de un personaje de prueba trae ese personaje (se crea al máximo al entrar). */
  private withTestCharacter(account: AccountRecord): AccountRecord {
    const isTest = this.testCharacters.some((t) => t.toLowerCase() === account.name.toLowerCase());
    if (!isTest || account.characters.length > 0) return account;
    const updated = { ...account, characters: [account.name] };
    this.save(updated);
    return updated;
  }
}
