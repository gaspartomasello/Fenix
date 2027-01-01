import {
  CRAFT_TOOLS,
  STATION_NAMES,
  recipesOf,
  type CraftSkill,
  type Recipe,
} from '@fenix/shared/economy/crafting';
import { ITEMS, describeItem } from '@fenix/shared/items/item-catalog';
import type { BackpackItemSnapshot } from '@fenix/shared/protocol/messages';
import { SKILL_NAMES, formatSkill, type SkillValues } from '@fenix/shared/skills/skill-catalog';
import { recipeTabs, recipeView } from '../core/crafting-view';
import { el, onPress } from './dom';
import { GameWindow } from './game-window';
import { itemDetails } from './item-label';
import { itemIconUrl } from './item-icons';

/**
 * Ventana de un oficio (se abre con doble clic sobre su herramienta): una
 * solapa por grupo, todas sus recetas en casilleros y, al lado, el detalle de
 * la elegida: la habilidad que pide, la probabilidad de que salga bien y los
 * materiales que hay en la mochila. Lo que se puede fabricar lo decide el
 * servidor: por falta de materiales el botón no se apaga (pueden estar en una bolsa).
 */
export class CraftingWindow {
  readonly window: GameWindow;
  private readonly tabs = el('div', { className: 'tabs craft-tabs', attrs: { role: 'tablist' } });
  private readonly grid = el('div', { className: 'craft-grid' });
  private readonly detail = el('div', { className: 'craft-detail' });
  private readonly hint = el('p', { className: 'window-hint craft-hint' });
  private skill: CraftSkill = 'blacksmithy';
  private skills: SkillValues | null = null;
  private backpack: readonly BackpackItemSnapshot[] = [];
  private category = '';
  private selected: Recipe | null = null;

  constructor(private readonly onCraft: (recipe: string) => void) {
    this.window = new GameWindow('oficio', 'Oficio', { x: 200, y: 60 });
    this.window.element.classList.add('craft-window');
    this.window.body.append(
      this.tabs,
      el('div', { className: 'craft-columns' }, [
        el('div', { className: 'craft-left' }, [this.grid, this.hint]),
        this.detail,
      ]),
    );
  }

  open(skill: CraftSkill): void {
    if (skill !== this.skill || !this.selected) {
      this.skill = skill;
      this.choose(recipeTabs(recipesOf(skill))[0]?.category ?? '');
    }
    this.draw();
    this.window.show();
  }

  render(skills: SkillValues | null): void {
    this.skills = skills;
    if (this.window.visible) this.draw();
  }

  /** Cambió la mochila: se actualizan los materiales. */
  update(backpack: readonly BackpackItemSnapshot[]): void {
    this.backpack = backpack;
    if (this.window.visible) this.draw();
  }

  private get value(): number {
    return this.skills?.[this.skill] ?? 0;
  }

  /** Elige un grupo y su primera receta. */
  private choose(category: string): void {
    this.category = category;
    this.selected = recipesOf(this.skill).find((r) => r.category === category) ?? null;
    this.grid.scrollTop = 0;
  }

  private draw(): void {
    this.window.setTitle(`${SKILL_NAMES[this.skill]} ${formatSkill(this.value)}`);
    const tabs = recipeTabs(recipesOf(this.skill));
    this.tabs.hidden = tabs.length < 2;
    this.tabs.replaceChildren(
      ...tabs.map(({ category, label }) => {
        const tab = el('button', {
          className: 'tab',
          text: label,
          attrs: {
            type: 'button',
            role: 'tab',
            'aria-selected': String(category === this.category),
            'aria-label': category,
          },
        });
        onPress(tab, () => {
          this.choose(category);
          this.draw();
        });
        return tab;
      }),
    );
    const scroll = this.grid.scrollTop;
    this.grid.replaceChildren(
      ...(tabs.find((t) => t.category === this.category)?.recipes ?? []).map((r) => this.cell(r)),
    );
    this.grid.scrollTop = scroll;
    const station = recipesOf(this.skill).find((r) => r.station)?.station;
    this.hint.textContent = `Con ${describeItem(CRAFT_TOOLS[this.skill])} en la mochila${
      station ? `, ${STATION_NAMES[station]}` : ''
    }.`;
    this.detail.replaceChildren(...(this.selected ? this.describe(this.selected) : []));
  }

  private cell(recipe: Recipe): HTMLElement {
    const { locked, ready } = recipeView(recipe, this.value, this.backpack);
    const name = describeItem(recipe.result, recipe.amount);
    const button = el(
      'button',
      {
        className: `craft-cell${locked ? ' craft-cell--locked' : ready ? ' craft-cell--ready' : ''}`,
        attrs: {
          type: 'button',
          title: name,
          'aria-label': name,
          'aria-pressed': String(recipe === this.selected),
        },
      },
      [
        el('img', { attrs: { src: itemIconUrl(recipe.result), alt: '', draggable: 'false' } }),
        ...(locked
          ? [el('span', { className: 'craft-min', text: formatSkill(recipe.minSkill) })]
          : []),
      ],
    );
    // Clic (y no al levantar el dedo): la lista se desplaza con el dedo.
    button.addEventListener('click', () => {
      this.selected = recipe;
      this.draw();
    });
    return button;
  }

  private describe(recipe: Recipe): HTMLElement[] {
    const view = recipeView(recipe, this.value, this.backpack);
    const name = describeItem(recipe.result, recipe.amount);
    const facts = itemDetails(recipe.result);
    const make = el('button', {
      className: 'button craft-make',
      text: 'Fabricar',
      attrs: { type: 'button', 'aria-label': `Fabricar ${name}` },
    });
    make.disabled = view.locked;
    onPress(make, () => {
      if (!make.disabled) this.onCraft(recipe.key);
    });
    return [
      el('div', { className: 'craft-head' }, [
        el('img', { attrs: { src: itemIconUrl(recipe.result), alt: '' } }),
        el('div', {}, [
          el('h3', { text: name.charAt(0).toUpperCase() + name.slice(1) }),
          ...(facts ? [el('p', { className: 'craft-facts', text: facts })] : []),
        ]),
      ]),
      el('p', {
        className: `craft-odds${view.locked ? ' craft-odds--locked' : ''}`,
        text: view.locked
          ? `Pide ${formatSkill(recipe.minSkill)} de ${SKILL_NAMES[recipe.skill]}`
          : `Sale bien ${Math.round(view.chance * 100)} de cada 100 veces`,
      }),
      el(
        'ul',
        { className: 'craft-materials' },
        view.materials.map((m) =>
          el('li', { className: m.have >= m.amount ? '' : 'craft-missing' }, [
            el('img', { attrs: { src: itemIconUrl(m.kind), alt: '' } }),
            el('span', { text: m.amount === 1 ? ITEMS[m.kind].name : ITEMS[m.kind].plural }),
            el('strong', { text: `${m.have} / ${m.amount}` }),
          ]),
        ),
      ),
      ...(recipe.mana
        ? [el('p', { className: 'craft-facts', text: `Gasta ${recipe.mana} de maná` })]
        : []),
      ...(view.checkBags
        ? [el('p', { className: 'craft-facts', text: 'También cuenta lo que tengas en bolsas.' })]
        : []),
      make,
    ];
  }
}
