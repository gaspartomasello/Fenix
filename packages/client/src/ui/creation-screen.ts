import {
  CREATION_ATTRIBUTE_MAX,
  creationMinimum,
  CREATION_ATTRIBUTE_TOTAL,
  CREATION_SKILL_VALUES,
  STARTING_BANK_GOLD,
  startingKit,
  validateCreation,
  type CharacterCreation,
  type CreationSkills,
} from '@fenix/shared/character/creation';
import { NAME_MAX_LENGTH } from '@fenix/shared/character/name';
import type { Attributes } from '@fenix/shared/combat/vitals';
import { describeItem, type ItemKind } from '@fenix/shared/items/item-catalog';
import { SKILL_GROUPS, SKILL_NAMES, type SkillKey } from '@fenix/shared/skills/skill-catalog';
import { AppearancePicker } from './appearance-picker';
import { coins } from './coins';
import { el } from './dom';
import { itemIconUrl } from './item-icons';

export interface CreationScreenOptions {
  readonly onCreate: (creation: CharacterCreation) => void;
  readonly onBack: () => void;
}

type AttributeKey = keyof Attributes;
type ChosenSkills = [...CreationSkills];

const ATTRIBUTE_NAMES: Readonly<Record<AttributeKey, string>> = {
  strength: 'Fuerza',
  dexterity: 'Destreza',
  intelligence: 'Inteligencia',
};

/** Personajes armados para empezar rápido, como las plantillas del juego. */
const TEMPLATES: readonly {
  readonly name: string;
  /** Lo que lleva grabado su placa. */
  readonly icon: ItemKind;
  readonly attributes: Attributes;
  readonly skills: ChosenSkills;
}[] = [
  {
    name: 'Guerrero',
    icon: 'katana',
    attributes: { strength: 70, dexterity: 35, intelligence: 15 },
    skills: ['swordsmanship', 'tactics', 'healing', 'parrying'],
  },
  {
    name: 'Mago',
    icon: 'spellbook',
    attributes: { strength: 60, dexterity: 10, intelligence: 50 },
    skills: ['magery', 'meditation', 'evaluating-intelligence', 'magic-resist'],
  },
  {
    name: 'Arquero',
    icon: 'bow',
    attributes: { strength: 60, dexterity: 45, intelligence: 15 },
    skills: ['archery', 'tactics', 'healing', 'anatomy'],
  },
  {
    name: 'Herrero',
    icon: 'smith-hammer',
    attributes: { strength: 70, dexterity: 35, intelligence: 15 },
    skills: ['blacksmithy', 'mining', 'tactics', 'tailoring'],
  },
  {
    name: 'Sigiloso',
    icon: 'dagger',
    attributes: { strength: 60, dexterity: 50, intelligence: 10 },
    skills: ['fencing', 'hiding', 'stealth', 'lockpicking'],
  },
];

/** Crear un personaje: nombre, apariencia, atributos y cuatro habilidades (60, 60, 50 y 50). */
export class CreationScreen {
  readonly element: HTMLElement;
  private readonly picker = new AppearancePicker();
  private readonly nameInput: HTMLInputElement;
  private readonly errorText: HTMLElement;
  private readonly kit = el('div', { className: 'creation-kit' });
  private readonly templates: HTMLButtonElement[];
  private readonly createButton: HTMLButtonElement;
  private attributes: Attributes = { strength: 60, dexterity: 30, intelligence: 30 };
  private skills: ChosenSkills = ['swordsmanship', 'tactics', 'healing', 'parrying'];
  private readonly sliders = new Map<
    AttributeKey,
    { input: HTMLInputElement; value: HTMLElement }
  >();
  private readonly selects: HTMLSelectElement[] = [];

  constructor(private readonly options: CreationScreenOptions) {
    this.nameInput = el('input', {
      className: 'field',
      attrs: {
        type: 'text',
        maxlength: String(NAME_MAX_LENGTH),
        placeholder: 'Nombre del personaje',
        autocomplete: 'off',
        spellcheck: 'false',
        'aria-label': 'Nombre del personaje',
      },
    });
    this.errorText = el('p', { className: 'login-error', attrs: { role: 'alert' } });
    this.createButton = el('button', {
      className: 'button',
      text: 'Crear y entrar al mundo',
      attrs: { type: 'submit' },
    });
    const back = el('button', {
      className: 'button button--quiet',
      text: 'Volver',
      attrs: { type: 'button' },
    });
    back.addEventListener('click', () => this.options.onBack());

    this.templates = TEMPLATES.map((template) => {
      const chip = el('button', { className: 'creation-path', attrs: { type: 'button' } }, [
        el('img', { attrs: { src: itemIconUrl(template.icon), alt: '', draggable: 'false' } }),
        el('span', { text: template.name }),
      ]);
      chip.addEventListener('click', () => {
        this.attributes = template.attributes;
        this.skills = [...template.skills];
        this.refresh();
      });
      return chip;
    });

    const [body, clothes, skin, hair, style, beard] = this.picker.rows;
    const heading = (text: string): HTMLElement =>
      el('h2', { className: 'creation-heading', text });
    const form = el('form', { className: 'creation-form' }, [
      el('div', { className: 'creation-columns' }, [
        el('div', { className: 'creation-column' }, [
          el('div', { className: 'creation-figure' }, [
            el('div', { className: 'creation-niche' }, [this.picker.preview]),
            el('div', { className: 'creation-looks' }, [
              this.nameInput,
              ...[body, clothes, skin, hair].filter((row) => row !== undefined),
            ]),
          ]),
          ...[style, beard].filter((row) => row !== undefined),
        ]),
        el('div', { className: 'creation-column' }, [
          heading('Para empezar rápido'),
          el('div', { className: 'creation-paths' }, this.templates),
          heading(`Atributos · ${CREATION_ATTRIBUTE_TOTAL} puntos`),
          ...(['strength', 'dexterity', 'intelligence'] as const).map((key) =>
            this.attributeRow(key),
          ),
          heading('Habilidades'),
          el(
            'div',
            { className: 'creation-skills' },
            CREATION_SKILL_VALUES.map((value, index) => this.skillRow(index, value)),
          ),
          heading('Con esto empezás'),
          this.kit,
          el('p', {
            className: 'login-hint creation-hint',
            text: 'Este equipo es tuyo: no se pierde ni te lo pueden sacar. El oro te espera en el banco.',
          }),
        ]),
      ]),
      el('div', { className: 'creation-actions' }, [back, this.errorText, this.createButton]),
    ]);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      this.submit();
    });

    this.element = el('div', { className: 'login-screen creation-screen' }, [
      el('div', { className: 'panel creation-panel' }, [
        el('div', { className: 'window-bar' }, [
          el('h1', { className: 'window-title', text: 'Nuevo personaje' }),
        ]),
        form,
      ]),
    ]);
    this.refresh();
  }

  focus(): void {
    this.nameInput.focus();
  }

  showError(message: string): void {
    this.errorText.textContent = message;
    this.createButton.disabled = false;
  }

  destroy(): void {
    this.picker.destroy();
    this.element.remove();
  }

  private attributeRow(key: AttributeKey): HTMLElement {
    const input = el('input', {
      className: 'amount-slider',
      attrs: {
        type: 'range',
        min: String(creationMinimum(key)),
        max: String(CREATION_ATTRIBUTE_MAX),
        step: '1',
        'aria-label': ATTRIBUTE_NAMES[key],
      },
    });
    const value = el('span', { className: 'creation-value' });
    input.addEventListener('input', () => {
      this.attributes = rebalance(this.attributes, key, Number(input.value));
      this.refresh();
    });
    this.sliders.set(key, { input, value });
    return el('label', { className: 'swatch-row creation-row' }, [
      el('span', { className: 'swatch-label creation-label', text: ATTRIBUTE_NAMES[key] }),
      input,
      value,
    ]);
  }

  private skillRow(index: number, value: number): HTMLElement {
    const select = el('select', {
      className: 'field creation-select',
      attrs: { 'aria-label': `Habilidad en ${value / 10}` },
    });
    for (const group of SKILL_GROUPS) {
      const optgroup = el('optgroup', { attrs: { label: group.name } });
      for (const skill of group.skills)
        optgroup.append(el('option', { text: SKILL_NAMES[skill], attrs: { value: skill } }));
      select.append(optgroup);
    }
    select.addEventListener('change', () => {
      const chosen = select.value as SkillKey;
      // Si ya estaba elegida en otro lugar, se intercambian.
      const other = this.skills.indexOf(chosen);
      const next: ChosenSkills = [...this.skills];
      if (other >= 0 && other !== index) next[other] = next[index] ?? chosen;
      next[index] = chosen;
      this.skills = next;
      this.refresh();
    });
    this.selects.push(select);
    return el('label', { className: 'creation-skill' }, [
      el('span', { className: 'creation-medal', text: `${value / 10}` }),
      select,
    ]);
  }

  private refresh(): void {
    for (const [key, { input, value }] of this.sliders) {
      input.value = String(this.attributes[key]);
      const low = creationMinimum(key);
      const filled = (this.attributes[key] - low) / (CREATION_ATTRIBUTE_MAX - low);
      input.style.setProperty('--fill', `${Math.round(filled * 100)}%`);
      value.textContent = String(this.attributes[key]);
    }
    this.selects.forEach((select, i) => (select.value = this.skills[i] ?? ''));
    this.templates.forEach((button, i) => {
      const path = TEMPLATES[i];
      const same =
        path !== undefined &&
        path.skills.every((skill, at) => skill === this.skills[at]) &&
        (['strength', 'dexterity', 'intelligence'] as const).every(
          (key) => path.attributes[key] === this.attributes[key],
        );
      button.setAttribute('aria-pressed', String(same));
    });
    this.kit.replaceChildren(
      ...startingKit(this.skills).map(({ kind, amount }) => {
        const label = describeItem(kind, amount);
        return el('span', { className: 'creation-kit-item', attrs: { title: label } }, [
          el('img', { attrs: { src: itemIconUrl(kind, amount), alt: label } }),
          ...(amount > 1 ? [el('span', { className: 'item-amount', text: String(amount) })] : []),
        ]);
      }),
      coins(STARTING_BANK_GOLD),
    );
  }

  private submit(): void {
    const result = validateCreation({
      name: this.nameInput.value,
      appearance: this.picker.value,
      attributes: this.attributes,
      skills: this.skills,
    });
    if (!result.ok) {
      this.showError(result.reason);
      return;
    }
    this.errorText.textContent = '';
    this.createButton.disabled = true;
    this.options.onCreate(result.creation);
  }
}

/**
 * Cambia un atributo y reparte la diferencia entre los otros dos (en
 * proporción), para que siempre sumen lo mismo.
 */
export function rebalance(current: Attributes, key: AttributeKey, wanted: number): Attributes {
  const [a, b] = (['strength', 'dexterity', 'intelligence'] as const).filter((k) => k !== key) as [
    AttributeKey,
    AttributeKey,
  ];
  // Lo que se puede poner sin dejar a los otros dos por debajo de su mínimo.
  const top = Math.min(
    CREATION_ATTRIBUTE_MAX,
    CREATION_ATTRIBUTE_TOTAL - creationMinimum(a) - creationMinimum(b),
  );
  const value = Math.min(top, Math.max(creationMinimum(key), wanted));
  const rest = CREATION_ATTRIBUTE_TOTAL - value;
  const share = current[a] + current[b] > 0 ? current[a] / (current[a] + current[b]) : 0.5;
  const low = Math.max(creationMinimum(a), rest - CREATION_ATTRIBUTE_MAX);
  const high = Math.min(CREATION_ATTRIBUTE_MAX, rest - creationMinimum(b));
  const first = Math.min(high, Math.max(low, Math.round(rest * share)));
  return { ...current, [key]: value, [a]: first, [b]: rest - first } as Attributes;
}
