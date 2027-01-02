import { el } from './dom';

/** Un precio o una cantidad de oro: la moneda dibujada y el número. */
export function coins(amount: number | string, className = ''): HTMLElement {
  return el('span', { className: `coins ${className}`.trim() }, [
    el('i', { className: 'coins-icon', attrs: { 'aria-hidden': 'true' } }),
    el('span', { className: 'coins-amount', text: String(amount) }),
    el('span', { className: 'visually-hidden', text: ' monedas de oro' }),
  ]);
}

/** Cuánto espera la tienda recién abierta antes de aceptar una compra. */
const SETTLE_MS = 450;

/**
 * El segundo clic de un doble clic sobre el comerciante cae en la tienda que se
 * acaba de abrir: durante ese instante no compra ni vende nada.
 */
export class JustOpened {
  private at = -Infinity;

  mark(): void {
    this.at = performance.now();
  }

  /** Hace `action`, salvo que la ventana se acabe de abrir. */
  guard(action: () => void): void {
    if (performance.now() - this.at >= SETTLE_MS) action();
  }
}

/** El oro que se lleva encima, en una placa al pie de la tienda. */
export function purse(gold: number): readonly HTMLElement[] {
  return [el('span', { text: 'En tu mochila' }), coins(gold)];
}
