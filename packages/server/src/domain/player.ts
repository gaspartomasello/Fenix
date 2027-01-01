import type { Appearance } from '@fenix/shared/character/appearance';
import { RUN_STEPS_PER_STAMINA } from '@fenix/shared/combat/combat-rules';
import { PLAYER_ATTRIBUTES, type Attributes } from '@fenix/shared/combat/vitals';
import { step, type Direction } from '@fenix/shared/geometry/direction';
import type { Position } from '@fenix/shared/geometry/position';
import type { ItemKind } from '@fenix/shared/items/item-catalog';
import type { AttributeKey } from '@fenix/shared/magic/effects';
import type { SpellKey, PolymorphForm } from '@fenix/shared/magic/spell-catalog';
import { isMountKind, type MountKind } from '@fenix/shared/mounts/mount-catalog';
import type { EntityId, MobileSnapshot } from '@fenix/shared/protocol/messages';
import type { LegendId } from '@fenix/shared/quests/legends';
import type { QuestProgress } from '@fenix/shared/quests/quests';
import { canStep, moveDuration, type MoveMode } from '@fenix/shared/rules/movement';
import {
  STARTING_SKILLS,
  type SkillKey,
  type SkillValues,
  type SkillDirections,
  type SkillDirection,
} from '@fenix/shared/skills/skill-catalog';
import {
  SKILL_STATS,
  STAT_GAIN_MIN_USES,
  STAT_TOTAL_CAP,
  STAT_KEYS,
  type StatDirections,
  statGainChance,
} from '@fenix/shared/skills/stat-gain';
import type { Notoriety } from '@fenix/shared/social/reputation';
import type { TileMap } from '@fenix/shared/world/tile-map';
import { Combatant } from './combat/combatant';
import { SkillSet } from './skills/skill-set';
import { Reputation } from './social/reputation';
import type { Mobile } from './mobile';

/**
 * Cuánto antes de su turno puede llegar un paso (jitter de red) y cuánto
 * "crédito" se recupera tras estar quieto. Acotan la ventaja de un speedhack
 * sin castigar conexiones con latencia irregular.
 */
export const MOVE_EARLY_TOLERANCE_MS = 150;
export const MOVE_IDLE_CREDIT_MS = 200;

export type MoveOutcome = { ok: true } | { ok: false; reason: 'too-fast' | 'blocked' };

/** Lo que apartó un hechizo al empezar: vuelve si falla o lo cortan. */
export interface CastCost {
  readonly mana: number;
  readonly items: readonly { readonly kind: ItemKind; readonly amount: number }[];
}

export interface PendingCast {
  readonly spell: SpellKey;
  /** A quién va (uno mismo en los que no eligen objetivo). */
  readonly targetId: EntityId;
  /** A qué lugar va (teletransporte). */
  readonly position?: Position;
  /** Con qué runa (viajes). */
  readonly runeId?: EntityId;
  /** En qué se transforma (Transformación). */
  readonly form?: PolymorphForm;
  readonly resolveAt: number;
  readonly cost: CastCost;
}

export interface PlayerProps {
  readonly id: EntityId;
  readonly name: string;
  readonly appearance: Appearance;
  readonly position: Position;
  readonly direction: Direction;
  /** Habilidades guardadas; un personaje nuevo empieza con las iniciales. */
  readonly skills?: SkillValues;
  readonly skillDirections?: SkillDirections;
  readonly statDirections?: StatDirections;
  /** Atributos guardados (fuerza, destreza, inteligencia). */
  readonly attributes?: Attributes;
}

export class Player implements Mobile {
  readonly id: EntityId;
  readonly name: string;
  readonly body = 'human' as const;
  readonly appearance: Appearance;
  readonly combat: Combatant;
  readonly skills: SkillSet;
  readonly reputation = new Reputation();
  /** Hechizo que está lanzando, que se resuelve en `resolveAt`. */
  pendingCast: PendingCast | null = null;
  /** Venda que está poniendo, que termina en `resolveAt`. */
  pendingBandage: { targetId: EntityId; resolveAt: number } | null = null;
  /** Atributos que subieron y todavía no se avisaron. */
  readonly statGains: AttributeKey[] = [];
  private readonly statDirections: Partial<Record<AttributeKey, SkillDirection>>;
  /** Misiones aceptadas (ver `Quests`). */
  quests: QuestProgress[] = [];
  /** Leyendas que conoce y en qué paso va (ver `Legends`). */
  legends = new Map<LegendId, number>();
  /**
   * Cómo está con los gremios y facciones (cuánto avanzó en cada uno): por
   * ejemplo, los encargos cumplidos para el gremio de asesinos. La clave la
   * elige cada módulo.
   */
  standing = new Map<string, number>();
  /** El santuario que eligió como hogar: ahí lo lleva `home` cuando es fantasma (null: el de la capital). */
  home: Position | null = null;
  private usesSinceStatGain = 0;
  /** Cuándo puede volver a recolectar o fabricar. */
  nextActionAt = 0;
  /** En qué va montado (null: a pie). */
  mount: MountKind | null = null;
  /**
   * Escondido (Esconderse o Invisibilidad): nadie más lo ve. `steps`: pasos
   * que puede dar sin descubrirse (Sigilo); `until`: cuándo se le acaba la
   * Invisibilidad (null si se escondió solo).
   */
  hidden: { steps: number; until: number | null } | null = null;
  /**
   * El seguro, como en Sphere: puesto, no deja lastimar a un inocente (ni con
   * armas ni con hechizos). Se saca aceptando la advertencia; entra puesto.
   */
  safety = true;
  /** Modo guerra: se dibuja en guardia y se defiende solo (no se guarda: entra en paz). */
  warMode = false;
  /** Cuánto pesa lo que lleva (lo actualiza cada aviso de inventario). */
  carried = 0;
  /** No le pesa nada: los personajes de prueba no tienen límite de carga. */
  unburdened = false;
  /** Personajes de prueba: qué versión del kit de prueba ya se le aplicó (ver `equipTestCharacter`). */
  testKit = 0;
  /** Incógnito: el nombre y la cara con que lo ven los demás mientras dura. */
  disguise: { name: string; appearance: Appearance } | null = null;
  /** Transformación: la forma de animal o criatura que tomó. */
  form: PolymorphForm | null = null;

  /** Cómo lo ven los demás: invulnerable (amarillo) o según su reputación. */
  get notoriety(): Notoriety {
    return this.combat.invulnerable ? 'invulnerable' : this.reputation.notoriety;
  }
  private runSteps = 0;
  private _position: Position;
  private _direction: Direction;
  private nextMoveAt = 0;

  constructor(props: PlayerProps) {
    this.id = props.id;
    this.name = props.name;
    this.appearance = props.appearance;
    this.combat = new Combatant(props.attributes ?? PLAYER_ATTRIBUTES);
    this.statDirections = { ...props.statDirections };
    this.skills = new SkillSet(
      props.skills ?? STARTING_SKILLS,
      (key, random) => this.trainAttributes(key, random),
      props.skillDirections,
    );
    this._position = props.position;
    this._direction = props.direction;
  }

  get position(): Position {
    return this._position;
  }

  get direction(): Direction {
    return this._direction;
  }

  /** Intenta dar un paso. Aun si el paso es bloqueado, el personaje gira. */
  tryMove(map: TileMap, direction: Direction, mode: MoveMode, now: number): MoveOutcome {
    if (this.combat.isParalyzed) return { ok: false, reason: 'blocked' };
    if (this.nextMoveAt - now > MOVE_EARLY_TOLERANCE_MS) {
      return { ok: false, reason: 'too-fast' };
    }
    this._direction = direction;
    if (!canStep(map, this._position, direction)) {
      return { ok: false, reason: 'blocked' };
    }
    this._position = step(this._position, direction);
    this.moved?.();
    this.nextMoveAt =
      Math.max(this.nextMoveAt, now - MOVE_IDLE_CREDIT_MS) +
      // Transformado en caballo corre como si fuera montado.
      moveDuration(mode, this.mount !== null || (this.form !== null && isMountKind(this.form)));
    return { ok: true };
  }

  statDirectionsSnapshot(): StatDirections {
    return { ...this.statDirections };
  }

  statDirection(key: AttributeKey): SkillDirection {
    return this.statDirections[key] ?? 'up';
  }

  setStatDirection(key: AttributeKey, direction: SkillDirection): void {
    this.statDirections[key] = direction;
  }

  /**
   * Usar una habilidad entrena sus atributos: sube de a un punto,
   * no muy seguido, hasta 120 cada uno y 235 entre los tres.
   */
  private trainAttributes(skill: SkillKey, random: () => number): void {
    this.usesSinceStatGain += 1;
    if (this.usesSinceStatGain < STAT_GAIN_MIN_USES) return;
    const base = this.combat.baseAttributes;
    const atCap = base.strength + base.dexterity + base.intelligence >= STAT_TOTAL_CAP;
    for (const [index, key] of SKILL_STATS[skill].entries()) {
      if (this.statDirection(key) !== 'up') continue;
      const donor = atCap
        ? STAT_KEYS.find(
            (other) => other !== key && this.statDirection(other) === 'down' && base[other] > 10,
          )
        : undefined;
      if (atCap && !donor) continue;
      if (random() >= statGainChance(base[key], index === 0)) continue;
      if (donor)
        this.combat.setBaseAttributes({ ...base, [donor]: base[donor] - 1, [key]: base[key] + 1 });
      else this.combat.raiseAttribute(key);
      this.statGains.push(key);
      this.usesSinceStatGain = 0;
      return;
    }
  }

  /** Aparece en otro lugar al instante (teletransporte). */
  teleport(position: Position): void {
    this._position = position;
    this.moved?.();
  }

  /** Aviso de que cambió de lugar (el mundo lo reubica en su índice). */
  moved: (() => void) | null = null;

  /** Cuenta un paso corriendo; cada RUN_STEPS_PER_STAMINA gasta un punto de energía. */
  registerRunStep(): boolean {
    this.runSteps += 1;
    if (this.runSteps < RUN_STEPS_PER_STAMINA) return false;
    this.runSteps = 0;
    this.combat.spendStamina(1);
    return true;
  }

  /** Datos públicos del jugador; lo que tiene puesto y su gremio los agrega `World`. */
  toSnapshot(): Omit<MobileSnapshot, 'equipment'> {
    return {
      id: this.id,
      name: this.disguise?.name ?? this.name,
      position: this._position,
      direction: this._direction,
      appearance: this.disguise?.appearance ?? this.appearance,
      body: this.form ?? this.body,
      health: this.combat.health,
      dead: this.combat.isDead,
      ...(this.combat.effect('poison') ? { poisoned: true as const } : {}),
      npc: null,
      notoriety: this.notoriety,
      guildTag: null,
      mount: this.mount,
      war: this.warMode,
      ...(this.form ? { polymorphed: true as const } : {}),
    };
  }
}
