import { drawMountFrame } from '@fenix/art';
import { VENDORS } from '@fenix/shared/economy/vendors';
import { Direction } from '@fenix/shared/geometry/direction';
import { MOUNTS, MOUNT_KINDS, type MountKind } from '@fenix/shared/mounts/mount-catalog';
import type { BackpackItemSnapshot } from '@fenix/shared/protocol/messages';
import { toCanvas } from '../platform/canvas';
import { askedPrice, termsNote, type TradeTerms } from '@fenix/shared/social/dread';
import { coins, JustOpened, purse } from './coins';
import { el } from './dom';
import { GameWindow } from './game-window';

const portraits = new Map<MountKind, string>();

/** Retrato de la montura, de costado, para la lista de la caballeriza. */
function portraitUrl(kind: MountKind): string {
  let url = portraits.get(kind);
  if (!url) {
    url = toCanvas(drawMountFrame(kind, Direction.NorthEast, 'idle')).toDataURL();
    portraits.set(kind, url);
  }
  return url;
}

/** La caballeriza: las monturas en venta, con su retrato y su precio. */
export class StableWindow {
  readonly window: GameWindow;
  private terms: TradeTerms = { refuses: false, factor: 1 };
  private readonly note = el('p', { className: 'shop-note' });
  private readonly opened = new JustOpened();
  private vendorId: string | null = null;
  private readonly list: HTMLElement;
  private readonly gold: HTMLElement;
  private backpack: readonly BackpackItemSnapshot[] = [];

  constructor(private readonly buy: (vendorId: string, mount: MountKind) => void) {
    const definition = VENDORS.stablemaster;
    this.window = new GameWindow('caballeriza', definition.name, { x: 290, y: 150 });
    this.window.element.classList.add('shop-window');
    this.list = el('ul', { className: 'shop-list stable-list' });
    this.gold = el('p', { className: 'shop-gold' });
    this.window.body.append(
      el('p', { className: 'shop-greeting', text: `«${definition.greeting}»` }),
      this.note,
      this.list,
      this.gold,
      el('p', {
        className: 'window-hint',
        text: 'La montura te sigue. Doble clic sobre ella para montar; sobre vos, para bajarte.',
      }),
    );
  }

  open(vendorId: string, terms: TradeTerms): void {
    this.vendorId = vendorId;
    this.terms = terms;
    this.render();
    if (!this.window.visible) this.opened.mark();
    this.window.show();
  }

  update(backpack: readonly BackpackItemSnapshot[]): void {
    this.backpack = backpack;
    if (this.window.visible) this.render();
  }

  private render(): void {
    const vendorId = this.vendorId;
    if (!vendorId) return;
    const gold = this.backpack
      .filter((i) => i.kind === 'gold')
      .reduce((sum, i) => sum + i.amount, 0);
    this.gold.replaceChildren(...purse(gold));
    this.note.textContent = termsNote(this.terms) ?? '';
    this.note.hidden = this.note.textContent === '';
    this.list.replaceChildren(
      ...MOUNT_KINDS.map((kind) => {
        const { name } = MOUNTS[kind];
        const price = askedPrice(MOUNTS[kind].price, this.terms);
        const button = el('button', {
          className: 'button button--small',
          text: 'Comprar',
          attrs: { type: 'button' },
        });
        button.disabled = gold < price || this.terms.refuses;
        button.addEventListener('click', () => this.opened.guard(() => this.buy(vendorId, kind)));
        return el('li', { className: 'shop-row stable-row' }, [
          el('img', {
            className: 'stable-portrait',
            attrs: { src: portraitUrl(kind), alt: '', draggable: 'false' },
          }),
          el('div', { className: 'shop-info' }, [
            el('span', { className: 'shop-name', text: name }),
          ]),
          coins(price, 'shop-price'),
          button,
        ]);
      }),
    );
  }
}
