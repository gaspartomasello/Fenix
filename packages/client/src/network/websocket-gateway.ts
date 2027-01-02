import { decodeServerMessage, encodeMessage } from '@fenix/shared/protocol/codec';
import type { ClientMessage, ServerMessage, WelcomeMessage } from '@fenix/shared/protocol/messages';
import type { CompactMapData } from '@fenix/shared/world/map-codec';
import type { GameGateway, GatewayHandlers } from './game-gateway';

/** Cuántas veces se intenta bajar el mapa antes de darse por vencido. */
const MAP_TRIES = 3;

/** Conexión con el servidor de juego por WebSocket. */
export class WebSocketGateway implements GameGateway {
  private socket: WebSocket | null = null;
  /** Lo que llega mientras se baja el mapa espera su turno. */
  private waiting: ServerMessage[] | null = null;

  constructor(
    private readonly url: string,
    private readonly handlers: GatewayHandlers,
  ) {}

  /** URL del servidor de juego en el mismo host que sirve la página. */
  static defaultUrl(): string {
    const protocol = window.location.protocol === 'https:' ? 'wss' : 'ws';
    return `${protocol}://${window.location.host}/ws`;
  }

  connect(): Promise<void> {
    this.handlers.onStatus('connecting');
    const socket = new WebSocket(this.url);
    this.socket = socket;

    return new Promise((resolve, reject) => {
      socket.addEventListener('open', () => {
        this.handlers.onStatus('open');
        resolve();
      });
      socket.addEventListener('error', () => reject(new Error('No se pudo conectar al servidor')));
      socket.addEventListener('close', () => {
        this.handlers.onStatus('closed');
      });
      socket.addEventListener('message', (event: MessageEvent<unknown>) => {
        if (typeof event.data !== 'string') return;
        const decoded = decodeServerMessage(event.data);
        if (decoded.ok) this.deliver(decoded.message);
        else console.warn('[red]', decoded.error);
      });
    });
  }

  private deliver(message: ServerMessage): void {
    if (this.waiting) this.waiting.push(message);
    else if (message.type === 'welcome' && 'url' in message.map)
      void this.welcome(message, message.map.url);
    else this.handlers.onMessage(message);
  }

  /** Baja el mapa (o lo saca de lo guardado por el navegador) y recién ahí entra al mundo. */
  private async welcome(message: WelcomeMessage, url: string): Promise<void> {
    this.waiting = [];
    const map = await downloadMap(url);
    const pending = this.waiting;
    this.waiting = null;
    if (!map) {
      // Sin mapa no hay mundo: se corta, y la pantalla ofrece volver a entrar.
      this.close();
      return;
    }
    this.handlers.onMessage({ ...message, map });
    for (const next of pending) this.handlers.onMessage(next);
  }

  send(message: ClientMessage): void {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(encodeMessage(message));
  }

  close(): void {
    this.socket?.close();
  }
}

async function downloadMap(url: string): Promise<CompactMapData | null> {
  for (let attempt = 1; attempt <= MAP_TRIES; attempt++)
    try {
      const response = await fetch(url);
      if (response.ok) return (await response.json()) as CompactMapData;
    } catch (error) {
      console.warn('[red] no se pudo bajar el mapa:', error);
    }
  return null;
}
