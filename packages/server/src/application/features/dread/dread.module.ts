import type { ModuleFactory } from '../../kernel/game-module';
import { Dread } from './dread';

/** Los vecinos se escapan de los asesinos. */
export const dreadModule: ModuleFactory = (kernel) => {
  const dread = new Dread(kernel.world, kernel.mobiles, kernel.notifier, kernel.random);
  return { name: 'dread', tick: (now) => dread.tick(now) };
};
