import { craftChance, type Material, type Recipe } from '@fenix/shared/economy/crafting';
import { ITEMS } from '@fenix/shared/items/item-catalog';
import type { BackpackItemSnapshot } from '@fenix/shared/protocol/messages';
import { countInBackpack } from './hotbar';

/** Lo que muestra la ventana de un oficio sobre una receta. */
export interface RecipeView {
  /** No llega a la habilidad que pide. */
  readonly locked: boolean;
  /** Probabilidad de que salga bien (0–1); 0 si no llega a la habilidad. */
  readonly chance: number;
  /** Cada material: cuánto pide y cuánto se ve en la mochila. */
  readonly materials: readonly (Material & { readonly have: number })[];
  /** Están todos los materiales a la vista. */
  readonly ready: boolean;
  /**
   * Falta algo, pero hay una bolsa: el servidor también cuenta lo que hay adentro
   * y acá no se ve, así que puede alcanzar igual.
   */
  readonly checkBags: boolean;
}

export function recipeView(
  recipe: Recipe,
  skill: number,
  backpack: readonly BackpackItemSnapshot[],
): RecipeView {
  const locked = skill < recipe.minSkill;
  const materials = recipe.materials.map((m) => ({
    ...m,
    have: countInBackpack(backpack, m.kind),
  }));
  const ready = materials.every((m) => m.have >= m.amount);
  return {
    locked,
    chance: locked ? 0 : craftChance(recipe, skill),
    materials,
    ready,
    checkBags: !ready && backpack.some((item) => ITEMS[item.kind].capacity !== undefined),
  };
}

/** Los grupos de recetas de un oficio, en su orden, con el nombre corto de la solapa. */
export function recipeTabs(
  recipes: readonly Recipe[],
): { readonly category: string; readonly label: string; readonly recipes: readonly Recipe[] }[] {
  return [...new Set(recipes.map((r) => r.category))].map((category) => ({
    category,
    // «Pergaminos · círculo 3» no entra ocho veces: alcanza con el número.
    label: category.replace(/^Pergaminos · círculo /, ''),
    recipes: recipes.filter((r) => r.category === category),
  }));
}
