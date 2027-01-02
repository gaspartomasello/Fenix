import { describe, expect, it } from 'vitest';
import { clientAddress } from './client-address';
import { LoginGuard } from './login-guard';

function guardAt() {
  const clock = { now: 0 };
  const guard = new LoginGuard(() => clock.now);
  const attempt = (address: string | null, account: string, outcome: 'entered' | 'failed') => {
    const refusal = guard.begin(address, account, false);
    if (!refusal) guard.finish(address, account, outcome);
    return refusal;
  };
  return { clock, guard, attempt };
}

describe('LoginGuard', () => {
  it('después de cinco contraseñas mal hay que esperar, cada vez más', () => {
    const { clock, attempt } = guardAt();
    for (let i = 0; i < 5; i++) expect(attempt('1.1.1.1', 'Ana', 'failed')).toBeNull();
    expect(attempt('1.1.1.1', 'ana', 'entered')).toMatch(/30 segundos/);
    clock.now += 30_001;
    expect(attempt('1.1.1.1', 'Ana', 'failed')).toBeNull();
    expect(attempt('1.1.1.1', 'Ana', 'entered')).toMatch(/1 minuto\./);
    clock.now += 60_001;
    expect(attempt('1.1.1.1', 'Ana', 'entered')).toBeNull();
    expect(attempt('1.1.1.1', 'Ana', 'failed')).toBeNull();
  });

  it('quien falla desde otro lado no deja afuera al dueño de la cuenta', () => {
    const { attempt } = guardAt();
    for (let i = 0; i < 8; i++) attempt('6.6.6.6', 'Ana', 'failed');
    expect(attempt('1.1.1.1', 'Ana', 'entered')).toBeNull();
  });

  it('probar una contraseña en muchas cuentas también tiene tope por dirección', () => {
    const { clock, attempt } = guardAt();
    for (let i = 0; i < 20; i++) expect(attempt('6.6.6.6', `Cuenta ${i}`, 'failed')).toBeNull();
    expect(attempt('6.6.6.6', 'Otra', 'failed')).toMatch(/Demasiados/);
    clock.now += 6_001;
    expect(attempt('6.6.6.6', 'Otra', 'failed')).toBeNull();
  });

  it('frena la creación de cuentas en serie desde una dirección', () => {
    const { guard } = guardAt();
    for (let i = 0; i < 5; i++) {
      expect(guard.begin('6.6.6.6', `Nueva ${i}`, true)).toBeNull();
      guard.finish('6.6.6.6', `Nueva ${i}`, 'entered');
    }
    expect(guard.begin('6.6.6.6', 'Nueva 6', true)).toMatch(/muchas cuentas/);
  });
});

describe('clientAddress', () => {
  it('solo cree lo anotado por la puerta de entrada, y solo lo último', () => {
    expect(clientAddress('200.1.2.3', '9.9.9.9', false)).toBe('200.1.2.3');
    expect(clientAddress('172.18.0.3', '9.9.9.9, 200.1.2.3', true)).toBe('200.1.2.3');
  });

  it('una dirección interna no identifica a nadie', () => {
    expect(clientAddress('::ffff:172.18.0.3', undefined, false)).toBeNull();
    expect(clientAddress('::1', undefined, false)).toBeNull();
  });

  it('en IPv6 cuenta la casa entera', () => {
    expect(clientAddress('2800:810:1:2:aaaa::1', undefined, false)).toBe('2800:810:1:2');
    expect(clientAddress('2800:810:1:2:bbbb:1:2:3', undefined, false)).toBe('2800:810:1:2');
    expect(clientAddress('2800::1', undefined, false)).toBe('2800:0:0:0');
  });
});
