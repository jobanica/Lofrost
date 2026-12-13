// Plain-English labels for database enums.

export const PARTNER_STATUS = {
  active: "Active",
  paused: "Paused",
  pulled_out: "Pulled out",
} as const;
export type PartnerStatus = keyof typeof PARTNER_STATUS;

export const PAYMENT_PREFERENCE = {
  cash_on_delivery: "Cash on delivery",
  gcash: "GCash",
} as const;
export type PaymentPreference = keyof typeof PAYMENT_PREFERENCE;

export const COLLECTION_FREQUENCY = {
  daily: "Every day",
  every_2_days: "Every 2 days",
  weekly: "Once a week",
  custom_interval: "Every few days (custom)",
} as const;
export type CollectionFrequency = keyof typeof COLLECTION_FREQUENCY;

/** ISO weekday numbers: 1 = Monday … 7 = Sunday. */
export const WEEKDAYS: Record<number, string> = {
  1: "Monday",
  2: "Tuesday",
  3: "Wednesday",
  4: "Thursday",
  5: "Friday",
  6: "Saturday",
  7: "Sunday",
};

export const MACHINE_STATUS = {
  in_warehouse: "In warehouse",
  deployed: "Deployed",
  under_repair: "Under repair",
  retired: "Retired",
} as const;
export type MachineStatus = keyof typeof MACHINE_STATUS;

export const PRODUCT_CATEGORY = {
  premix: "Premix powder",
  cones: "Cones",
  cups: "Cups",
  toppings: "Toppings",
  other_supplies: "Other supplies",
} as const;
export type ProductCategory = keyof typeof PRODUCT_CATEGORY;

export function keysOf<T extends object>(o: T): (keyof T)[] {
  return Object.keys(o) as (keyof T)[];
}

/** Badge colours per status. */
export const PARTNER_STATUS_TONE = { active: "green", paused: "amber", pulled_out: "gray" } as const;
export const MACHINE_STATUS_TONE = { in_warehouse: "blue", deployed: "green", under_repair: "amber", retired: "gray" } as const;

export const ORDER_STATUS = {
  pending: "Pending",
  confirmed: "Confirmed",
  packed: "Packed",
  out_for_delivery: "Out for delivery",
  delivered: "Delivered",
  cancelled: "Cancelled",
} as const;
export type OrderStatus = keyof typeof ORDER_STATUS;
export const ORDER_STATUS_TONE = {
  pending: "amber",
  confirmed: "blue",
  packed: "blue",
  out_for_delivery: "blue",
  delivered: "green",
  cancelled: "gray",
} as const;
/** The normal path of an order, in order. */
export const ORDER_STEPS = ["pending", "confirmed", "packed", "out_for_delivery", "delivered"] as const;

export const MOVEMENT_TYPE = {
  stock_in: "Stock in",
  order_out: "Out for delivery",
  order_return: "Returned",
  adjustment: "Adjustment",
} as const;
export type MovementType = keyof typeof MOVEMENT_TYPE;

export const ADJUSTMENT_REASON = {
  damaged: "Damaged",
  expired: "Expired",
  count_correction: "Count correction",
} as const;
export type AdjustmentReason = keyof typeof ADJUSTMENT_REASON;

export const PAYMENT_STATUS = {
  pending_verification: "Waiting for LOFROST to check",
  verified: "Received",
  rejected: "Rejected",
} as const;
export const PAYMENT_METHOD = { cash: "Cash", gcash: "GCash" } as const;
export const PAYMENT_STATUS_TONE = { pending_verification: "amber", verified: "green", rejected: "red" } as const;
export type PaymentStatus = keyof typeof PAYMENT_STATUS;
export type PaymentMethod = keyof typeof PAYMENT_METHOD;

export const PAYMENT_SOURCE = {
  delivery: "At delivery",
  collection: "Collection",
  partner_upload: "Sent from the app",
  office: "At the LOFROST office",
} as const;
export type PaymentSource = keyof typeof PAYMENT_SOURCE;

export const LEDGER_ENTRY_TYPE = { order_charge: "Order", payment: "Payment", reversal: "Correction" } as const;
export type LedgerEntryType = keyof typeof LEDGER_ENTRY_TYPE;

export const COLLECTION_STATUS = {
  pending: "To visit",
  collected: "Collected",
  partial: "Partial",
  not_collected: "Not collected",
} as const;
export type CollectionStatus = keyof typeof COLLECTION_STATUS;
export const COLLECTION_STATUS_TONE = { pending: "blue", collected: "green", partial: "amber", not_collected: "red" } as const;

export const NOT_COLLECTED_REASON = {
  store_closed: "Store closed",
  no_cash: "No cash",
  promised_date: "Promised to pay on a date",
} as const;
export type NotCollectedReason = keyof typeof NOT_COLLECTED_REASON;
