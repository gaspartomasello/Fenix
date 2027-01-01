import type { StaticPlacement } from '@fenix/shared/world/statics';

/**
 * Lo que cuelga de una pared (faroles, antorchas, estantes, carteles de
 * comercio) comparte el tile con ella. Los mapas se arman con un objeto por
 * tile, así que lo colgado se guarda aparte para no llevarse puesta la pared,
 * y vuelve al final si la pared sigue en pie.
 */
export class HungStatics {
  private readonly hung: { on: StaticPlacement; what: StaticPlacement }[] = [];

  constructor(
    private readonly statics: Map<number, StaticPlacement>,
    private readonly width: number,
  ) {}

  /** Pone un objeto: el primero de un tile es la pared (o lo que sea); los demás cuelgan de él. */
  add(placed: StaticPlacement): void {
    const i = placed.y * this.width + placed.x;
    const on = this.statics.get(i);
    if (on) this.hung.push({ on, what: placed });
    else this.statics.set(i, placed);
  }

  /** Todos los objetos del mapa, con lo colgado de las paredes que quedaron. */
  all(): StaticPlacement[] {
    return [
      ...this.statics.values(),
      ...this.hung
        .filter(({ on }) => this.statics.get(on.y * this.width + on.x) === on)
        .map(({ what }) => what),
    ];
  }
}
