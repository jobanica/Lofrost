import { describe, expect, it } from "vitest";
import { formToObject, machineSchema, maintenanceSchema, partnerSchema, productSchema, specialPriceSchema } from "@/lib/validation";
import { describeSchedule } from "@/lib/schedule";
import { centavosToInput } from "@/lib/money";
import { isIsoDate, isoWeekday, todayPH } from "@/lib/dates";

const ID = "30000000-0000-4000-8000-000000000001";

const partner = (over: Record<string, string> = {}) => ({
  id: ID,
  store_name: "Aling Nena Sari-Sari",
  owner_name: "Nena Dela Cruz",
  mobile: "0917 111 0001",
  address: "",
  barangay: "Bago Aplaya",
  latitude: "",
  longitude: "",
  store_photo_path: "",
  status: "active",
  payment_preference: "cash_on_delivery",
  collection_frequency: "weekly",
  collection_weekday: "6",
  collection_interval_days: "",
  collection_anchor_date: "2026-12-05",
  assigned_collector_id: "",
  route_id: "",
  profile_id: "",
  notes: "",
  ...over,
});

describe("partnerSchema", () => {
  it("turns form strings into DB values", () => {
    const r = partnerSchema.parse(partner({ latitude: "7.0219", longitude: "125.4936" }));
    expect(r.mobile).toBe("+639171110001");
    expect(r.address).toBeNull();
    expect(r.collection_weekday).toBe(6);
    expect(r.collection_interval_days).toBeNull();
    expect(r.latitude).toBe(7.0219);
    expect(r.profile_id).toBeNull();
  });

  it("requires a weekday for weekly collection", () => {
    const r = partnerSchema.safeParse(partner({ collection_weekday: "" }));
    expect(r.success).toBe(false);
  });

  it("drops weekday / interval that do not apply to the chosen schedule", () => {
    const r = partnerSchema.parse(partner({ collection_frequency: "daily", collection_interval_days: "4" }));
    expect(r.collection_weekday).toBeNull();
    expect(r.collection_interval_days).toBeNull();
  });

  it("requires a 1–60 day interval for custom schedules", () => {
    expect(partnerSchema.safeParse(partner({ collection_frequency: "custom_interval", collection_interval_days: "0" })).success).toBe(false);
    expect(partnerSchema.parse(partner({ collection_frequency: "custom_interval", collection_interval_days: "3" })).collection_interval_days).toBe(3);
  });

  it("requires both GPS coordinates or neither", () => {
    expect(partnerSchema.safeParse(partner({ latitude: "7.1" })).success).toBe(false);
    expect(partnerSchema.safeParse(partner({ latitude: "95", longitude: "125" })).success).toBe(false);
  });

  it("rejects a bad mobile and a missing store name", () => {
    expect(partnerSchema.safeParse(partner({ mobile: "12345" })).success).toBe(false);
    expect(partnerSchema.safeParse(partner({ store_name: "  " })).success).toBe(false);
  });
});

describe("productSchema", () => {
  const product = (over: Record<string, string> = {}) => ({
    id: "20000000-0000-4000-8000-000000000001",
    name: "Vanilla Premix 1kg",
    category: "premix",
    unit: "pack",
    selling_price: "380.50",
    cost_price: "290",
    photo_path: "",
    low_stock_threshold: "20",
    ...over,
  });

  it("converts peso inputs to centavos and checkboxes to booleans", () => {
    const r = productSchema.parse({ ...product(), is_active: "on" });
    expect(r.selling_price).toBe(38050);
    expect(r.cost_price).toBe(29000);
    expect(r.is_active).toBe(true);
    expect(r.tracks_batches).toBe(false); // unchecked boxes are not sent
  });

  it("rejects bad prices", () => {
    expect(productSchema.safeParse(product({ selling_price: "-5" })).success).toBe(false);
    expect(productSchema.safeParse(product({ cost_price: "abc" })).success).toBe(false);
    expect(productSchema.safeParse(product({ category: "ice" })).success).toBe(false);
  });
});

describe("other schemas", () => {
  it("special price in centavos", () => {
    const r = specialPriceSchema.parse({ partner_id: ID, product_id: "20000000-0000-4000-8000-000000000001", price: "₱370" });
    expect(r.price).toBe(37000);
  });

  it("machine purchase cost in centavos", () => {
    const r = machineSchema.parse({ id: ID, code: "LF-M004", serial_no: "", model: "Tabletop", purchase_cost: "45,000", notes: "" });
    expect(r.purchase_cost).toBe(4500000);
    expect(r.serial_no).toBeNull();
  });

  it("maintenance photos come as a list", () => {
    const fd = new FormData();
    fd.append("id", ID);
    fd.append("machine_id", ID);
    fd.append("log_date", "2026-12-12");
    fd.append("issue", "Not freezing");
    fd.append("cost", "1500");
    fd.append("photo_paths", "m/a.jpg");
    fd.append("photo_paths", "m/b.jpg");
    const r = maintenanceSchema.parse(formToObject(fd, ["photo_paths"]));
    expect(r.photo_paths).toEqual(["m/a.jpg", "m/b.jpg"]);
    expect(r.cost).toBe(150000);
    expect(r.action_taken).toBe("");
  });
});

describe("schedule & dates", () => {
  const base = { collection_interval_days: null, collection_weekday: null, collection_anchor_date: "2026-12-05" };
  it("describes schedules in plain words", () => {
    expect(describeSchedule({ ...base, collection_frequency: "weekly", collection_weekday: 6 })).toBe("Every Saturday, starting Dec 5, 2026");
    expect(describeSchedule({ ...base, collection_frequency: "daily" })).toBe("Every day, starting Dec 5, 2026");
    expect(describeSchedule({ ...base, collection_frequency: "custom_interval", collection_interval_days: 3 })).toBe(
      "Every 3 days, starting Dec 5, 2026",
    );
  });

  it("uses the Philippine date, not UTC", () => {
    // 17:00 UTC on Dec 12 is already 01:00 Dec 13 in Manila.
    expect(todayPH(new Date("2026-12-12T17:00:00Z"))).toBe("2026-12-13");
    expect(todayPH(new Date("2026-12-12T15:59:00Z"))).toBe("2026-12-12");
  });

  it("validates dates and weekdays", () => {
    expect(isIsoDate("2026-02-30")).toBe(false);
    expect(isIsoDate("2026-12-05")).toBe(true);
    expect(isoWeekday("2026-12-05")).toBe(6);
    expect(isoWeekday("2026-12-06")).toBe(7);
  });

  it("prefills money inputs from centavos", () => {
    expect(centavosToInput(38050)).toBe("380.50");
    expect(centavosToInput(5)).toBe("0.05");
  });
});
