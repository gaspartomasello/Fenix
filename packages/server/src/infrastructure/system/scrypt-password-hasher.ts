import { randomBytes, scrypt, scryptSync, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import type { PasswordHasher } from '../../application/ports';

const KEY_LENGTH = 32;
const scryptLater = promisify<string, Buffer, number, Buffer>(scrypt);

function pack(salt: Buffer, hash: Buffer): string {
  return `scrypt$${salt.toString('base64')}$${hash.toString('base64')}`;
}

function unpack(stored: string): { salt: Buffer; expected: Buffer } | null {
  const [scheme, salt, hash] = stored.split('$');
  if (scheme !== 'scrypt' || !salt || !hash) return null;
  const expected = Buffer.from(hash, 'base64');
  return expected.length === KEY_LENGTH ? { salt: Buffer.from(salt, 'base64'), expected } : null;
}

/** Contraseñas con scrypt y sal aleatoria: `scrypt$sal$hash` en base64. */
export class ScryptPasswordHasher implements PasswordHasher {
  /** La cuenta se hace en otro hilo: cada una tarda decenas de milisegundos. */
  readonly background = {
    hash: async (password: string): Promise<string> => {
      const salt = randomBytes(16);
      return pack(salt, await scryptLater(password, salt, KEY_LENGTH));
    },
    verify: async (password: string, stored: string): Promise<boolean> => {
      const parts = unpack(stored);
      if (!parts) return false;
      return timingSafeEqual(await scryptLater(password, parts.salt, KEY_LENGTH), parts.expected);
    },
  };

  hash(password: string): string {
    const salt = randomBytes(16);
    return pack(salt, scryptSync(password, salt, KEY_LENGTH));
  }

  verify(password: string, stored: string): boolean {
    const parts = unpack(stored);
    if (!parts) return false;
    return timingSafeEqual(scryptSync(password, parts.salt, KEY_LENGTH), parts.expected);
  }
}
