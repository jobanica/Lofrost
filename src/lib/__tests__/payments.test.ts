import { describe, expect, it } from "vitest";
import { statementPeriod } from "../statement";
import { addDays } from "../dates";
import { formatBalance } from "../money";
import { adminPaymentSchema, rejectGcashSchema, reverseEntrySchema, sendGcashSchema } from "../validation";

const KEY = "f0000000-0000-4000-8000-000000000001";
const STORE = "30000000-0000-4000-8000-000000000002";

describe("statementPeriod", () => {
  it("defaults to this month so far", () => {
    expect(statementPeriod({}, "2026-12-13")).toEqual({ from: "2026-12-01", to: "2026-12-13", period: "this_month" });
  });
  it("last month, also across the new year", () => {
    expect(statementPeriod({ period: "last_month" }, "2026-12-13")).toEqual({ from: "2026-11-01", to: "2026-11-30", period: "last_month" });
    expect(statementPeriod({ period: "last_month" }, "2027-01-05")).toEqual({ from: "2026-12-01", to: "2026-12-31", period: "last_month" });
  });
  it("custom dates, falling back when they are wrong", () => {
    expect(statementPeriod({ period: "custom", from: "2026-10-01", to: "2026-10-15" }, "2026-12-13").period).toBe("custom");
    expect(statementPeriod({ period: "custom", from: "2026-10-15", to: "2026-10-01" }, "2026-12-13").period).toBe("this_month");
    expect(statementPeriod({ period: "custom", from: "2026-02-30", to: "2026-03-01" }, "2026-12-13").period).toBe("this_month");
  });
});

describe("money + dates helpers", () => {
  it("formatBalance shows advance payments", () => {
    expect(formatBalance(19000)).toBe("₱190.00");
    expect(formatBalance(-11000)).toBe("₱110.00 advance");
    expect(formatBalance(0)).toBe("₱0.00");
  });
  it("addDays crosses months and leap days", () => {
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });
});

describe("payment forms", () => {
  it("partner GCash: amount, cleaned reference, screenshot", () => {
    const ok = sendGcashSchema.parse({ amount_centavos: "1,415.50", gcash_ref_no: "1234 5678-90123", proof_photo_path: `${STORE}/a.jpg`, idempotency_key: KEY });
    expect(ok).toMatchObject({ amount_centavos: 141550, gcash_ref_no: "1234567890123" });
    expect(sendGcashSchema.safeParse({ amount_centavos: "0", gcash_ref_no: "1234567", proof_photo_path: "x", idempotency_key: KEY }).success).toBe(false);
    expect(sendGcashSchema.safeParse({ amount_centavos: "100", gcash_ref_no: "12", proof_photo_path: "x", idempotency_key: KEY }).success).toBe(false);
    const noShot = sendGcashSchema.safeParse({ amount_centavos: "100", gcash_ref_no: "1234567", proof_photo_path: "", idempotency_key: KEY });
    expect(noShot.success ? "" : noShot.error.issues[0].message).toBe("Add the GCash screenshot.");
  });
  it("admin payment: cash drops GCash fields, GCash needs a reference", () => {
    const base = { partner_id: STORE, amount_centavos: "300", paid_on: "2026-12-12", idempotency_key: KEY };
    expect(adminPaymentSchema.parse({ ...base, method: "cash", gcash_ref_no: "ABC123", proof_photo_path: "x" })).toMatchObject({
      method: "cash",
      amount_centavos: 30000,
      gcash_ref_no: null,
      proof_photo_path: null,
      notes: null,
    });
    expect(adminPaymentSchema.safeParse({ ...base, method: "gcash", gcash_ref_no: "" }).success).toBe(false);
    expect(adminPaymentSchema.parse({ ...base, method: "gcash", gcash_ref_no: "adm 111-111" }).gcash_ref_no).toBe("ADM111111");
    expect(adminPaymentSchema.safeParse({ ...base, method: "cash", paid_on: "12/12/2026" }).success).toBe(false);
  });
  it("reject and correction need a reason", () => {
    expect(rejectGcashSchema.safeParse({ payment_id: KEY, reason: "  ", idempotency_key: KEY }).success).toBe(false);
    expect(reverseEntrySchema.parse({ entry_id: "12", partner_id: STORE, reason: "Wrong store", idempotency_key: KEY }).entry_id).toBe(12);
    expect(reverseEntrySchema.safeParse({ entry_id: "0", partner_id: STORE, reason: "x", idempotency_key: KEY }).success).toBe(false);
  });
});
