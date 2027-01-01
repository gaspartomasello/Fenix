import {
  ACTION_COOLDOWN_MS,
  CRAFT_RANGE,
  CRAFT_TOOLS,
  FISHING,
  FISHING_RANGE,
  STATION_NAMES,
  STATION_STATICS,
  RESOURCE_SOURCES,
  craftChance,
  gatherChance,
  recipeByKey,
  type CraftStation,
  type ResourceSource,
} from '@fenix/shared/economy/crafting';
import { VENDORS, VENDOR_RANGE } from '@fenix/shared/economy/vendors';
import { askedPrice, offeredPrice, tradeTerms, type TradeTerms } from '@fenix/shared/social/dread';
import { tileDistance, type Position } from '@fenix/shared/geometry/position';
import { ITEMS, describeItem, type ItemKind } from '@fenix/shared/items/item-catalog';
import type { EntityId } from '@fenix/shared/protocol/messages';
import { SKILL_NAMES, type SkillKey } from '@fenix/shared/skills/skill-catalog';
import type { StaticKind } from '@fenix/shared/world/statics';
import { isWater } from '@fenix/shared/world/terrain';
import { emptyChanges, type ItemChanges } from '../items/items';
import type { Npc } from '../npcs/npc';
import type { Player } from '../player';
import type { World } from '../world';
import type { ResourceSpots } from './resource-spots';

export type EconomyResult =
  | { ok: true; message: string; changes: ItemChanges; gained?: SkillKey }
  | { ok: false; reason: string };

const fail = (reason: string): EconomyResult => ({ ok: false, reason });

/** Desde cuánto se puede pagar con el oro del banco (como los cheques del juego). */
export const BANK_PURCHASE = 2000;

/** ¿Hay un objeto fijo de este tipo cerca? (forja, yunque…) */
function near(world: World, position: Position, kind: StaticKind, range: number): boolean {
  return world.map.statics.some((s) => s.kind === kind && tileDistance(s, position) <= range);
}

/** Talar, minar o pescar en `position` con la herramienta `toolId`. */
export function gather(
  player: Player,
  toolId: EntityId,
  position: Position,
  world: World,
  spots: ResourceSpots,
  ids: () => EntityId,
  now: number,
  random: () => number,
): EconomyResult {
  if (player.combat.isDead) return fail('Los fantasmas no pueden trabajar.');
  if (now < player.nextActionAt) return fail('Esperá a terminar lo que estás haciendo.');
  const tool = world.items.get(toolId);
  if (!tool || tool.ownerId() !== player.id) return fail('Necesitás tener la herramienta.');

  let source: ResourceSource | undefined;
  if (tool.kind === FISHING.tool) {
    if (!isWater(world.map.terrainAt(position))) return fail('Ahí no hay agua para pescar.');
    if (tileDistance(player.position, position) > FISHING_RANGE)
      return fail('El agua está muy lejos.');
    source = FISHING;
  } else {
    const placed = world.map.statics.find(
      (s) => s.x === position.x && s.y === position.y && RESOURCE_SOURCES[s.kind],
    );
    source = placed ? RESOURCE_SOURCES[placed.kind] : undefined;
    if (!placed || !source)
      return fail('Ahí no hay nada para sacar. Probá con un árbol o una roca.');
    if (source.tool !== tool.kind) return fail(`Para eso necesitás ${describeItem(source.tool)}.`);
    if (tileDistance(player.position, placed) > 1) return fail('Acercate más.');
  }

  player.nextActionAt = now + ACTION_COOLDOWN_MS;
  const gained = player.skills.tryGain(source.skill, random) ? source.skill : undefined;
  if (random() >= gatherChance(player.skills.get(source.skill))) {
    return {
      ok: true,
      message: source === FISHING ? 'No picó nada esta vez.' : 'No conseguiste nada esta vez.',
      changes: emptyChanges(),
      ...(gained ? { gained } : {}),
    };
  }
  if (!spots.take(position, now)) return fail('Este lugar está agotado por ahora.');
  const amount =
    source === FISHING
      ? 1
      : 1 + Math.floor(random() * 2) + Math.floor(player.skills.get(source.skill) / 500);
  const changes = emptyChanges();
  if (!world.items.addToBackpack(player.id, source.resource, amount, ids, changes))
    return fail('Tu mochila está llena.');
  return {
    ok: true,
    message:
      source === FISHING
        ? `¡Pescaste ${describeItem(source.resource, amount)}!`
        : `Conseguiste ${describeItem(source.resource, amount)}.`,
    changes,
    ...(gained ? { gained } : {}),
  };
}

/** Fundir todo el mineral en lingotes (uno por uno) cerca de una forja. */
export function smelt(player: Player, world: World, ids: () => EntityId): EconomyResult {
  if (!near(world, player.position, 'forge', CRAFT_RANGE))
    return fail('Necesitás estar al lado de una forja.');
  const ore = world.items.countInBackpack(player.id, 'iron-ore');
  if (ore === 0) return fail('No tenés mineral para fundir.');
  const changes = emptyChanges();
  world.items.consumeFromBackpack(player.id, 'iron-ore', ore, changes);
  world.items.addToBackpack(player.id, 'iron-ingot', ore, ids, changes);
  return { ok: true, message: `Fundiste ${describeItem('iron-ingot', ore)}.`, changes };
}

/** ¿Está en el lugar que pide la receta (herrería, fuego)? */
function atStation(world: World, position: Position, station: CraftStation): boolean {
  return STATION_STATICS[station].every((kinds) =>
    kinds.some((kind) => near(world, position, kind, CRAFT_RANGE)),
  );
}

/**
 * Fabricar con un oficio: hace falta su herramienta, el lugar (si la receta
 * lo pide), los materiales, la habilidad y, para los pergaminos, maná.
 */
export function craft(
  player: Player,
  recipeKey: string,
  world: World,
  ids: () => EntityId,
  now: number,
  random: () => number,
): EconomyResult {
  const recipe = recipeByKey(recipeKey);
  if (!recipe) return fail('No conocés esa receta.');
  if (player.combat.isDead) return fail('Los fantasmas no pueden trabajar.');
  if (now < player.nextActionAt) return fail('Esperá a terminar lo que estás haciendo.');
  const items = world.items;
  const tool = CRAFT_TOOLS[recipe.skill];
  if (items.countInBackpack(player.id, tool) === 0)
    return fail(`Necesitás ${describeItem(tool)} en la mochila.`);
  if (recipe.station && !atStation(world, player.position, recipe.station))
    return fail(`Tenés que estar ${STATION_NAMES[recipe.station]}.`);
  const skill = player.skills.get(recipe.skill);
  if (skill < recipe.minSkill)
    return fail(`Tu ${SKILL_NAMES[recipe.skill]} no alcanza para ${describeItem(recipe.result)}.`);
  const missing = recipe.materials.filter(
    (m) => items.countInBackpack(player.id, m.kind) < m.amount,
  );
  if (missing.length > 0)
    return fail(`Necesitás ${missing.map((m) => describeItem(m.kind, m.amount)).join(', ')}.`);
  if (recipe.mana && player.combat.current.mana < recipe.mana)
    return fail('No tenés suficiente maná.');

  player.nextActionAt = now + ACTION_COOLDOWN_MS;
  const gained = player.skills.tryGain(recipe.skill, random) ? recipe.skill : undefined;
  const changes = emptyChanges();
  if (recipe.mana) player.combat.spendMana(recipe.mana);
  if (random() >= craftChance(recipe, skill)) {
    // Si sale mal se pierde la mitad del material.
    for (const m of recipe.materials)
      items.consumeFromBackpack(player.id, m.kind, Math.ceil(m.amount / 2), changes);
    return {
      ok: true,
      message: 'Te salió mal y perdiste parte del material.',
      changes,
      ...(gained ? { gained } : {}),
    };
  }
  for (const m of recipe.materials) items.consumeFromBackpack(player.id, m.kind, m.amount, changes);
  if (!items.addToBackpack(player.id, recipe.result, recipe.amount, ids, changes))
    return fail('Tu mochila está llena.');
  return {
    ok: true,
    message: `Fabricaste ${describeItem(recipe.result, recipe.amount)}.`,
    changes,
    ...(gained ? { gained } : {}),
  };
}

function checkVendor(player: Player, vendor: Npc | undefined): string | null {
  if (!vendor) return 'No hay nadie para atenderte.';
  if (player.combat.isDead) return 'Los fantasmas no pueden comerciar.';
  if (tileDistance(player.position, vendor.position) > VENDOR_RANGE)
    return `Acercate a ${vendor.name}.`;
  return null;
}

/** Las condiciones que pone el comerciante según la fama de quien compra (ver `dread`). */
function termsFor(player: Player, vendor: Npc, world: World): TradeTerms {
  return tradeTerms(player.notoriety, world.map, vendor.position);
}

const refusal = (vendor: Npc): EconomyResult =>
  fail(`${vendor.name}: «No atiendo asesinos. Andate o llamo a la guardia».`);

/** Comprar `amount` unidades (o piezas) de lo que vende un comerciante. */
export function buy(
  player: Player,
  vendor: Npc | undefined,
  kind: ItemKind,
  amount: number,
  world: World,
  ids: () => EntityId,
): EconomyResult {
  const problem = checkVendor(player, vendor);
  if (problem || !vendor) return fail(problem ?? '');
  const terms = termsFor(player, vendor, world);
  if (terms.refuses) return refusal(vendor);
  const offer = VENDORS[vendor.role].sells.find((o) => o.kind === kind);
  if (!offer) return fail(`${vendor.name} no vende eso.`);
  const units = ITEMS[kind].stackable ? amount : Math.min(amount, 10);
  const total = askedPrice(offer.price, terms) * units;
  // según el diseño del juego, las compras grandes (una casa) se pueden pagar con el oro del banco.
  const carried = world.items.countInBackpack(player.id, 'gold');
  const bankGold = world.items.bankOf(player.id).filter((i) => i.kind === 'gold');
  const banked = total >= BANK_PURCHASE ? bankGold.reduce((sum, i) => sum + i.amount, 0) : 0;
  if (carried + banked < total) return fail(`No te alcanza: cuesta ${total} monedas.`);

  const changes = emptyChanges();
  const fromBackpack = Math.min(carried, total);
  if (fromBackpack > 0) world.items.consumeFromBackpack(player.id, 'gold', fromBackpack, changes);
  let fromBank = total - fromBackpack;
  for (const stack of bankGold) {
    if (fromBank === 0) break;
    const used = Math.min(fromBank, stack.amount);
    fromBank -= used;
    if (used === stack.amount) world.items.destroy(stack.id, changes);
    else stack.amount -= used;
    changes.inventories.add(player.id);
  }
  for (let i = 0; i < (ITEMS[kind].stackable ? 1 : units); i++) {
    if (
      !world.items.addToBackpack(player.id, kind, ITEMS[kind].stackable ? units : 1, ids, changes)
    ) {
      return fail('Tu mochila está llena.');
    }
  }
  return {
    ok: true,
    message:
      fromBackpack < total
        ? `Compraste ${describeItem(kind, units)} por ${total} monedas (${total - fromBackpack} salieron del banco).`
        : `Compraste ${describeItem(kind, units)} por ${total} monedas.`,
    changes,
  };
}

/** Vender una pila entera de la mochila a un comerciante que la compre. */
export function sell(
  player: Player,
  vendor: Npc | undefined,
  itemId: EntityId,
  world: World,
  ids: () => EntityId,
): EconomyResult {
  const problem = checkVendor(player, vendor);
  if (problem || !vendor) return fail(problem ?? '');
  const terms = termsFor(player, vendor, world);
  if (terms.refuses) return refusal(vendor);
  const item = world.items.get(itemId);
  if (!item || item.location.type !== 'backpack' || item.location.ownerId !== player.id) {
    return fail('Solo podés vender lo que tenés en la mochila.');
  }
  if (item.newbie) return fail('Es tu equipo inicial: no se vende.');
  const offer = VENDORS[vendor.role].buys.find((o) => o.kind === item.kind);
  if (!offer) return fail(`${vendor.name} no compra eso.`);
  const total = offeredPrice(offer.price * item.amount, terms);
  const changes = emptyChanges();
  const label = describeItem(item.kind, item.amount);
  world.items.destroy(item.id, changes);
  world.items.addToBackpack(player.id, 'gold', total, ids, changes);
  return { ok: true, message: `Vendiste ${label} por ${total} monedas.`, changes };
}
