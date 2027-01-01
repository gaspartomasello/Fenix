/**
 * Lo que se ofrece por un jugador, esté o no conectado: las muertes de
 * inocentes que tiene encima, el oro juntado por su cabeza y si cobraron su
 * cabeza cuando no estaba (al volver a entrar, sus muertes quedan saldadas).
 */
export interface BountyRecord {
  readonly name: string;
  victims: number;
  /** El oro juntado por su cabeza: las multas que pagó y lo que ofrecieron sus víctimas. */
  pledged: number;
  /** Lo que todavía debe de multas: se le descuenta del banco. */
  debt: number;
  pardon: boolean;
  /** Cuántas veces se cobró ya su cabeza: una cortada antes del último cobro no vale. */
  round: number;
}

const count = (value: unknown): number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : 0;

/** Lee la lista guardada (descarta lo dañado). */
export function parseBountyList(raw: string): BountyRecord[] {
  const value: unknown = JSON.parse(raw);
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry: unknown) => {
    if (typeof entry !== 'object' || entry === null) return [];
    const { name, victims, pledged, debt, pardon, round } = entry as Record<string, unknown>;
    if (typeof name !== 'string' || name.length === 0 || name.length > 60) return [];
    return [
      {
        name,
        victims: count(victims),
        pledged: count(pledged),
        debt: count(debt),
        pardon: pardon === true,
        round: count(round),
      },
    ];
  });
}
