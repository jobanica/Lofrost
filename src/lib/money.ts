// Money is always an integer number of centavos. Format only at the UI edge.

const wholePesoFormatter = new Intl.NumberFormat("en-PH", { maximumFractionDigits: 0 });

/** 123400 -> "₱1,234.00"; -5000 -> "-₱50.00" */
export function formatPeso(centavos: number): string {
  if (!Number.isSafeInteger(centavos)) throw new RangeError("Centavos must be a safe integer");
  const abs = Math.abs(centavos);
  const pesos = Math.floor(abs / 100);
  const cents = abs % 100;
  return `${centavos < 0 ? "-" : ""}₱${wholePesoFormatter.format(pesos)}.${String(cents).padStart(2, "0")}`;
}

/**
 * Parses what a person types ("1,234.5", "₱ 50", "0.75") into centavos without floating point.
 * Returns null for anything that is not a non-negative amount with at most 2 decimals.
 */
export function parsePesoToCentavos(input: string): number | null {
  const cleaned = input.replace(/[₱,\s]/g, "").replace(/^PHP/i, "");
  const match = /^(\d{1,9})(?:\.(\d{0,2}))?$/.exec(cleaned);
  if (!match) return null;
  const whole = Number(match[1]);
  const fraction = Number((match[2] ?? "").padEnd(2, "0"));
  return whole * 100 + fraction;
}

/** 38050 -> "380.50" (for pre-filling an input; no peso sign, no commas). */
export function centavosToInput(centavos: number): string {
  if (!Number.isSafeInteger(centavos) || centavos < 0) throw new RangeError("Invalid centavos");
  return `${Math.floor(centavos / 100)}.${String(centavos % 100).padStart(2, "0")}`;
}

/** A balance for people: 19000 -> "₱190.00"; -11000 -> "₱110.00 advance"; 0 -> "₱0.00". */
export function formatBalance(centavos: number): string {
  return centavos < 0 ? `${formatPeso(-centavos)} advance` : formatPeso(centavos);
}
