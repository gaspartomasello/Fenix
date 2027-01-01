import { describe, expect, it } from 'vitest';
import { CREATURES } from '../creatures/creature-catalog';
import { WANTED_BANDITS, cutsHeads } from './bounties';

describe('recompensas', () => {
  it('cortan las espadas, las hachas y el cuchillo; no las mazas, los arcos ni los palos', () => {
    for (const kind of ['dagger', 'longsword', 'axe', 'katana'] as const)
      expect(cutsHeads(kind)).toBe(true);
    for (const kind of ['mace', 'bow', 'quarterstaff', 'bokuto', 'bread'] as const)
      expect(cutsHeads(kind)).toBe(false);
  });

  it('cada bandido tiene nombre propio y es de una especie hostil que existe', () => {
    expect(new Set(WANTED_BANDITS.map((b) => b.name)).size).toBe(WANTED_BANDITS.length);
    for (const bandit of WANTED_BANDITS)
      for (const kind of [bandit.kind, ...bandit.gang]) {
        expect(CREATURES[kind].humanoid).toBe(true);
        expect(CREATURES[kind].innocent ?? false).toBe(false);
      }
  });
});
