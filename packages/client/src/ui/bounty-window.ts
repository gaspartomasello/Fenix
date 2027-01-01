import { drawCreatureFrame } from '@fenix/art';
import type { CreatureKind } from '@fenix/shared/creatures/creature-catalog';
import { Direction } from '@fenix/shared/geometry/direction';
import type { BountyBoardMessage } from '@fenix/shared/protocol/messages';
import type { WantedPoster } from '@fenix/shared/social/bounties';
import { toCanvas } from '../platform/canvas';
import { el, onPress } from './dom';
import { GameWindow } from './game-window';
import { itemIconUrl } from './item-icons';

/** De la cabeza al pecho de una figura, en un cuadrado. */
function bust(image: ReturnType<typeof drawCreatureFrame>): HTMLCanvasElement {
  const { width, height, data } = image;
  const filled = (x: number, y: number): boolean => (data[(y * width + x) * 4 + 3] ?? 0) > 0;
  let top = 0;
  while (
    top < height - 1 &&
    !Array.from({ length: width }, (_, x) => x).some((x) => filled(x, top))
  )
    top++;
  // El centro de la cabeza: el medio de lo dibujado en sus primeras filas.
  const head: number[] = [];
  for (let y = top; y < Math.min(height, top + 8); y++)
    for (let x = 0; x < width; x++) if (filled(x, y)) head.push(x);
  const middle = head.reduce((sum, x) => sum + x, 0) / Math.max(1, head.length);
  const side = Math.round(height * 0.34);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = side;
  canvas
    .getContext('2d')
    ?.drawImage(
      toCanvas(image),
      Math.round(middle - side / 2),
      top - 2,
      side,
      side,
      0,
      0,
      side,
      side,
    );
  return canvas;
}

const portraits = new Map<CreatureKind, string>();

/** La estampa de un buscado; de un jugador no se sabe la cara: una calavera. */
function portraitUrl(kind: CreatureKind | undefined): string {
  if (!kind) return itemIconUrl('skull');
  let url = portraits.get(kind);
  if (!url) {
    url = bust(drawCreatureFrame(kind, Direction.East, 'idle')).toDataURL();
    portraits.set(kind, url);
  }
  return url;
}

/**
 * El tablón de los buscados: un cartel de pergamino por cada uno, clavado en
 * la madera, y abajo lo que se sabe del elegido. Con el capitán de la guardia
 * se ven además las cabezas que uno lleva y se cobran.
 */
export class BountyWindow {
  readonly window: GameWindow;
  private readonly posters = el('div', { className: 'bounty-posters' });
  private readonly about = el('div', { className: 'bounty-about' });
  private readonly heads = el('div', { className: 'bounty-heads' });
  private selected = '';

  constructor(private readonly onDeliver: (npcId: string) => void) {
    this.window = new GameWindow('recompensas', 'Recompensas', { x: 180, y: 50 });
    this.window.element.classList.add('bounty-window');
    this.window.body.append(this.heads, this.posters, this.about);
  }

  open(contents: BountyBoardMessage): void {
    const { town, wanted, captain } = contents;
    this.window.setTitle(captain ? captain.name : town ? `Buscados · ${town}` : 'Buscados');
    this.drawHeads(captain);
    if (!wanted.some((w) => w.name === this.selected)) this.selected = wanted[0]?.name ?? '';
    this.drawPosters(wanted);
    this.window.show();
  }

  private drawHeads(captain: BountyBoardMessage['captain']): void {
    this.heads.hidden = !captain;
    if (!captain) return;
    const total = captain.heads.reduce((sum, h) => sum + h.price, 0);
    const deliver = el('button', {
      className: 'button button--small',
      text: `Cobrar ${total}`,
      attrs: { type: 'button' },
    });
    onPress(deliver, () => this.onDeliver(captain.id));
    this.heads.replaceChildren(
      ...(captain.heads.length === 0
        ? [el('p', { text: 'Traeme la cabeza de un buscado y te pago lo que dice su cartel.' })]
        : captain.heads.map((h) =>
            el('span', { className: 'bounty-head' }, [
              el('img', { attrs: { src: itemIconUrl('severed-head'), alt: '' } }),
              el('span', { text: h.name }),
              el('strong', { text: h.price > 0 ? String(h.price) : 'no se paga' }),
            ]),
          )),
      ...(total > 0 ? [deliver] : []),
    );
  }

  private drawPosters(wanted: readonly WantedPoster[]): void {
    this.posters.replaceChildren(
      ...(wanted.length === 0
        ? [el('p', { className: 'bounty-none', text: 'Hoy no buscan a nadie.' })]
        : wanted.map((w) => this.poster(w, wanted))),
    );
    const chosen = wanted.find((w) => w.name === this.selected);
    this.about.hidden = !chosen;
    if (!chosen) return;
    const gang =
      chosen.gang === undefined
        ? ''
        : chosen.gang === 'camp'
          ? 'Lo cuida todo el campamento.'
          : chosen.gang === 0
            ? 'Anda solo.'
            : `Anda con ${chosen.gang} ${chosen.gang === 1 ? 'compinche' : 'compinches'}.`;
    this.about.replaceChildren(
      el('p', { text: chosen.crime }),
      el('p', { className: 'bounty-where', text: [chosen.where, gang].filter(Boolean).join(' ') }),
    );
  }

  private poster(w: WantedPoster, all: readonly WantedPoster[]): HTMLElement {
    const button = el(
      'button',
      {
        className: 'bounty-poster',
        attrs: {
          type: 'button',
          'aria-pressed': String(w.name === this.selected),
          'aria-label': `${w.name}, ${w.price} monedas de oro`,
        },
      },
      [
        el('span', { className: 'bounty-wanted', text: 'Se busca' }),
        el('span', { className: `bounty-face${w.kind ? '' : ' bounty-face--unknown'}` }, [
          el('img', { attrs: { src: portraitUrl(w.kind), alt: '', draggable: 'false' } }),
        ]),
        el('span', { className: 'bounty-name', text: w.name }),
        el('strong', { className: 'bounty-price' }, [
          el('img', { attrs: { src: itemIconUrl('gold', 1000), alt: '' } }),
          el('span', { text: String(w.price) }),
        ]),
      ],
    );
    // Clic (y no al levantar el dedo): los carteles se desplazan con el dedo.
    button.addEventListener('click', () => {
      this.selected = w.name;
      const { scrollTop } = this.posters;
      this.drawPosters(all);
      this.posters.scrollTop = scrollTop;
    });
    return button;
  }
}
