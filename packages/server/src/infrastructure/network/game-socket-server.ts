import type { IncomingMessage, Server as HttpServer } from 'node:http';
import { WebSocketServer, type RawData, type WebSocket } from 'ws';
import type { GameApplication } from '../../application/game-application';
import { ClientSession } from './client-session';
import { RateLimiter } from './rate-limiter';
import type { Outbound, SessionRegistry } from './session-registry';
import { clientAddress } from './client-address';
import { LoginGuard } from './login-guard';

export const WEBSOCKET_PATH = '/ws';
const HEARTBEAT_INTERVAL_MS = 30_000;
const MESSAGES_PER_SECOND = 20;
/** Mensajes de más seguidos antes de cortar a quien inunda el servidor. */
const MAX_DROPPED = 400;
/** Conexiones a la vez: en total y desde una misma dirección (una casa, un cíber). */
const MAX_CONNECTIONS = 600;
const MAX_PER_ADDRESS = 12;
/** Cuánto se puede estar conectado sin entrar al mundo. */
const LOBBY_MS = 20 * 60_000;
/** Lo que puede quedar sin enviar a alguien con la conexión trabada antes de cortarlo. */
const MAX_BACKLOG_BYTES = 16 * 1024 * 1024;

export interface SocketServerOptions {
  /** Creer la dirección que anota la puerta de entrada (Caddy). */
  readonly trustProxy?: boolean;
}

interface Connection {
  readonly socket: WebSocket;
  readonly limiter: RateLimiter;
  readonly session: ClientSession;
  readonly address: string | null;
  readonly since: number;
  dropped: number;
  alive: boolean;
}

/**
 * Adaptador WebSocket: limita mensajes, detecta conexiones caídas y delega
 * cada conexión en una `ClientSession`.
 */
export class GameSocketServer {
  private readonly wss: WebSocketServer;
  private readonly connections = new Set<Connection>();
  private readonly heartbeat: NodeJS.Timeout;
  private readonly attempts = new LoginGuard(() => performance.now());

  constructor(
    httpServer: HttpServer,
    private readonly app: GameApplication,
    private readonly sessions: SessionRegistry,
    private readonly options: SocketServerOptions = {},
  ) {
    this.wss = new WebSocketServer({
      server: httpServer,
      path: WEBSOCKET_PATH,
      maxPayload: 4096,
      // Los mensajes son chicos y muchos: comprimirlos uno por uno frena a todos.
      // Lo pesado, el mapa, se baja aparte ya comprimido (ver `MapFile`).
      perMessageDeflate: false,
    });
    this.wss.on('connection', (socket, request) => this.onConnection(socket, request));
    this.heartbeat = setInterval(() => this.checkHeartbeats(), HEARTBEAT_INTERVAL_MS);
  }

  close(): Promise<void> {
    clearInterval(this.heartbeat);
    for (const connection of this.connections) connection.socket.terminate();
    return new Promise((resolve) => this.wss.close(() => resolve()));
  }

  private onConnection(socket: WebSocket, request: IncomingMessage): void {
    const forwarded = request.headers['x-forwarded-for'];
    const address = clientAddress(
      request.socket.remoteAddress,
      Array.isArray(forwarded) ? forwarded.join(',') : forwarded,
      this.options.trustProxy ?? false,
    );
    if (this.connections.size >= MAX_CONNECTIONS || this.crowded(address)) {
      socket.on('error', () => undefined);
      socket.close(1013, 'Demasiadas conexiones');
      return;
    }
    const connection: Connection = {
      socket,
      limiter: new RateLimiter(MESSAGES_PER_SECOND, MESSAGES_PER_SECOND, () => performance.now()),
      session: new ClientSession(this.app, this.sessions, this.outboundOf(socket), {
        attempts: this.attempts,
        address,
      }),
      address,
      since: performance.now(),
      dropped: 0,
      alive: true,
    };
    this.connections.add(connection);

    socket.on('pong', () => (connection.alive = true));
    socket.on('message', (data, isBinary) => {
      if (!isBinary) this.onMessage(connection, data);
    });
    socket.on('close', () => this.onClose(connection));
    socket.on('error', (error) => console.warn('[ws] error de conexión:', error.message));
  }

  private onMessage(connection: Connection, data: RawData): void {
    if (connection.limiter.tryConsume()) {
      connection.dropped = 0;
      try {
        connection.session.receive((data as Buffer).toString());
      } catch (error) {
        // Un mensaje que falla no puede apagar el juego para todos.
        console.error('[ws] error con un mensaje:', error);
      }
      return;
    }
    connection.dropped += 1;
    if (connection.dropped > MAX_DROPPED) connection.socket.terminate();
  }

  /** ¿Ya hay demasiadas conexiones desde esa dirección? */
  private crowded(address: string | null): boolean {
    if (address === null) return false;
    let count = 0;
    for (const connection of this.connections) if (connection.address === address) count += 1;
    return count >= MAX_PER_ADDRESS;
  }

  /** Lo que se le manda a cada uno; si no lo recibe nunca, se corta antes de llenar la memoria. */
  private outboundOf(socket: WebSocket): Outbound {
    return {
      send: (data) => {
        if (socket.bufferedAmount > MAX_BACKLOG_BYTES) socket.terminate();
        else socket.send(data);
      },
    };
  }

  private onClose(connection: Connection): void {
    this.connections.delete(connection);
    connection.session.close();
  }

  /** Cierra conexiones que dejaron de responder (pestaña colgada, red caída). */
  private checkHeartbeats(): void {
    for (const connection of this.connections) {
      const idle = !connection.session.inWorld && performance.now() - connection.since > LOBBY_MS;
      if (!connection.alive || idle) {
        connection.socket.terminate();
        continue;
      }
      connection.alive = false;
      connection.socket.ping();
    }
  }
}
