import { get } from 'node:http';
import { performance } from 'node:perf_hooks';
import { DEFAULT_APPEARANCE } from '@fenix/shared/character/appearance';
import { Direction } from '@fenix/shared/geometry/direction';
import type { ClientMessage } from '@fenix/shared/protocol/messages';
import WebSocket from 'ws';

/**
 * Prueba de carga: muchos jugadores de mentira que crean su cuenta, entran,
 * caminan y charlan. Mide cuánto tarda el servidor en contestar cada paso.
 *
 *   npm run carga -w @fenix/server -- 100 30     (jugadores, segundos)
 *
 * Solo contra un servidor propio y de prueba: crea cuentas de verdad.
 */
const [players = 50, seconds = 30] = process.argv.slice(2).map(Number);
const port = Number(process.env.PORT ?? 3000);
const url = `ws://127.0.0.1:${port}/ws`;
const STEP_MS = 420;
const LETTERS = 'abcdefghijklmnopqrstuvwxyz';
const DIRECTIONS = Object.values(Direction).filter((d): d is Direction => typeof d === 'number');

const run = Date.now();
const acks: number[] = [];
const entries: number[] = [];
const welcomes: number[] = [];
const refusals = new Map<string, number>();
let mapBytes = 0;
let received = 0;
let bytes = 0;
let inside = 0;
let lost = 0;
let finished = false;

/** Un nombre solo con letras (los personajes no llevan números), distinto en cada prueba. */
function nameOf(index: number): string {
  let rest = (run % 10_000_000) * 1000 + index;
  let name = '';
  while (rest > 0) {
    name += LETTERS[rest % 26];
    rest = Math.floor(rest / 26);
  }
  return `Z${name}`;
}

/** Baja el mapa comprimido, como un navegador que entra por primera vez (sin abrirlo). */
function download(path: string | undefined): Promise<void> {
  return new Promise((resolve, reject) => {
    if (!path) return resolve();
    const headers = { 'Accept-Encoding': 'br' };
    get({ host: '127.0.0.1', port, path, headers }, (response) => {
      let size = 0;
      response.on('data', (chunk: Buffer) => (size += chunk.length));
      response.on('end', () => {
        mapBytes = size;
        resolve();
      });
    }).on('error', reject);
  });
}

function play(index: number): Promise<void> {
  return new Promise((resolve) => {
    const socket = new WebSocket(url);
    const send = (message: ClientMessage): void => socket.send(JSON.stringify(message));
    const started = performance.now();
    const pending = new Map<number, number>();
    let seq = 0;
    let steps: NodeJS.Timeout | undefined;
    const name = nameOf(index);
    const done = (): void => {
      if (steps) clearInterval(steps);
      resolve();
    };
    socket.on('open', () =>
      send({ type: 'login', account: name, password: `clave-de-${name}`, create: true }),
    );
    socket.on('message', (data: Buffer) => {
      received += 1;
      bytes += data.length;
      const text = data.toString('utf8', 0, 4000);
      if (text.startsWith('{"type":"account"')) {
        send({
          type: 'createCharacter',
          creation: {
            name,
            appearance: DEFAULT_APPEARANCE,
            attributes: { strength: 60, dexterity: 30, intelligence: 30 },
            skills: ['swordsmanship', 'tactics', 'healing', 'parrying'],
          },
        });
      } else if (text.startsWith('{"type":"welcome"')) {
        inside += 1;
        const link = /"url":"([^"]+)"/.exec(text)?.[1];
        welcomes.push(performance.now() - started);
        void download(link).then(() => entries.push(performance.now() - started));
        let direction = DIRECTIONS[index % DIRECTIONS.length] ?? Direction.North;
        steps = setInterval(() => {
          if (Math.random() < 0.15)
            direction = DIRECTIONS[Math.floor(Math.random() * DIRECTIONS.length)] ?? direction;
          seq += 1;
          pending.set(seq, performance.now());
          send({ type: 'move', direction, mode: 'walk', seq });
          if (Math.random() < 0.02) send({ type: 'chat', text: 'Hola, buena gente.' });
        }, STEP_MS);
        resolve();
      } else if (text.startsWith('{"type":"moveAck"') || text.startsWith('{"type":"moveReject')) {
        const answer = JSON.parse(text) as { seq: number };
        const sent = pending.get(answer.seq);
        pending.delete(answer.seq);
        if (sent !== undefined) acks.push(performance.now() - sent);
      } else if (text.startsWith('{"type":"joinRejected"')) {
        refusals.set(text, (refusals.get(text) ?? 0) + 1);
        done();
      }
    });
    socket.on('error', () => done());
    socket.on('close', () => {
      if (!finished) lost += 1;
      done();
    });
  });
}

const at = (values: number[], q: number): string =>
  values.length === 0
    ? '—'
    : `${([...values].sort((a, b) => a - b)[Math.floor((values.length - 1) * q)] ?? 0).toFixed(1)} ms`;

// Entran de a diez, como cuando se abre el servidor.
for (let i = 0; i < players; i += 10)
  await Promise.all(Array.from({ length: Math.min(10, players - i) }, (_, k) => play(i + k)));
acks.length = 0;
received = 0;
bytes = 0;
await new Promise((resolve) => setTimeout(resolve, seconds * 1000));
finished = true;
console.info(
  [
    `jugadores adentro: ${inside} de ${players} · cortados: ${lost} · mapa: ${(mapBytes / 1024 / 1024).toFixed(1)} MB`,
    `bienvenida:        mitad ${at(welcomes, 0.5)} · peor ${at(welcomes, 1)}`,
    `con mapa bajado:   mitad ${at(entries, 0.5)} · peor ${at(entries, 1)}`,
    `respuesta al paso: mitad ${at(acks, 0.5)} · 95% ${at(acks, 0.95)} · 99% ${at(acks, 0.99)} · peor ${at(acks, 1)}`,
    `pasos: ${acks.length} · mensajes/s: ${Math.round(received / seconds)} · KB/s por jugador: ${(bytes / 1024 / seconds / Math.max(1, inside)).toFixed(1)}`,
    ...[...refusals].map(([why, count]) => `rechazados ${count}: ${why}`),
  ].join('\n'),
);
process.exit(0);
