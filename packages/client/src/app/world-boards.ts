import type { GroundItemSnapshot } from '@fenix/shared/protocol/messages';
import type { ClientGame } from '../core/client-game';
import type { GameRenderer } from '../rendering/game-renderer';
import type { WorldTooltip } from '../ui/world-tooltip';

/** El tablón de recompensas de cada pueblo: doble clic (o un toque) muestra a los buscados. */
export class WorldBoards {
  private readonly abort = new AbortController();

  constructor(
    private readonly game: ClientGame,
    private readonly renderer: GameRenderer,
    private readonly tooltip: WorldTooltip,
  ) {
    const canvas = renderer.canvas;
    const signal = this.abort.signal;
    canvas.addEventListener('dblclick', (e) => this.open(e), { signal });
    canvas.addEventListener(
      'pointerdown',
      (e) => {
        if (e.pointerType !== 'mouse') this.open(e);
      },
      { signal },
    );
    canvas.addEventListener('pointermove', (e) => this.onHover(e), { signal });
  }

  hasBoardAt(point: { x: number; y: number }): boolean {
    return this.boardAt(point) !== null;
  }

  destroy(): void {
    this.abort.abort();
  }

  private boardAt(point: { x: number; y: number }): GroundItemSnapshot | null {
    const item = this.renderer.groundItemAt(point);
    return item?.kind === 'bounty-board' ? item : null;
  }

  private open(e: MouseEvent): void {
    const board = this.boardAt(this.local(e));
    if (!board) return;
    e.stopImmediatePropagation();
    e.preventDefault();
    this.tooltip.hide();
    this.game.useItem(board.id);
  }

  private onHover(e: PointerEvent): void {
    if (e.pointerType !== 'mouse' || e.buttons !== 0) return;
    if (this.boardAt(this.local(e)))
      this.tooltip.show('Tablón de recompensas · doble clic para leerlo', e.clientX, e.clientY);
  }

  private local(e: MouseEvent): { x: number; y: number } {
    const rect = this.renderer.canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }
}
