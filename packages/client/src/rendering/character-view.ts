import { CREATURES } from '@fenix/shared/creatures/creature-catalog';
import {
  CHARACTER_ART_HEIGHT,
  CHARACTER_ART_WIDTH,
  CHARACTER_FEET_Y,
  CHARACTER_HEAD_Y,
  SICKLE_ART_HEIGHT,
  SICKLE_ART_WIDTH,
  SICKLE_FEET_Y,
  SICKLE_TOP_MARGIN,
  WALK_FRAMES,
  guardFrame,
  attackStyleFor,
  corpseLayout,
  creatureLayout,
  mountLayout,
  leavesCorpse,
  type CharacterFrame,
} from '@fenix/art';
import { Container, Graphics, Sprite, Text, Texture } from 'pixi.js';
import type { Direction } from '@fenix/shared/geometry/direction';
import type { Position } from '@fenix/shared/geometry/position';
import type { Notoriety } from '@fenix/shared/social/reputation';
import { COMBAT_TEXT_MS, type CombatText, type Entity } from '../core/entity';
import { Fidgets, attackFrame, castFrame, stepFrame, type AttackStyle } from './animation';
import { characterDepth, corpseDepth } from './depth';
import type { Ground } from './ground';
import { CHARACTER_SCALE } from './iso';
import type { TextureCache } from './texture-cache';

/** La barra de vida de quien está envenenado. */
const POISON_GREEN = 0x6cf03a;
/**
 * Personas según su reputación (uno mismo también): azul inocente, gris
 * criminal, rojo asesino y amarillo invulnerable.
 */
const NAME_COLOR_NOTORIETY: Readonly<Record<Notoriety, number>> = {
  innocent: 0x6fa8ff,
  criminal: 0xb4b4b4,
  murderer: 0xff5a4a,
  invulnerable: 0xffd84a,
};
/** Gris, como las criaturas atacables del juego. */
const NAME_COLOR_CREATURE = 0xd0c8b8;
/** Amarillo suave para los personajes del pueblo. */
const NAME_COLOR_NPC = 0xf2dd8a;
const HEALTH_BAR_WIDTH = 32;
const COMBAT_TEXT_COLORS: Readonly<Record<CombatText['kind'], number>> = {
  'damage-taken': 0xff5a4a,
  'damage-dealt': 0xffe27a,
  miss: 0xc8c8c8,
  heal: 0x7ee08a,
};
/** Cuadros de la caída al morir: cuánto se inclinó, hasta cuántos ms después de morir. */
const FALL_STEPS: readonly (readonly [number, number])[] = [
  [90, 0.3],
  [180, 0.65],
];
/** Resolución de los textos: alta para que sigan nítidos con zoom. */
const TEXT_RESOLUTION = Math.max(2, Math.ceil(window.devicePixelRatio * 2));

export interface CharacterViewState {
  /** Es el objetivo del jugador: se marca con un aro rojo. */
  readonly targeted: boolean;
  /** Uno mismo escondido: se ve translúcido (los demás no lo ven). */
  readonly hidden?: boolean;
  /** El asiento del tile donde está (silla, banco, trono): quieto, se sienta. */
  readonly seat?: Direction | 'any' | undefined;
}

/** Representación visual de un personaje o criatura: sombra, sprite, nombre, vida y textos. */
/** Textos sobre las cabezas que se pueden apagar en Opciones. */
export interface OverheadLabels {
  names: boolean;
  numbers: boolean;
}

export class CharacterView {
  readonly container = new Container();
  /**
   * Nombre, vida, lo que dice y los números de daño: van en otra capa, por
   * encima de todo el mundo, así ningún techo ni pared los tapa.
   */
  readonly labels = new Container();
  private readonly sprite = new Sprite();
  private readonly targetRing = new Graphics()
    .ellipse(0, 0, 17, 8)
    .stroke({ color: 0xff3b30, width: 2, alpha: 0.9 });
  /** Penumbra rojiza a los pies de un asesino. */
  private readonly dread = new Graphics()
    .ellipse(0, 0, 44, 21)
    .fill({ color: 0x1a0204, alpha: 0.22 })
    .ellipse(0, 0, 33, 16)
    .fill({ color: 0x2a0406, alpha: 0.26 })
    .ellipse(0, 0, 23, 11)
    .fill({ color: 0x4a080a, alpha: 0.3 });
  private readonly healthBar = new Graphics();
  private readonly nameLabel: Text;
  private readonly overhead = new Container();
  private readonly combatTexts = new Container();
  private shownOverhead = '';
  private shownHealth = -1;
  private shownPoisoned = false;
  private shownName = '';
  private readonly combatLabels = new Map<CombatText, Text>();
  private readonly fidgets = new Fidgets(performance.now());
  /** Altura de la cabeza sobre los pies, en pantalla (depende del cuerpo y de si va montado). */
  private _spriteHeight = 0;
  private readonly shadow = new Graphics();
  /** Lienzo actual (cambia al montar o al equipar la hoz). */
  private shownMount: string | null = null;
  /** Ciclo de caminar o correr ya pedido de antemano (dirección, modo, aspecto). */
  private preparedCycle = '';
  /** Cuándo se lo vio morir (para los cuadros de la caída). */
  private diedAt: number | null = null;
  /** Se lo vio vivo: si muere, se ve la caída (si apareció ya muerto, no). */
  private seenAlive = false;
  /** Dónde se lo toca, alrededor de los pies: media anchura, cuánto sube y cuánto baja. */
  private _hitBox = { halfWidth: 16, up: 64, down: 6 };

  constructor(
    private readonly entity: Entity,
    private readonly textures: TextureCache,
    readonly isSelf: boolean,
    private readonly ground: Ground,
    private readonly ownPet = false,
    /** Qué textos se ven sobre las cabezas (lo eligen las opciones del jugador). */
    private readonly labelsShown: Readonly<OverheadLabels> = { names: true, numbers: true },
  ) {
    this.sprite.scale.set(CHARACTER_SCALE);
    this.targetRing.visible = false;

    this.nameLabel = new Text({
      text: entity.name,
      resolution: TEXT_RESOLUTION,
      style: {
        fontFamily: 'Georgia, serif',
        fontSize: 13,
        fontWeight: 'bold',
        fill: NAME_COLOR_CREATURE,
        stroke: { color: 0x000000, width: 3 },
      },
    });
    this.syncName();
    this.nameLabel.anchor.set(0.5, 1);
    this.syncLayout();

    this.dread.visible = false;
    this.container.addChild(this.dread, this.targetRing, this.shadow, this.sprite);
    this.labels.addChild(this.healthBar, this.nameLabel, this.overhead, this.combatTexts);
  }

  get spriteHeight(): number {
    return this._spriteHeight;
  }

  get hitBox(): { readonly halfWidth: number; readonly up: number; readonly down: number } {
    return this._hitBox;
  }

  /** Criatura muerta que queda tirada en el piso (los espíritus se desvanecen). */
  private get lyingCorpse(): boolean {
    const body = this.entity.body;
    return body !== 'human' && this.entity.dead && leavesCorpse(body);
  }

  /**
   * Cada cuerpo dice dónde apoya y dónde termina: el dragón, las monturas y
   * los jinetes tienen un lienzo más grande que una persona a pie.
   */
  private syncLayout(): void {
    const mount = this.entity.mount;
    const lying = this.lyingCorpse;
    const raisedSickle =
      this.entity.body === 'human' && !mount && this.entity.equipment.rightHand === 'sickle';
    const key = lying ? 'cuerpo' : (mount ?? (raisedSickle ? 'hoz' : ''));
    if (key === this.shownMount) return;
    this.shownMount = key;
    if (lying && this.entity.body !== 'human') {
      // Tirado en el piso: lienzo ancho y bajo, sin sombra (ya está en el suelo).
      const corpse = corpseLayout(this.entity.body);
      this._spriteHeight = 22 * CHARACTER_SCALE;
      this._hitBox = {
        halfWidth: corpse.width * 0.32 * CHARACTER_SCALE,
        up: corpse.groundY * 0.6 * CHARACTER_SCALE,
        down: (corpse.height - corpse.groundY) * 0.6 * CHARACTER_SCALE,
      };
      this.shadow.clear();
      this.sprite.anchor.set(corpse.groundX / corpse.width, corpse.groundY / corpse.height);
      return;
    }
    const layout =
      this.entity.body !== 'human'
        ? creatureLayout(this.entity.body)
        : mount
          ? mountLayout(mount)
          : {
              width: raisedSickle ? SICKLE_ART_WIDTH : CHARACTER_ART_WIDTH,
              height: raisedSickle ? SICKLE_ART_HEIGHT : CHARACTER_ART_HEIGHT,
              feetY: raisedSickle ? SICKLE_FEET_Y : CHARACTER_FEET_Y,
              headY: CHARACTER_HEAD_Y + (raisedSickle ? SICKLE_TOP_MARGIN : 0),
            };
    const big = layout.height > CHARACTER_ART_HEIGHT && !raisedSickle;
    this._spriteHeight = (layout.feetY - layout.headY) * CHARACTER_SCALE;
    this._hitBox = {
      halfWidth: 16 * (this._spriteHeight > 70 ? 2.5 : 1),
      up: Math.max(64, this._spriteHeight),
      down: 6,
    };
    // La sombra crece con el animal: el elefante tapa bastante más que un caballo.
    const shadow = big ? layout.width * 0.28 : 13;
    this.shadow
      .clear()
      .ellipse(0, 0, shadow, big ? shadow * 0.38 : 6)
      .fill({ color: 0x000000, alpha: 0.28 });
    this.sprite.anchor.set(0.5, layout.feetY / layout.height);
    this.nameLabel.position.set(0, -this._spriteHeight - 8);
    this.healthBar.position.set(-HEALTH_BAR_WIDTH / 2, -this._spriteHeight - 6);
    this.overhead.position.set(0, -this._spriteHeight - 26);
    this.combatTexts.position.set(0, -this._spriteHeight + 8);
  }

  /** La montura suelta propia (se monta con doble clic, no se ataca). */
  get isOwnPet(): boolean {
    return this.ownPet;
  }

  /** Para saber si el puntero está sobre este personaje (coordenadas del mundo). */
  get feet(): { x: number; y: number } {
    return { x: this.container.x, y: this.container.y };
  }

  get entityId(): string {
    return this.entity.id;
  }

  /** Criatura viva que se puede atacar (la montura propia no). */
  get isAliveCreature(): boolean {
    return (
      this.entity.body !== 'human' && !this.entity.polymorphed && !this.entity.dead && !this.ownPet
    );
  }

  /** El cuerpo de una criatura muerta (se revisa con doble clic). */
  get isCreatureCorpse(): boolean {
    return this.entity.body !== 'human' && this.entity.dead;
  }

  /** Una persona (jugador, fantasma o alguien del pueblo), no una criatura. */
  get isHuman(): boolean {
    return this.entity.body === 'human';
  }

  get isNpc(): boolean {
    return this.entity.npc !== null;
  }

  /** Otra persona viva (para atacarla en modo guerra). */
  get isOtherLivingPlayer(): boolean {
    return !this.isSelf && this.entity.isPlayer && !this.entity.dead;
  }

  update(now: number, state: CharacterViewState): void {
    const position = this.entity.renderPosition(now);
    const lunge = this.entity.lungeOffset(now);
    const screen = this.ground.toScreen({ x: position.x + lunge.x, y: position.y + lunge.y });
    this.container.position.set(screen.x, screen.y);
    this.labels.position.set(screen.x, screen.y);
    // En un piso de arriba del edificio donde uno está, no se ve.
    this.container.visible = !this.ground.hidden(position);
    this.labels.visible = this.container.visible;
    if (!this.entity.dead) this.seenAlive = true;
    else if (this.seenAlive) {
      this.seenAlive = false;
      this.diedAt = now;
    }
    const lying = this.lyingCorpse;
    this.nameLabel.visible = !lying && this.labelsShown.names;
    this.combatTexts.visible = this.labelsShown.numbers;
    this.container.zIndex = lying ? corpseDepth(position) : characterDepth(position);

    const sitting = state.seat !== undefined && this.canSit(now);
    const frame: CharacterFrame = sitting
      ? 'sit'
      : this.entity.dead && this.entity.body !== 'human'
        ? 'idle'
        : this.currentFrame(now);
    // Sentado mira hacia donde mira el asiento.
    const direction =
      sitting && state.seat !== 'any' && state.seat !== undefined
        ? state.seat
        : this.entity.direction;
    this.syncLayout();
    // Un fantasma no va montado (al morir se cae de la montura).
    if (lying && this.entity.body !== 'human')
      this.sprite.texture = this.textures.corpse(
        this.entity.body,
        this.entity.direction,
        this.fallen(now),
      );
    else {
      const mount = this.entity.dead ? null : this.entity.mount;
      // Si el cuadro todavía no está dibujado, se sigue un instante con el que
      // había (se dibuja entre cuadro y cuadro): con mucha gente en el pueblo
      // girando a la vez, dibujarlos en el momento trababa el juego. Solo se
      // dibuja ya si no hay ninguno que mostrar (recién aparece) o si uno mismo.
      const ready =
        this.entity.body === 'human'
          ? this.textures.characterIfReady(
              this.entity.appearance,
              direction,
              frame,
              this.entity.equipment,
              this.entity.npc,
              mount,
              this.entity.hues,
            )
          : this.textures.creatureIfReady(this.entity.body, this.entity.direction, frame);
      const current = this.sprite.texture;
      const keep = !this.isSelf && current !== Texture.EMPTY && !current.destroyed;
      if (ready) this.sprite.texture = ready;
      else if (!keep)
        this.sprite.texture =
          this.entity.body === 'human'
            ? this.textures.character(
                this.entity.appearance,
                direction,
                frame,
                this.entity.equipment,
                this.entity.npc,
                mount,
                this.entity.hues,
              )
            : this.textures.creature(this.entity.body, this.entity.direction, frame);
    }
    this.applyDeathLook();
    if (state.hidden && !this.entity.dead) this.sprite.alpha = 0.4;
    this.prepareCycle();

    this.targetRing.visible = state.targeted && !this.entity.dead;
    this.syncDread(now);
    this.syncHealthBar(state.targeted);
    this.syncName();
    this.syncOverhead();
    this.syncCombatTexts(now);
  }

  destroy(): void {
    this.container.destroy({ children: true });
    this.labels.destroy({ children: true });
  }

  /**
   * Pide de antemano el ciclo de caminar (o correr) hacia donde mira: se
   * dibuja de a poco y, cuando se mueve, ya está listo (sin tirones).
   */
  private prepareCycle(): void {
    const entity = this.entity;
    if (entity.dead) return;
    const running = entity.running;
    const guard = !running && this.inGuard();
    const frames = WALK_FRAMES.map((k): CharacterFrame =>
      running ? `run-${k}` : guard ? `guard-${k}` : k,
    );
    if (entity.body !== 'human') {
      const key = `${entity.direction}:${running}`;
      if (key === this.preparedCycle) return;
      this.preparedCycle = key;
      this.textures.prepareCreature(entity.body, entity.direction, frames);
      return;
    }
    const worn = `${Object.values(entity.equipment).join(',')}|${Object.values(entity.hues).join(',')}`;
    const key = `${entity.direction}:${running}:${guard}:${entity.mount ?? ''}:${worn}`;
    if (key === this.preparedCycle) return;
    this.preparedCycle = key;
    this.textures.prepareCharacter(
      entity.appearance,
      entity.direction,
      frames,
      entity.equipment,
      entity.npc,
      entity.mount,
      entity.hues,
    );
  }

  /** Alrededor de un asesino el suelo se oscurece y late despacio. */
  private syncDread(now: number): void {
    const { entity } = this;
    this.dread.visible = entity.isPlayer && entity.notoriety === 'murderer' && !entity.dead;
    if (this.dread.visible) this.dread.alpha = 0.8 + Math.sin(now / 600) * 0.2;
  }

  /** Nombre con las siglas del gremio, coloreado según la reputación. */
  private syncName(): void {
    const { entity } = this;
    const text = entity.guildTag ? `${entity.name} [${entity.guildTag}]` : entity.name;
    const color = entity.npc
      ? // Los caminantes (gente de los caminos, fuera de los pueblos) van de azul, como la gente de paz.
        entity.npc === 'wanderer'
        ? NAME_COLOR_NOTORIETY.innocent
        : NAME_COLOR_NPC
      : !entity.isPlayer
        ? // Los que tienen dueño (mercenarios, invocaciones, monturas) van de azul, como la gente de paz.
          entity.ownerId !== null || (entity.body !== 'human' && CREATURES[entity.body].innocent)
          ? NAME_COLOR_NOTORIETY.innocent
          : NAME_COLOR_CREATURE
        : NAME_COLOR_NOTORIETY[entity.notoriety];
    const key = `${text}|${color}`;
    if (key === this.shownName) return;
    this.shownName = key;
    this.nameLabel.text = text;
    this.nameLabel.style.fill = color;
  }

  /**
   * Cuánto cayó el cuerpo (0–1): al morir delante de uno se ven un par de
   * cuadros de la caída; si ya estaba muerto al aparecer, está en el piso.
   */
  private fallen(now: number): number {
    const elapsed = now - (this.diedAt ?? -Infinity);
    for (const [until, fallen] of FALL_STEPS) if (elapsed < until) return fallen;
    return 1;
  }

  /**
   * Fantasma (jugador muerto): translúcido y azulado. Criatura muerta: queda
   * el cuerpo tirado, un poco más apagado; los espíritus se desvanecen.
   */
  private applyDeathLook(): void {
    if (!this.entity.dead) {
      this.sprite.alpha = 1;
      this.sprite.tint = 0xffffff;
      return;
    }
    if (this.entity.body === 'human') {
      this.sprite.alpha = 0.5;
      this.sprite.tint = 0xb8c8ff;
    } else if (this.lyingCorpse) {
      this.sprite.alpha = 1;
      this.sprite.tint = 0xd4ccc4;
    } else {
      this.sprite.alpha = Math.max(0, this.sprite.alpha - 0.04);
      this.sprite.tint = 0x777777;
    }
  }

  /** La barra de vida se ve si está herido o es el objetivo. */
  private syncHealthBar(targeted: boolean): void {
    const health = this.entity.dead ? 0 : this.entity.health;
    const visible = !this.entity.dead && (health < 1 || targeted);
    this.healthBar.visible = visible;
    const poisoned = this.entity.poisoned;
    if (!visible || (health === this.shownHealth && poisoned === this.shownPoisoned)) return;
    this.shownHealth = health;
    this.shownPoisoned = poisoned;
    // Envenenado: verde veneno; si no, del verde al rojo según la vida.
    const color = poisoned
      ? POISON_GREEN
      : health > 0.5
        ? 0x4cc24c
        : health > 0.25
          ? 0xe0b030
          : 0xe04030;
    this.healthBar
      .clear()
      .rect(0, 0, HEALTH_BAR_WIDTH, 4)
      .fill({ color: 0x000000, alpha: 0.7 })
      .rect(0, 0, Math.max(1, Math.round(HEALTH_BAR_WIDTH * health)), 4)
      .fill({ color });
  }

  /** Prioridad: golpe o hechizo, después caminar o correr, después algún gesto de reposo. */
  private currentFrame(now: number): CharacterFrame {
    const entity = this.entity;
    const action = entity.actionAt(now);
    const progress = entity.stepProgress(now);
    const guard = this.inGuard();
    const idle = !action && progress === null && !entity.dead && !guard;
    const fidget = entity.isHumanoid ? this.fidgets.frame(now, idle) : null;
    if (action?.kind === 'attack') return attackFrame(this.attackStyle(), action.progress);
    if (action?.kind === 'cast') return castFrame(action.elapsed);
    if (progress !== null) {
      const step = stepFrame(entity.stepCount, progress, entity.running);
      // Corriendo se corre normal; caminando, en guardia.
      return guard ? guardFrame(step) : step;
    }
    if (guard) return 'guard';
    return fidget ?? 'idle';
  }

  /** Se sienta una persona viva, a pie, quieta y sin pelear. */
  private canSit(now: number): boolean {
    const entity = this.entity;
    return (
      entity.body === 'human' &&
      !entity.dead &&
      entity.mount === null &&
      !entity.war &&
      entity.actionAt(now) === null &&
      entity.stepProgress(now) === null
    );
  }

  /** El tile donde está (para saber si hay un asiento). */
  get tile(): Position {
    return this.entity.position;
  }

  /** En guardia: una persona viva, a pie y en modo guerra. */
  private inGuard(): boolean {
    const entity = this.entity;
    return entity.war && entity.body === 'human' && !entity.dead && entity.mount === null;
  }

  /** Gesto del golpe: según el arma de la persona; el esqueleto tira tajos y las bestias muerden. */
  private attackStyle(): AttackStyle {
    if (this.entity.body === 'human') return attackStyleFor(this.entity.equipment.rightHand);
    return this.entity.body === 'skeleton' ? 'slash' : 'punch';
  }

  /** Números de daño que suben y se desvanecen. */
  private syncCombatTexts(now: number): void {
    const current = new Set(this.entity.combatTexts);
    for (const [text, label] of this.combatLabels) {
      if (!current.has(text)) {
        label.destroy();
        this.combatLabels.delete(text);
      }
    }
    for (const text of current) {
      let label = this.combatLabels.get(text);
      if (!label) {
        label = new Text({
          text: text.text,
          resolution: TEXT_RESOLUTION,
          style: {
            fontFamily: 'Georgia, serif',
            fontSize: text.kind === 'miss' ? 13 : 17,
            fontWeight: 'bold',
            fill: COMBAT_TEXT_COLORS[text.kind],
            stroke: { color: 0x000000, width: 3 },
          },
        });
        label.anchor.set(0.5, 1);
        this.combatLabels.set(text, label);
        this.combatTexts.addChild(label);
      }
      const t = Math.min(1, (now - text.startedAt) / COMBAT_TEXT_MS);
      label.position.set(0, -t * 34);
      label.alpha = 1 - t * t;
    }
  }

  private syncOverhead(): void {
    const texts = this.entity.overheadTexts;
    const key = texts.map((t) => t.text).join('\n');
    if (key === this.shownOverhead) return;
    this.shownOverhead = key;

    this.overhead.removeChildren().forEach((child) => child.destroy());
    let offsetY = 0;
    for (const { text } of [...texts].reverse()) {
      const label = new Text({
        text,
        resolution: TEXT_RESOLUTION,
        style: {
          fontFamily: 'Georgia, serif',
          fontSize: 14,
          fill: 0xffffff,
          stroke: { color: 0x000000, width: 3 },
          wordWrap: true,
          wordWrapWidth: 200,
          align: 'center',
        },
      });
      label.anchor.set(0.5, 1);
      label.position.set(0, -offsetY);
      offsetY += label.height + 2;
      this.overhead.addChild(label);
    }
  }
}
