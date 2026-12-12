import { describe, expect, it } from "vitest";
import { adjustStockSchema, stockInSchema } from "../validation";

const key = "11111111-1111-4111-8111-111111111111";
const product = "20000000-0000-4000-8000-000000000001";

describe("stockInSchema", () => {
  const base = { supplier_name: " Davao Dairy ", reference_no: "", received_date: "2026-12-12", notes: "", idempotency_key: key };

  it("turns peso costs into centavos and blanks into null", () => {
    const r = stockInSchema.parse({
      ...base,
      items: [{ product_id: product, qty: "30", unit_cost: "290.50", batch_no: "", expiry_date: "" }],
    });
    expect(r.supplier_name).toBe("Davao Dairy");
    expect(r.reference_no).toBeNull();
    expect(r.items[0]).toEqual({ product_id: product, qty: 30, unit_cost: 29050, batch_no: null, expiry_date: null });
  });

  it("refuses missing product, zero quantity, bad cost, bad expiry and empty deliveries", () => {
    const line = { product_id: product, qty: "1", unit_cost: "1", batch_no: "", expiry_date: "" };
    expect(stockInSchema.safeParse({ ...base, items: [{ ...line, product_id: "" }] }).success).toBe(false);
    expect(stockInSchema.safeParse({ ...base, items: [{ ...line, qty: "0" }] }).success).toBe(false);
    expect(stockInSchema.safeParse({ ...base, items: [{ ...line, unit_cost: "abc" }] }).success).toBe(false);
    expect(stockInSchema.safeParse({ ...base, items: [{ ...line, expiry_date: "2027-02-30" }] }).success).toBe(false);
    expect(stockInSchema.safeParse({ ...base, items: [] }).success).toBe(false);
    expect(stockInSchema.safeParse({ ...base, supplier_name: " ", items: [line] }).success).toBe(false);
  });
});

describe("adjustStockSchema", () => {
  const base = { product_id: product, qty: "3", notes: "", idempotency_key: key };

  it("removing gives a negative change, adding a positive one", () => {
    expect(adjustStockSchema.parse({ ...base, reason: "damaged", direction: "remove" }).qty_change).toBe(-3);
    expect(adjustStockSchema.parse({ ...base, reason: "count_correction", direction: "add" }).qty_change).toBe(3);
  });

  it("damaged or expired cannot add; reason and quantity are required", () => {
    expect(adjustStockSchema.safeParse({ ...base, reason: "expired", direction: "add" }).success).toBe(false);
    expect(adjustStockSchema.safeParse({ ...base, reason: "", direction: "remove" }).success).toBe(false);
    expect(adjustStockSchema.safeParse({ ...base, qty: "0", reason: "damaged", direction: "remove" }).success).toBe(false);
  });
});
