import { DEFAULT_APPEARANCE } from '@fenix/shared/character/appearance';
import { decodeServerMessage, encodeMessage } from '@fenix/shared/protocol/codec';
import type { ClientMessage, ServerMessage } from '@fenix/shared/protocol/messages';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GameApplication } from '../../application/game-application';
import type { ModuleFactory } from '../../application/kernel/game-module';
import { World } from '../../domain/world';
import { WorldClock } from '../../domain/world-clock';
import {
  FakeCharacterStore,
  FakeClock,
  FixedRandom,
  SequentialIds,
} from '../../test-support/fakes';
import { generateIslandMap } from '../content/procedural-map';
import { MemoryAccountStore } from '../persistence/account-stores';
import { ScryptPasswordHasher } from '../system/scrypt-password-hasher';
import { ClientSession } from './client-session';
import { LoginGuard } from './login-guard';
import { SessionRegistry } from './session-registry';

/** Un módulo que falla siempre: al chatear y en cada vuelta del mundo. */
const broken: ModuleFactory = () => ({
  name: 'roto',
  handles: {
    chat: () => {
      throw new Error('falla a propósito');
    },
  },
  tick: () => {
    throw new Error('falla a propósito');
  },
});

function online() {
  const { map, spawnPoint } = generateIslandMap({ width: 48, height: 48, seed: 7 });
  const sessions = new SessionRegistry();
  const errors: string[] = [];
  const ticks: number[] = [];
  const counter: ModuleFactory = () => ({ name: 'sano', tick: (now) => void ticks.push(now) });
  const app = new GameApplication(
    {
      world: new World(map, spawnPoint),
      worldClock: new WorldClock(0),
      clock: new FakeClock(0),
      ids: new SequentialIds(),
      random: new FixedRandom(0.5),
      notifier: sessions,
      characters: new FakeCharacterStore(),
      accounts: new MemoryAccountStore(),
      passwords: new ScryptPasswordHasher(),
      admins: ['Moderador'],
      onError: (where) => errors.push(where),
    },
    [broken, counter],
  );
  const attempts = new LoginGuard(() => performance.now());
  const connect = (address = '200.0.0.1') => {
    const inbox: ServerMessage[] = [];
    const session = new ClientSession(
      app,
      sessions,
      {
        send: (data) => {
          const decoded = decodeServerMessage(data);
          if (decoded.ok) inbox.push(decoded.message);
        },
      },
      { attempts, address },
    );
    return {
      session,
      inbox,
      /** Manda y espera la próxima respuesta. */
      ask: async (message: ClientMessage) => {
        const before = inbox.length;
        session.receive(encodeMessage(message));
        await vi.waitFor(() => expect(inbox.length).toBeGreaterThan(before));
        return inbox[before] as ServerMessage;
      },
    };
  };
  return { app, connect, errors, ticks };
}

const login = (account: string, password: string, create = false): ClientMessage => ({
  type: 'login',
  account,
  password,
  create,
});
const create = (name: string): ClientMessage => ({
  type: 'createCharacter',
  creation: {
    name,
    appearance: DEFAULT_APPEARANCE,
    attributes: { strength: 60, dexterity: 30, intelligence: 30 },
    skills: ['swordsmanship', 'tactics', 'healing', 'parrying'],
  },
});

describe('el servidor en línea', () => {
  afterEach(() => vi.restoreAllMocks());

  it('no deja entrar al mundo sin cuenta', async () => {
    const { connect } = online();
    const answer = await connect().ask({
      type: 'join',
      name: 'Ana',
      appearance: DEFAULT_APPEARANCE,
      password: 'secreta-1',
    });
    expect(answer).toMatchObject({ type: 'joinRejected', reason: 'Entrá con tu cuenta.' });
  });

  it('crea la cuenta, entra con su contraseña y frena a quien prueba', async () => {
    const { connect } = online();
    expect(await connect().ask(login('Ana', 'secreta-1', true))).toMatchObject({ type: 'account' });
    expect(await connect().ask(login('Ana', 'secreta-1'))).toMatchObject({ type: 'account' });
    const thief = connect('66.0.0.1');
    for (let i = 0; i < 5; i++)
      expect(await thief.ask(login('Ana', `prueba-${i}`))).toMatchObject({
        reason: 'Contraseña incorrecta.',
      });
    // Ni acertando: hay que esperar. Y Ana sigue entrando desde su casa.
    expect(await thief.ask(login('Ana', 'secreta-1'))).toMatchObject({ type: 'joinRejected' });
    expect(await connect().ask(login('Ana', 'secreta-1'))).toMatchObject({ type: 'account' });
  });

  it('dos que crean la misma cuenta a la vez: queda una sola, con su contraseña', async () => {
    const { connect } = online();
    const answers = await Promise.all([
      connect('200.0.0.1').ask(login('Ana', 'secreta-1', true)),
      connect('200.0.0.2').ask(login('Ana', 'secreta-2', true)),
    ]);
    expect(answers.map((a) => a.type).sort()).toEqual(['account', 'joinRejected']);
  });

  it('nadie puede quedarse con el nombre de un administrador', async () => {
    const { connect } = online();
    const client = connect();
    await client.ask(login('Ana', 'secreta-1', true));
    expect(await client.ask(create('moderador'))).toMatchObject({
      type: 'joinRejected',
      reason: 'Ese nombre está reservado.',
    });
  });

  it('si un módulo falla, el mundo sigue y se avisa', async () => {
    const { app, connect, errors, ticks } = online();
    const client = connect();
    await client.ask(login('Ana', 'secreta-1', true));
    await client.ask(create('Ana'));
    client.session.receive(encodeMessage({ type: 'chat', text: 'hola' }));
    app.tick(100);
    expect(errors).toEqual(['chat', 'roto']);
    expect(ticks).toEqual([100]);
    client.session.close();
    expect(app.isOnline('Ana')).toBe(false);
  });
});
