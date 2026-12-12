import { describe, expect, it } from "vitest";
import { deliverySchema, normalizeGcashRef, updateOrderItemsSchema } from "../validation";
import { groupStops } from "../delivery/group";

const key = "11111111-1111-4111-8111-111111111111";
const order = "22222222-2222-4222-8222-222222222222";
const base = {
  order_id: order,
  receiver_name: " Jun Reyes ",
  photo_path: `${order}/p.jpg`,
  latitude: 7.1,
  longitude: 125.6,
  gps_accuracy_m: 8,
  captured_at: "2026-12-12T03:00:00.000Z",
  idempotency_key: key,
};

describe("deliverySchema", () => {
  it("unpaid sends no amount", () => {
    const r = deliverySchema.parse({ ...base, payment_method: "none", amount: "1,415.00" });
    expect(r.payment).toEqual({ method: "none" });
    expect(r.receiver_name).toBe("Jun Reyes");
  });

  it("cash amount becomes centavos", () => {
    expect(deliverySchema.parse({ ...base, payment_method: "cash", amount: "1,000.50" }).payment).toEqual({
      method: "cash",
      amount_centavos: 100050,
    });
  });

  it("GCash needs a reference and a screenshot; the reference is cleaned", () => {
    expect(deliverySchema.safeParse({ ...base, payment_method: "gcash", amount: "225", gcash_ref_no: "" }).success).toBe(false);
    expect(
      deliverySchema.safeParse({ ...base, payment_method: "gcash", amount: "225", gcash_ref_no: "1234567890123" }).success,
    ).toBe(false);
    const r = deliverySchema.parse({
      ...base,
      payment_method: "gcash",
      amount: "225",
      gcash_ref_no: "1234 5678-90123",
      proof_photo_path: "p/g.jpg",
    });
    expect(r.payment).toEqual({ method: "gcash", amount_centavos: 22500, gcash_ref_no: "1234567890123", proof_photo_path: "p/g.jpg" });
  });

  it("refuses zero cash, a missing photo or receiver, and no payment choice", () => {
    expect(deliverySchema.safeParse({ ...base, payment_method: "cash", amount: "0" }).success).toBe(false);
    expect(deliverySchema.safeParse({ ...base, payment_method: "none", photo_path: "" }).success).toBe(false);
    expect(deliverySchema.safeParse({ ...base, payment_method: "none", receiver_name: " " }).success).toBe(false);
    expect(deliverySchema.safeParse({ ...base }).success).toBe(false);
  });

  it("normalizes GCash refs", () => {
    expect(normalizeGcashRef(" 12ab-34 56 ")).toBe("12AB3456");
  });
});

describe("updateOrderItemsSchema", () => {
  it("pairs item ids with quantities; 0 is allowed (remove)", () => {
    const r = updateOrderItemsSchema.parse({ order_id: order, item_id: [key, order], qty: ["3", "0"], idempotency_key: key });
    expect(r.items).toEqual([
      { order_item_id: key, qty: 3 },
      { order_item_id: order, qty: 0 },
    ]);
  });
  it("refuses negative quantities", () => {
    expect(updateOrderItemsSchema.safeParse({ order_id: order, item_id: [key], qty: ["-1"], idempotency_key: key }).success).toBe(false);
  });
});

describe("groupStops", () => {
  const stop = (route: string | null, barangay: string | null, id: string) => ({
    id,
    partners: { barangay, routes: route ? { name: route } : null },
  });
  it("groups by route then barangay, sorted", () => {
    const g = groupStops([stop("Toril", "Bago", "1"), stop("Buhangin", "Cabantian", "2"), stop("Toril", "Agdao", "3"), stop("Toril", "Bago", "4")]);
    expect(g.map((r) => r.route)).toEqual(["Buhangin", "Toril"]);
    expect(g[1].barangays.map((b) => [b.barangay, b.stops.map((s) => s.id)])).toEqual([
      ["Agdao", ["3"]],
      ["Bago", ["1", "4"]],
    ]);
  });
});
