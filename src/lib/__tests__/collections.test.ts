import { describe, expect, it } from "vitest";
import { collectionResultSchema, remittanceSchema } from "../validation";

const KEY = "f0000000-0000-4000-8000-000000000001";
const TASK = "50000000-0000-4000-8000-000000000001";
const base = { task_id: TASK, captured_at: "2026-12-13T02:00:00.000Z", idempotency_key: KEY };
const msg = (r: ReturnType<typeof collectionResultSchema.safeParse>) => (r.success ? "" : r.error.issues[0].message);

describe("collector result", () => {
  it("cash payment", () => {
    expect(collectionResultSchema.parse({ ...base, result: "paid", payment_method: "cash", amount: "200" })).toMatchObject({
      result: "paid",
      payment: { method: "cash", amount_centavos: 20000 },
      reason: null,
      promised_date: null,
      notes: null,
    });
  });
  it("payment needs a method and an amount", () => {
    expect(msg(collectionResultSchema.safeParse({ ...base, result: "paid", amount: "200" }))).toBe("Choose cash or GCash.");
    expect(msg(collectionResultSchema.safeParse({ ...base, result: "paid", payment_method: "cash", amount: "0" }))).toMatch(/Enter the amount/);
  });
  it("GCash needs reference + screenshot; reference cleaned", () => {
    const g = { ...base, result: "paid", payment_method: "gcash", amount: "380" };
    expect(msg(collectionResultSchema.safeParse({ ...g, gcash_ref_no: "12" }))).toBe("Enter the GCash reference number.");
    expect(msg(collectionResultSchema.safeParse({ ...g, gcash_ref_no: "1234 567" }))).toBe("Add the GCash screenshot.");
    expect(collectionResultSchema.parse({ ...g, gcash_ref_no: "1234-567", proof_photo_path: "p/x.jpg" }).payment).toMatchObject({
      method: "gcash",
      gcash_ref_no: "1234567",
    });
  });
  it("not collected needs a reason; promised date needs a date", () => {
    expect(msg(collectionResultSchema.safeParse({ ...base, result: "not_collected" }))).toBe("Choose why it was not collected.");
    expect(msg(collectionResultSchema.safeParse({ ...base, result: "not_collected", reason: "promised_date" }))).toBe(
      "Choose the date the store promised to pay.",
    );
    expect(
      collectionResultSchema.parse({ ...base, result: "not_collected", reason: "promised_date", promised_date: "2026-12-16", amount: "500" }),
    ).toMatchObject({ result: "not_collected", payment: null, reason: "promised_date", promised_date: "2026-12-16" });
    expect(collectionResultSchema.parse({ ...base, result: "not_collected", reason: "no_cash", promised_date: "2026-12-16" }).promised_date).toBeNull();
  });
  it("already paid closes without a payment", () => {
    expect(collectionResultSchema.parse({ ...base, result: "already_paid" })).toMatchObject({ result: "paid", payment: {} });
  });
});

describe("remittance", () => {
  it("counted cash in centavos", () => {
    const r = remittanceSchema.parse({ staff_id: TASK, expected_centavos: "20000", remitted_centavos: "190", idempotency_key: KEY });
    expect(r).toMatchObject({ expected_centavos: 20000, remitted_centavos: 19000, notes: null });
    expect(remittanceSchema.safeParse({ staff_id: TASK, expected_centavos: "20000", remitted_centavos: "abc", idempotency_key: KEY }).success).toBe(false);
  });
});
