import { describe, expect, it } from 'vitest';
import { magicAbsorb } from './spell-catalog';

describe('etapa 158: la armadura frena algo de la magia', () => {
  it('sin armadura no frena nada; con una pesada, entre 0 y el 17 % de la defensa', () => {
    for (let i = 0; i < 100; i++) expect(magicAbsorb(0, Math.random)).toBe(0);
    const rolls = Array.from({ length: 2000 }, () => magicAbsorb(40, Math.random));
    expect(Math.min(...rolls)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...rolls)).toBeLessThanOrEqual(7);
    const average = rolls.reduce((a, b) => a + b, 0) / rolls.length;
    expect(average).toBeGreaterThan(1.5);
    expect(average).toBeLessThan(4);
  });
});
