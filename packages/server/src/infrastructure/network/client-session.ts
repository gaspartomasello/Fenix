import { decodeClientMessage, encodeMessage } from '@fenix/shared/protocol/codec';
import type { ClientMessage, EntityId, ServerMessage } from '@fenix/shared/protocol/messages';
import type { GameApplication } from '../../application/game-application';
import type { AccountRecord } from '../../application/ports';
import type { JoinWorldResult } from '../../application/features/session/join-world';
import type { Outbound, SessionRegistry } from './session-registry';
import type { AccountResult } from '../../application/features/session/accounts';
import type { LoginGuard } from './login-guard';

/**
 * Ciclo de vida de un cliente conectado, independiente del transporte:
 * entrar a la cuenta, elegir o crear un personaje, mensajes dentro del mundo
 * y salida. Lo usan tanto el servidor WebSocket como el servidor embebido
 * del modo solo.
 */
export class ClientSession {
  private playerId: EntityId | null = null;
  private account: AccountRecord | null = null;
  /** Esperando que se verifique la contraseña: lo que llegue mientras tanto se ignora. */
  private checking = false;
  private closed = false;

  constructor(
    private readonly app: GameApplication,
    private readonly sessions: SessionRegistry,
    private readonly outbound: Outbound,
    /** En línea: cuida que nadie pruebe contraseñas sin parar. */
    private readonly guard?: { readonly attempts: LoginGuard; readonly address: string | null },
  ) {}

  /** ¿Ya entró al mundo con un personaje? */
  get inWorld(): boolean {
    return this.playerId !== null;
  }

  /** Recibe un mensaje crudo del cliente. Los inválidos se descartan. */
  receive(raw: string): void {
    const decoded = decodeClientMessage(raw);
    if (!decoded.ok) return;
    const message = decoded.message;

    if (this.playerId) {
      this.app.handle(this.playerId, message);
      return;
    }
    if (!this.checking && !this.closed) this.beforeWorld(message);
  }

  close(): void {
    this.closed = true;
    if (!this.playerId) return;
    this.sessions.unbind(this.playerId);
    this.app.leave(this.playerId);
    this.playerId = null;
  }

  /** Antes de entrar al mundo: la cuenta, la lista de personajes y la creación. */
  private beforeWorld(message: ClientMessage): void {
    const accounts = this.app.accounts;
    switch (message.type) {
      case 'join':
        // Entrada directa con un personaje (sin cuenta): solo donde no hay contraseñas.
        if (accounts.askPassword) return this.reject('Entrá con tu cuenta.');
        this.enter(this.app.join(message));
        return;
      case 'login': {
        if (this.guard) void this.loginGuarded(message, this.guard);
        else this.loggedIn(accounts.login(message.account, message.password, message.create));
        return;
      }
      case 'createCharacter':
        if (this.account) this.enter(accounts.createCharacter(this.account, message.creation));
        return;
      case 'play':
        if (this.account) this.enter(accounts.play(this.account, message.name));
        return;
      case 'deleteCharacter': {
        if (!this.account) return;
        const result = accounts.deleteCharacter(
          this.account,
          message.name,
          this.app.isOnline(message.name),
        );
        if (!result.ok) return this.reject(result.reason);
        this.account = result.account;
        this.send(accounts.describe(result.account));
        return;
      }
      default:
        return;
    }
  }

  /** Entrar en línea: con límite de intentos y sin frenar el mundo mientras se verifica. */
  private async loginGuarded(
    { account, password, create }: Extract<ClientMessage, { type: 'login' }>,
    { attempts, address }: { readonly attempts: LoginGuard; readonly address: string | null },
  ): Promise<void> {
    const refusal = attempts.begin(address, account, create);
    if (refusal) return this.reject(refusal);
    this.checking = true;
    let outcome: 'entered' | 'failed' | 'other' = 'other';
    try {
      const result = await this.app.accounts.loginInBackground(account, password, create);
      if (result.ok) outcome = 'entered';
      else if (result.guess) outcome = 'failed';
      if (!this.closed) this.loggedIn(result);
    } catch (error) {
      console.error('[cuentas] error al entrar:', error);
      if (!this.closed) this.reject('No se pudo entrar. Probá de nuevo.');
    } finally {
      this.checking = false;
      attempts.finish(address, account, outcome);
    }
  }

  private loggedIn(result: AccountResult): void {
    if (!result.ok) return this.reject(result.reason);
    this.account = result.account;
    this.send(this.app.accounts.describe(result.account));
  }

  private enter(result: JoinWorldResult): void {
    if (!result.ok) return this.reject(result.reason);
    this.playerId = result.playerId;
    this.sessions.bind(result.playerId, this.outbound);
    this.app.announceJoin(result.playerId);
  }

  private reject(reason: string): void {
    this.send({ type: 'joinRejected', reason });
  }

  private send(message: ServerMessage): void {
    this.outbound.send(encodeMessage(message));
  }
}
