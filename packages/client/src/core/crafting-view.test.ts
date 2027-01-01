import { RECIPES, recipesOf } from '@fenix/shared/economy/crafting';
import type { BackpackItemSnapshot } from '@fenix/shared/protocol/messages';
import { describe, expect, it } from 'vitest';
import { recipeTabs, recipeView } from './crafting-view';

const item = (kind: BackpackItemSnapshot['kind'], amount = 1): BackpackItemSnapshot => ({
  id: `${kind}-${amount}`,
  kind,
  amount,
  position: { x: 0, y: 0 },
});
const chair = RECIPES.find((r) => r.result === 'furniture-chair');
if (!chair) throw new Error('falta la receta de la silla');

describe('lo que muestra la ventana de un oficio', () => {
  it('sin la habilidad está cerrada; en el mínimo sale la mitad de las veces', () => {
    expect(recipeView(chair, chair.minSkill - 1, [])).toMatchObject({ locked: true, chance: 0 });
    expect(recipeView(chair, chair.minSkill, [])).toMatchObject({ locked: false, chance: 0.5 });
  });

  it('suma las pilas de la mochila y dice si alcanza', () => {
    const need = chair.materials[0]?.amount ?? 0;
    const short = recipeView(chair, 1000, [item('boards', need - 1)]);
    expect(short).toMatchObject({ ready: false, checkBags: false });
    expect(short.materials[0]?.have).toBe(need - 1);
    const enough = recipeView(chair, 1000, [item('boards', need - 1), item('boards', 1)]);
    expect(enough).toMatchObject({ ready: true, checkBags: false });
  });

  it('si falta algo y hay una bolsa, avisa que puede estar adentro', () => {
    expect(recipeView(chair, 1000, [item('bag')]).checkBags).toBe(true);
  });

  it('una solapa por grupo, sin perder recetas; los círculos, solo con su número', () => {
    const smith = recipesOf('blacksmithy');
    expect(recipeTabs(smith).flatMap((t) => t.recipes)).toHaveLength(smith.length);
    expect(recipeTabs(recipesOf('inscription')).map((t) => t.label)).toEqual([
      '1',
      '2',
      '3',
      '4',
      '5',
      '6',
      '7',
      '8',
    ]);
  });
});
