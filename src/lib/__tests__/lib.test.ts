import { describe, expect, it } from "vitest";
import { formatPeso, parsePesoToCentavos } from "@/lib/money";
import { formatMobile, normalizeMobile } from "@/lib/phone";
import { derivePassword, isValidPin, syntheticEmail } from "@/lib/auth/credentials";

describe("formatPeso", () => {
  it.each([
    [0, "₱0.00"],
    [5, "₱0.05"],
    [123400, "₱1,234.00"],
    [123456789, "₱1,234,567.89"],
    [-5000, "-₱50.00"],
  ])("%i centavos -> %s", (centavos, expected) => {
    expect(formatPeso(centavos)).toBe(expected);
  });

  it("rejects non-integers", () => {
    expect(() => formatPeso(10.5)).toThrow();
  });
});

describe("parsePesoToCentavos", () => {
  it.each([
    ["1,234.50", 123450],
    ["₱ 50", 5000],
    ["0.75", 75],
    ["12.3", 1230],
    ["100.", 10000],
    ["0.10", 10],
  ])("%s -> %i", (input, expected) => {
    expect(parsePesoToCentavos(input)).toBe(expected);
  });

  it.each(["", "abc", "-5", "1.234", "1e3"])("rejects %s", (input) => {
    expect(parsePesoToCentavos(input)).toBeNull();
  });

  it("has no floating point drift", () => {
    expect(parsePesoToCentavos("0.29")).toBe(29);
    expect(parsePesoToCentavos("1.15")).toBe(115);
  });
});

describe("normalizeMobile", () => {
  it.each([
    "09171234567",
    "9171234567",
    "639171234567",
    "+639171234567",
    "+63 917 123 4567",
    "0917-123-4567",
  ])("accepts %s", (input) => {
    expect(normalizeMobile(input)).toBe("+639171234567");
  });

  it.each(["0917123456", "08171234567", "+15551234567", "hello", "", null])("rejects %s", (input) => {
    expect(normalizeMobile(input)).toBeNull();
  });

  it("formats for display", () => {
    expect(formatMobile("+639171234567")).toBe("0917 123 4567");
  });
});

describe("PIN credentials", () => {
  const pepper = "test-pepper-0123456789abcdef";

  it("validates 6-digit PINs only", () => {
    expect(isValidPin("123456")).toBe(true);
    expect(isValidPin("12345")).toBe(false);
    expect(isValidPin("12345a")).toBe(false);
    expect(isValidPin(123456)).toBe(false);
  });

  it("builds the hidden login email from the mobile", () => {
    expect(syntheticEmail("+639171234567", "users.lofrost.invalid")).toBe("m639171234567@users.lofrost.invalid");
    expect(() => syntheticEmail("09171234567", "x")).toThrow();
  });

  it("derives a stable password that depends on mobile, PIN and pepper", () => {
    const a = derivePassword("+639171234567", "123456", pepper);
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(derivePassword("+639171234567", "123456", pepper)).toBe(a);
    expect(derivePassword("+639171234567", "123457", pepper)).not.toBe(a);
    expect(derivePassword("+639171234568", "123456", pepper)).not.toBe(a);
    expect(derivePassword("+639171234567", "123456", pepper + "x")).not.toBe(a);
  });

  it("refuses a weak pepper", () => {
    expect(() => derivePassword("+639171234567", "123456", "short")).toThrow();
  });
});
