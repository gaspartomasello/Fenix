/** Largo permitido de la contraseña de un personaje. */
export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 64;

export type PasswordValidation = { ok: true } | { ok: false; reason: string };

/** Las que se prueban primero para entrar a una cuenta ajena. */
const COMMON = new Set([
  '12345678',
  '123456789',
  '1234567890',
  '87654321',
  'password',
  'password1',
  'contraseña',
  'contrasena',
  'qwertyui',
  'qwerty123',
  'qwertyuiop',
  'abcd1234',
  'iloveyou',
  'argentina',
]);

/** Para una contraseña nueva (las que ya existen siguen valiendo). `account`: su cuenta. */
export function validatePassword(password: string, account?: string): PasswordValidation {
  if (password.length < PASSWORD_MIN_LENGTH || password.length > PASSWORD_MAX_LENGTH) {
    return {
      ok: false,
      reason: `La contraseña debe tener entre ${PASSWORD_MIN_LENGTH} y ${PASSWORD_MAX_LENGTH} caracteres.`,
    };
  }
  const plain = password.toLocaleLowerCase();
  if (COMMON.has(plain) || new Set(plain).size < 3 || plain === account?.toLocaleLowerCase())
    return { ok: false, reason: 'Esa contraseña es muy fácil de adivinar: elegí otra.' };
  return { ok: true };
}
