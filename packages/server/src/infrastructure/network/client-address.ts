import { isIP } from 'node:net';

const PRIVATE_V4 = /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/;

/**
 * De dónde viene una conexión, para contar intentos. Con una puerta de entrada
 * de confianza adelante (Caddy) vale la última dirección que ella anotó: las
 * de antes las puede inventar el cliente. Devuelve null si solo se ve una
 * dirección interna: ahí pueden estar todos los jugadores juntos.
 */
export function clientAddress(
  remote: string | undefined,
  forwarded: string | undefined,
  trustProxy: boolean,
): string | null {
  const noted = trustProxy ? forwarded?.split(',').at(-1)?.trim() : undefined;
  const address = (noted ?? remote ?? '').replace(/^::ffff:/i, '');
  if (isIP(address) === 4) return PRIVATE_V4.test(address) ? null : address;
  if (isIP(address) !== 6) return null;
  if (address === '::1' || /^f[cde]/i.test(address)) return null;
  // En IPv6 cada casa tiene un bloque entero (/64): se cuenta junto.
  const [head = '', tail] = address.split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const middle =
    tail === undefined ? [] : new Array<string>(8 - left.length - right.length).fill('0');
  return [...left, ...middle, ...right].slice(0, 4).join(':').toLowerCase();
}
