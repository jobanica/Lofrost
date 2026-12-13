import { describe, expect, it } from "vitest";
import { centavosToInput, formatBalance, formatPeso, parsePesoToCentavos } from "../money";

// Deterministic "random" amounts (no flaky tests): a small LCG.
function amounts(n: number): number[] {
  let seed = 20261213;
  const out = [0, 1, 5, 10, 99, 100, 101, 999, 1000, 99999, 100000, 123456789, 99999999999];
  for (let i = 0; i < n; i++) {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    out.push(seed % 100000000000); // up to ₱999,999,999.99 (what the input accepts)
  }
  return out;
}

describe("money round trips (Phase 10)", () => {
  const values = amounts(5000);

  it("what we show can be typed back exactly", () => {
    for (const c of values) expect(parsePesoToCentavos(formatPeso(c))).toBe(c);
  });

  it("what we pre-fill can be saved exactly", () => {
    for (const c of values) expect(parsePesoToCentavos(centavosToInput(c))).toBe(c);
  });

  it("never produces a fraction of a centavo", () => {
    for (const c of values) {
      const parsed = parsePesoToCentavos(centavosToInput(c));
      expect(Number.isSafeInteger(parsed)).toBe(true);
    }
    // Classic float traps stay exact.
    expect(parsePesoToCentavos("0.1")! + parsePesoToCentavos("0.2")!).toBe(30);
    expect(parsePesoToCentavos("1.005")).toBeNull();
    expect(parsePesoToCentavos("19.99")).toBe(1999);
    expect(parsePesoToCentavos("4.35")).toBe(435);
  });

  it("refuses amounts that are not plain pesos", () => {
    for (const bad of ["-5", "1e3", "Infinity", "NaN", "0x10", "1,23.4.5", "₱", "", "1000000000", "12.345", "  .  "]) {
      expect(parsePesoToCentavos(bad)).toBeNull();
    }
  });

  it("formats negatives and balances", () => {
    expect(formatPeso(-123456)).toBe("-₱1,234.56");
    expect(formatBalance(-11000)).toBe("₱110.00 advance");
    expect(formatBalance(0)).toBe("₱0.00");
    expect(() => centavosToInput(-1)).toThrow();
    expect(() => formatPeso(Number.MAX_SAFE_INTEGER + 2)).toThrow();
  });
});
