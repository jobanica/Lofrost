// Form validation for admin master data. Inputs are the raw strings from a FormData; outputs are
// DB-ready values (money in centavos, mobile in E.164, nulls for empty optionals).
import { z } from "zod";
import { parsePesoToCentavos } from "./money";
import { normalizeMobile } from "./phone";
import { isIsoDate } from "./dates";
import { ADJUSTMENT_REASON, COLLECTION_FREQUENCY, keysOf, MACHINE_STATUS, PARTNER_STATUS, PAYMENT_PREFERENCE, PRODUCT_CATEGORY } from "./labels";

const emptyToNull = (v: unknown) => (typeof v === "string" && v.trim() === "" ? null : v);

const requiredText = (label: string, max = 200) =>
  z
    .string({ error: `Enter the ${label}.` })
    .trim()
    .min(1, `Enter the ${label}.`)
    .max(max, `The ${label} is too long.`);

const optionalText = (max = 1000) =>
  z.preprocess(emptyToNull, z.string().trim().max(max).nullable().default(null));

const optionalUuid = z.preprocess(emptyToNull, z.uuid().nullable().default(null));

const peso = (label: string) =>
  z.string({ error: `Enter the ${label}.` }).transform((v, ctx) => {
    const c = parsePesoToCentavos(v);
    if (c === null) {
      ctx.addIssue({ code: "custom", message: `Enter the ${label} in pesos, e.g. 380 or 380.50.` });
      return z.NEVER;
    }
    return c;
  });

const isoDate = (label: string) =>
  z.string({ error: `Enter the ${label}.` }).refine(isIsoDate, `Enter a valid ${label}.`);

const wholeNumber = (label: string, min: number, max: number) =>
  z.coerce
    .number({ error: `Enter the ${label}.` })
    .int(`The ${label} must be a whole number.`)
    .min(min, `The ${label} must be at least ${min}.`)
    .max(max, `The ${label} must be at most ${max}.`);

const checkbox = z.preprocess((v) => v === "on" || v === "true", z.boolean());

const coordinate = (label: string, limit: number) =>
  z.preprocess(
    emptyToNull,
    z.coerce
      .number({ error: `Enter a valid ${label}.` })
      .min(-limit, `Enter a valid ${label}.`)
      .max(limit, `Enter a valid ${label}.`)
      .transform((n) => Math.round(n * 1e6) / 1e6)
      .nullable()
      .default(null),
  );

const enumOf = <T extends Record<string, string>>(labels: T, label: string) =>
  z.enum(keysOf(labels) as [Extract<keyof T, string>, ...Extract<keyof T, string>[]], {
    error: `Choose the ${label}.`,
  });

/** Formats the first validation problem as a sentence for the form. */
export function firstError(error: z.ZodError): string {
  return error.issues[0]?.message ?? "Please check the form.";
}

// ---------------------------------------------------------------------------------------------
// Partners
// ---------------------------------------------------------------------------------------------
export const partnerSchema = z
  .object({
    id: z.uuid(),
    store_name: requiredText("store name"),
    owner_name: requiredText("owner's name"),
    mobile: z.preprocess(emptyToNull, z.string().nullable().default(null)).transform((v, ctx) => {
      if (v === null) return null;
      const m = normalizeMobile(v);
      if (!m) {
        ctx.addIssue({ code: "custom", message: "Enter a valid mobile number, e.g. 0917 123 4567." });
        return z.NEVER;
      }
      return m;
    }),
    address: optionalText(500),
    barangay: optionalText(100),
    latitude: coordinate("latitude", 90),
    longitude: coordinate("longitude", 180),
    store_photo_path: optionalText(300),
    status: enumOf(PARTNER_STATUS, "status"),
    payment_preference: enumOf(PAYMENT_PREFERENCE, "payment method"),
    collection_frequency: enumOf(COLLECTION_FREQUENCY, "collection schedule"),
    collection_interval_days: z.preprocess(emptyToNull, z.unknown().nullable().default(null)),
    collection_weekday: z.preprocess(emptyToNull, z.unknown().nullable().default(null)),
    collection_anchor_date: isoDate("collection start date"),
    assigned_collector_id: optionalUuid,
    route_id: optionalUuid,
    profile_id: optionalUuid,
    notes: optionalText(1000),
  })
  .transform((p, ctx) => {
    if ((p.latitude === null) !== (p.longitude === null)) {
      ctx.addIssue({ code: "custom", message: "Enter both latitude and longitude, or leave both empty." });
      return z.NEVER;
    }

    let interval: number | null = null;
    let weekday: number | null = null;
    if (p.collection_frequency === "custom_interval") {
      const parsed = wholeNumber("number of days between collections", 1, 60).safeParse(p.collection_interval_days);
      if (!parsed.success) {
        ctx.addIssue({ code: "custom", message: firstError(parsed.error) });
        return z.NEVER;
      }
      interval = parsed.data;
    }
    if (p.collection_frequency === "weekly") {
      const parsed = wholeNumber("collection day", 1, 7).safeParse(p.collection_weekday);
      if (!parsed.success) {
        ctx.addIssue({ code: "custom", message: "Choose the collection day." });
        return z.NEVER;
      }
      weekday = parsed.data;
    }
    return { ...p, collection_interval_days: interval, collection_weekday: weekday };
  });
export type PartnerInput = z.infer<typeof partnerSchema>;

// ---------------------------------------------------------------------------------------------
// Routes
// ---------------------------------------------------------------------------------------------
export const routeSchema = z.object({
  id: z.uuid(),
  name: requiredText("route name", 100),
  description: optionalText(300),
  is_active: checkbox,
});

// ---------------------------------------------------------------------------------------------
// Products & prices
// ---------------------------------------------------------------------------------------------
export const productSchema = z.object({
  id: z.uuid(),
  name: requiredText("product name"),
  category: enumOf(PRODUCT_CATEGORY, "category"),
  unit: requiredText("unit (pack, box, pc…)", 30),
  selling_price: peso("selling price"),
  cost_price: peso("cost price"),
  photo_path: optionalText(300),
  is_active: checkbox,
  low_stock_threshold: wholeNumber("low-stock alert level", 0, 100000),
  tracks_batches: checkbox,
});

export const specialPriceSchema = z.object({
  partner_id: z.uuid(),
  product_id: z.uuid({ error: "Choose a product." }),
  price: peso("special price"),
});

// ---------------------------------------------------------------------------------------------
// Machines
// ---------------------------------------------------------------------------------------------
export const machineSchema = z.object({
  id: z.uuid(),
  code: requiredText("machine code", 50),
  serial_no: optionalText(100),
  model: requiredText("model", 100),
  purchase_cost: peso("purchase cost"),
  notes: optionalText(1000),
});

export const assignMachineSchema = z.object({
  machine_id: z.uuid(),
  partner_id: z.uuid({ error: "Choose the partner." }),
  start_date: isoDate("start date"),
  notes: optionalText(500),
});

export const pullOutSchema = z.object({
  machine_id: z.uuid(),
  end_date: isoDate("pull-out date"),
  new_status: z.enum(["in_warehouse", "under_repair", "retired"], { error: "Choose where the machine goes." }),
  notes: optionalText(500),
});

export const machineStatusSchema = z.object({
  machine_id: z.uuid(),
  status: enumOf(MACHINE_STATUS, "status").refine((s) => s !== "deployed", "Use Assign to deploy a machine."),
});

export const maintenanceSchema = z.object({
  id: z.uuid(),
  machine_id: z.uuid(),
  log_date: isoDate("date"),
  issue: requiredText("issue", 500),
  action_taken: optionalText(1000).transform((v) => v ?? ""),
  cost: peso("repair cost"),
  photo_paths: z.array(z.string().max(300)).max(6, "Up to 6 photos only."),
});

/** FormData -> plain object; repeated keys listed in `arrays` become arrays. */
export function formToObject(formData: FormData, arrays: string[] = []): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of new Set(formData.keys())) {
    const values = formData.getAll(key).filter((v): v is string => typeof v === "string");
    out[key] = arrays.includes(key) ? values.filter((v) => v !== "") : values[0];
  }
  for (const key of arrays) out[key] ??= [];
  return out;
}


// ---------------------------------------------------------------------------------------------
// Orders (prices are never sent: place_order looks them up)
// ---------------------------------------------------------------------------------------------
export const placeOrderSchema = z.object({
  items: z
    .array(
      z.object({
        product_id: z.uuid("A product in your cart is not valid."),
        qty: z.number().int("Quantity must be a whole number.").min(1, "Quantity must be at least 1.").max(9999, "Quantity is too big."),
      }),
    )
    .min(1, "Your cart is empty.")
    .max(100, "Too many items in one order."),
  notes: z.string().trim().max(500, "The note is too long.").default(""),
  idempotency_key: z.uuid(),
  partner_id: z.uuid().nullable().default(null),
});
export type PlaceOrderInput = z.input<typeof placeOrderSchema>;

export const cancelOrderSchema = z.object({
  order_id: z.uuid(),
  reason: optionalText(500),
  idempotency_key: z.uuid(),
});

// ---------------------------------------------------------------------------------------------
// Inventory
// ---------------------------------------------------------------------------------------------
const stockInLine = z.object({
  product_id: z.uuid("Choose a product on every line."),
  qty: wholeNumber("quantity", 1, 999999),
  unit_cost: peso("cost per unit"),
  batch_no: optionalText(100),
  expiry_date: z.preprocess(emptyToNull, isoDate("expiry date").nullable().default(null)),
});

export const stockInSchema = z.object({
  supplier_name: requiredText("supplier name", 200),
  reference_no: optionalText(100),
  received_date: isoDate("date received"),
  notes: optionalText(1000),
  items: z.array(stockInLine).min(1, "Add at least one product.").max(100, "Too many lines in one delivery."),
  idempotency_key: z.uuid(),
});
export type StockInInput = z.input<typeof stockInSchema>;

export const adjustStockSchema = z
  .object({
    product_id: z.uuid(),
    reason: enumOf(ADJUSTMENT_REASON, "reason"),
    direction: z.enum(["add", "remove"], { error: "Choose add or remove." }),
    qty: wholeNumber("quantity", 1, 999999),
    notes: optionalText(500),
    idempotency_key: z.uuid(),
  })
  .refine((a) => a.reason === "count_correction" || a.direction === "remove", {
    message: "Damaged or expired stock can only be removed.",
  })
  .transform((a) => ({ ...a, qty_change: a.direction === "add" ? a.qty : -a.qty }));

// ---------------------------------------------------------------------------------------------
// Order steps and delivery (Phase 5)
// ---------------------------------------------------------------------------------------------
export const orderStepSchema = z.object({
  order_id: z.uuid(),
  step: z.enum(["confirm", "pack", "dispatch"]),
  idempotency_key: z.uuid(),
});

export const assignRiderSchema = z.object({
  order_id: z.uuid(),
  rider_id: z.uuid("Choose a rider."),
  delivery_date: isoDate("delivery date"),
  idempotency_key: z.uuid(),
});

/** item_id[] and qty[] arrive as parallel lists from the "change quantities" form. */
export const updateOrderItemsSchema = z
  .object({
    order_id: z.uuid(),
    item_id: z.array(z.uuid()).min(1),
    qty: z.array(wholeNumber("quantity", 0, 9999)),
    idempotency_key: z.uuid(),
  })
  .refine((v) => v.item_id.length === v.qty.length, "Please check the quantities.")
  .transform((v) => ({ ...v, items: v.item_id.map((id, i) => ({ order_item_id: id, qty: v.qty[i] })) }));

/** GCash reference as stored: digits/letters only, upper-case. */
export function normalizeGcashRef(value: string): string {
  return value.replace(/[\s-]/g, "").toUpperCase();
}

export const deliverySchema = z
  .object({
    order_id: z.uuid(),
    receiver_name: requiredText("name of the person who received the order", 200),
    photo_path: z.string({ error: "Take a photo of the delivered items." }).min(1, "Take a photo of the delivered items.").max(300),
    latitude: z.number().min(-90).max(90).nullable().default(null),
    longitude: z.number().min(-180).max(180).nullable().default(null),
    gps_accuracy_m: z.number().min(0).max(100000).nullable().default(null),
    captured_at: z.iso.datetime({ offset: true }),
    payment_method: z.enum(["none", "cash", "gcash"], { error: "Choose how the store paid." }),
    amount: z.string().default(""),
    gcash_ref_no: z.string().default(""),
    proof_photo_path: z.string().max(300).default(""),
    idempotency_key: z.uuid(),
  })
  .transform((d, ctx) => {
    let amount: number | null = null;
    if (d.payment_method !== "none") {
      amount = parsePesoToCentavos(d.amount);
      if (amount === null || amount <= 0) {
        ctx.addIssue({ code: "custom", message: "Enter the amount paid, e.g. 500 or 1,415.00." });
        return z.NEVER;
      }
    }
    const ref = normalizeGcashRef(d.gcash_ref_no);
    if (d.payment_method === "gcash") {
      if (!/^[0-9A-Z]{6,30}$/.test(ref)) {
        ctx.addIssue({ code: "custom", message: "Enter the GCash reference number." });
        return z.NEVER;
      }
      if (!d.proof_photo_path) {
        ctx.addIssue({ code: "custom", message: "Add the GCash screenshot." });
        return z.NEVER;
      }
    }
    return {
      ...d,
      payment:
        d.payment_method === "none"
          ? { method: "none" as const }
          : d.payment_method === "cash"
            ? { method: "cash" as const, amount_centavos: amount as number }
            : {
                method: "gcash" as const,
                amount_centavos: amount as number,
                gcash_ref_no: ref,
                proof_photo_path: d.proof_photo_path,
              },
    };
  });
export type DeliveryInput = z.input<typeof deliverySchema>;

// ---------------------------------------------------------------------------------------------
// Payments (Phase 6)
// ---------------------------------------------------------------------------------------------
const gcashRef = z
  .string({ error: "Enter the GCash reference number." })
  .transform(normalizeGcashRef)
  .refine((r) => /^[0-9A-Z]{6,30}$/.test(r), "Enter the GCash reference number (it is on the GCash receipt).");

const positivePeso = (label: string) => peso(label).refine((c) => c > 0, `Enter the ${label}.`);

/** Partner sends a GCash payment from the app. */
export const sendGcashSchema = z.object({
  amount_centavos: positivePeso("amount you sent"),
  gcash_ref_no: gcashRef,
  proof_photo_path: z.string({ error: "Add the GCash screenshot." }).trim().min(1, "Add the GCash screenshot.").max(300),
  idempotency_key: z.uuid(),
});

/** Admin records cash or GCash received at the office. */
export const adminPaymentSchema = z
  .object({
    partner_id: z.uuid({ error: "Choose the store." }),
    method: z.enum(["cash", "gcash"], { error: "Choose cash or GCash." }),
    amount_centavos: positivePeso("amount received"),
    paid_on: isoDate("payment date"),
    gcash_ref_no: z.string().default(""),
    proof_photo_path: z.preprocess(emptyToNull, z.string().max(300).nullable().default(null)),
    notes: optionalText(500),
    idempotency_key: z.uuid(),
  })
  .transform((d, ctx) => {
    if (d.method === "cash") return { ...d, gcash_ref_no: null, proof_photo_path: null };
    const ref = normalizeGcashRef(d.gcash_ref_no);
    if (!/^[0-9A-Z]{6,30}$/.test(ref)) {
      ctx.addIssue({ code: "custom", message: "Enter the GCash reference number." });
      return z.NEVER;
    }
    return { ...d, gcash_ref_no: ref };
  });

export const verifyGcashSchema = z.object({ payment_id: z.uuid(), idempotency_key: z.uuid() });

export const rejectGcashSchema = z.object({
  payment_id: z.uuid(),
  reason: requiredText("reason, so the store knows what to fix", 300),
  idempotency_key: z.uuid(),
});

export const reverseEntrySchema = z.object({
  entry_id: z.coerce.number().int().positive(),
  partner_id: z.uuid(),
  reason: requiredText("reason for the correction", 300),
  idempotency_key: z.uuid(),
});

// ---------------------------------------------------------------------------------------------
// Collections + remittance (Phase 7)
// ---------------------------------------------------------------------------------------------
/** Collector's result for one store. Built by the controlled form, sent as an object. */
export const collectionResultSchema = z
  .object({
    task_id: z.uuid(),
    result: z.enum(["paid", "not_collected", "already_paid"], { error: "Choose what happened." }),
    payment_method: z.enum(["cash", "gcash", ""]).default(""),
    amount: z.string().default(""),
    gcash_ref_no: z.string().default(""),
    proof_photo_path: z.string().max(300).default(""),
    reason: z.enum(["store_closed", "no_cash", "promised_date", ""]).default(""),
    promised_date: z.string().default(""),
    notes: z.string().trim().max(500).default(""),
    captured_at: z.iso.datetime({ offset: true }),
    idempotency_key: z.uuid(),
  })
  .transform((d, ctx) => {
    const base = { task_id: d.task_id, notes: d.notes || null, captured_at: d.captured_at, idempotency_key: d.idempotency_key };
    if (d.result === "already_paid") {
      return { ...base, result: "paid" as const, payment: {}, reason: null, promised_date: null };
    }
    if (d.result === "not_collected") {
      if (!d.reason) {
        ctx.addIssue({ code: "custom", message: "Choose why it was not collected." });
        return z.NEVER;
      }
      if (d.reason === "promised_date" && !isIsoDate(d.promised_date)) {
        ctx.addIssue({ code: "custom", message: "Choose the date the store promised to pay." });
        return z.NEVER;
      }
      return {
        ...base,
        result: "not_collected" as const,
        payment: null,
        reason: d.reason,
        promised_date: d.reason === "promised_date" ? d.promised_date : null,
      };
    }
    if (!d.payment_method) {
      ctx.addIssue({ code: "custom", message: "Choose cash or GCash." });
      return z.NEVER;
    }
    const amount = parsePesoToCentavos(d.amount);
    if (amount === null || amount <= 0) {
      ctx.addIssue({ code: "custom", message: "Enter the amount collected, e.g. 500 or 1,415.00." });
      return z.NEVER;
    }
    if (d.payment_method === "cash") {
      return { ...base, result: "paid" as const, payment: { method: "cash", amount_centavos: amount }, reason: null, promised_date: null };
    }
    const ref = normalizeGcashRef(d.gcash_ref_no);
    if (!/^[0-9A-Z]{6,30}$/.test(ref)) {
      ctx.addIssue({ code: "custom", message: "Enter the GCash reference number." });
      return z.NEVER;
    }
    if (!d.proof_photo_path) {
      ctx.addIssue({ code: "custom", message: "Add the GCash screenshot." });
      return z.NEVER;
    }
    return {
      ...base,
      result: "paid" as const,
      payment: { method: "gcash", amount_centavos: amount, gcash_ref_no: ref, proof_photo_path: d.proof_photo_path },
      reason: null,
      promised_date: null,
    };
  });
export type CollectionResultInput = z.input<typeof collectionResultSchema>;

export const remittanceSchema = z.object({
  staff_id: z.uuid(),
  expected_centavos: z.coerce.number().int().min(0),
  remitted_centavos: peso("cash you counted"),
  notes: optionalText(500),
  idempotency_key: z.uuid(),
});

export const assignCollectorSchema = z.object({
  task_id: z.uuid(),
  collector_id: z.uuid({ error: "Choose a collector." }),
});

// Phase 8: "store not ordering" alert after this many days (app_settings).
export const inactiveDaysSchema = z.object({
  inactive_partner_days: z.coerce
    .number({ error: "Enter the number of days." })
    .int({ error: "Enter whole days." })
    .min(1, { error: "Enter 1 to 365 days." })
    .max(365, { error: "Enter 1 to 365 days." }),
});
