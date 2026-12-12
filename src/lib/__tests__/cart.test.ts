import { describe, expect, it } from "vitest";
import { cartCount, cartLines, cartTotal, clampQty, keepAvailable, setQty, type CatalogItem } from "../cart";
import { placeOrderSchema } from "../validation";
import { newId } from "../ids";
import { formatDateTime } from "../dates";

const item = (productId: string, priceCentavos: number): CatalogItem => ({
  productId,
  name: productId,
  category: "premix",
  unit: "pack",
  photoUrl: null,
  priceCentavos,
  regularPriceCentavos: priceCentavos,
  isSpecialPrice: false,
});
const catalog = [item("a", 37000), item("b", 22500)];

describe("cart", () => {
  it("adds, changes and removes quantities", () => {
    let cart = setQty({}, "a", 2);
    cart = setQty(cart, "b", 3);
    expect(cart).toEqual({ a: 2, b: 3 });
    cart = setQty(cart, "a", 0);
    expect(cart).toEqual({ b: 3 });
  });

  it("keeps quantities whole and within 0..9999", () => {
    expect(clampQty(-1)).toBe(0);
    expect(clampQty(2.7)).toBe(2);
    expect(clampQty(123456)).toBe(9999);
    expect(clampQty(Number.NaN)).toBe(0);
  });

  it("totals in integer centavos", () => {
    const cart = { a: 2, b: 3 };
    expect(cartTotal(cart, catalog)).toBe(141500); // 2 × ₱370 + 3 × ₱225
    expect(cartCount(cart)).toBe(5);
    expect(cartLines(cart, catalog).map((l) => l.lineTotalCentavos)).toEqual([74000, 67500]);
  });

  it("drops products that are no longer sold and bad quantities", () => {
    expect(keepAvailable({ a: 1, gone: 4, b: -2 }, catalog)).toEqual({ a: 1 });
  });
});

describe("placeOrderSchema", () => {
  const key = "11111111-1111-4111-8111-111111111111";
  const product = "20000000-0000-4000-8000-000000000001";

  it("accepts ids and quantities only (prices are stripped)", () => {
    const r = placeOrderSchema.parse({
      items: [{ product_id: product, qty: 2, unit_price_centavos: 1 }],
      notes: "  after lunch ",
      idempotency_key: key,
    });
    expect(r.items).toEqual([{ product_id: product, qty: 2 }]);
    expect(r.notes).toBe("after lunch");
    expect(r.partner_id).toBeNull();
  });

  it("refuses an empty cart, zero or fractional quantities", () => {
    expect(placeOrderSchema.safeParse({ items: [], idempotency_key: key }).success).toBe(false);
    expect(placeOrderSchema.safeParse({ items: [{ product_id: product, qty: 0 }], idempotency_key: key }).success).toBe(false);
    expect(placeOrderSchema.safeParse({ items: [{ product_id: product, qty: 1.5 }], idempotency_key: key }).success).toBe(false);
  });

  it("requires an idempotency key", () => {
    expect(placeOrderSchema.safeParse({ items: [{ product_id: product, qty: 1 }] }).success).toBe(false);
  });
});

describe("newId / formatDateTime", () => {
  it("makes v4 UUIDs", () => {
    expect(newId()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(newId()).not.toBe(newId());
  });

  it("shows times in Philippine time", () => {
    // 16:30 UTC = 00:30 the next day in Manila.
    expect(formatDateTime("2026-12-12T16:30:00Z")).toMatch(/Dec 13, 2026.*12:30/);
  });
});
