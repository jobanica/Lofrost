import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { SalesGroup } from "./params";

// All reports are computed in Postgres (admin-only functions). Money is integer centavos.

const n = (v: unknown) => Number(v ?? 0);

export type Dashboard = {
  date: string;
  orders_to_confirm: number;
  orders_placed_today: number;
  deliveries_due: number;
  deliveries_late: number;
  deliveries_done_today: number;
  collections_due: number;
  collections_left: number;
  collections_left_centavos: number;
  collected_today_centavos: number;
  cash_with_staff_centavos: number;
  staff_with_cash: number;
  gcash_pending: number;
  gcash_pending_centavos: number;
  inactive_partners: number;
  inactive_partner_days: number;
};

export async function getDashboard(): Promise<Dashboard | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("dashboard_today");
  if (error || !data) return null;
  const d = data as Record<string, unknown>;
  const out = { date: String(d.date) } as Dashboard;
  for (const [k, v] of Object.entries(d)) if (k !== "date") (out as Record<string, unknown>)[k] = n(v);
  return out;
}

export type AgingRow = {
  partner_id: string;
  store_name: string;
  barangay: string | null;
  partner_status: "active" | "paused" | "pulled_out";
  collector_name: string | null;
  balance_centavos: number;
  current_centavos: number;
  days_1_7_centavos: number;
  days_8_14_centavos: number;
  days_15_30_centavos: number;
  days_over_30_centavos: number;
  oldest_unpaid_date: string | null;
  pending_gcash_centavos: number;
};

export const AGING_BUCKETS = [
  { key: "current_centavos", label: "Today" },
  { key: "days_1_7_centavos", label: "1–7 days" },
  { key: "days_8_14_centavos", label: "8–14 days" },
  { key: "days_15_30_centavos", label: "15–30 days" },
  { key: "days_over_30_centavos", label: "Over 30 days" },
] as const;

const AGING_MONEY = [
  "balance_centavos",
  "current_centavos",
  "days_1_7_centavos",
  "days_8_14_centavos",
  "days_15_30_centavos",
  "days_over_30_centavos",
  "pending_gcash_centavos",
] as const;

export async function getAging(): Promise<{ rows: AgingRow[]; error?: string }> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("report_receivables_aging");
  if (error) return { rows: [], error: "Could not load unpaid balances." };
  const rows = ((data ?? []) as AgingRow[]).map((r) => {
    const out = { ...r };
    for (const k of AGING_MONEY) out[k] = n(r[k]);
    return out;
  });
  return { rows };
}

export type SalesRow = {
  group_key: string;
  label: string;
  detail: string | null;
  order_count: number;
  qty: number | null;
  sales_centavos: number;
  cost_centavos: number;
  gross_profit_centavos: number;
};

export async function getSales(from: string, to: string, group: SalesGroup): Promise<{ rows: SalesRow[]; error?: string }> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("report_sales", { p_from: from, p_to: to, p_group_by: group });
  if (error) return { rows: [], error: "Could not load sales." };
  const rows = ((data ?? []) as SalesRow[]).map((r) => ({
    ...r,
    order_count: n(r.order_count),
    qty: r.qty === null ? null : n(r.qty),
    sales_centavos: n(r.sales_centavos),
    cost_centavos: n(r.cost_centavos),
    gross_profit_centavos: n(r.gross_profit_centavos),
  }));
  return { rows };
}

export type ConsumptionRow = {
  partner_id: string;
  store_name: string;
  barangay: string | null;
  week_starts: string[];
  weekly_packs: number[];
  this_week_packs: number;
  recent_packs: number;
  previous_packs: number;
  change_pct: number | null;
};

export const CONSUMPTION_WEEKS = 8;

export async function getConsumption(): Promise<{ rows: ConsumptionRow[]; error?: string }> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("report_consumption_trend", { p_weeks: CONSUMPTION_WEEKS });
  if (error) return { rows: [], error: "Could not load premix per week." };
  const rows = ((data ?? []) as ConsumptionRow[]).map((r) => ({
    ...r,
    weekly_packs: r.weekly_packs.map(n),
    this_week_packs: n(r.this_week_packs),
    recent_packs: n(r.recent_packs),
    previous_packs: n(r.previous_packs),
    change_pct: r.change_pct === null ? null : n(r.change_pct),
  }));
  return { rows };
}

export type InactiveRow = {
  partner_id: string;
  store_name: string;
  owner_name: string;
  barangay: string | null;
  mobile: string | null;
  last_order_date: string | null;
  days_without_order: number;
};

export async function getInactive(): Promise<{ rows: InactiveRow[]; error?: string }> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("report_inactive_partners");
  if (error) return { rows: [], error: "Could not load stores." };
  return { rows: ((data ?? []) as InactiveRow[]).map((r) => ({ ...r, days_without_order: n(r.days_without_order) })) };
}

export async function getInactiveDays(): Promise<number> {
  const supabase = await createClient();
  const { data } = await supabase.from("app_settings").select("inactive_partner_days").maybeSingle();
  return n(data?.inactive_partner_days ?? 14);
}

export type CollectorRow = {
  collector_id: string | null;
  collector_name: string | null;
  tasks: number;
  visited: number;
  collected: number;
  partial: number;
  not_collected: number;
  not_visited: number;
  paid_elsewhere: number;
  store_closed: number;
  no_cash: number;
  promised_date: number;
  due_centavos: number;
  collected_centavos: number;
};

export async function getCollectorResults(from: string, to: string): Promise<{ rows: CollectorRow[]; error?: string }> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("report_collection_efficiency", { p_from: from, p_to: to });
  if (error) return { rows: [], error: "Could not load collector results." };
  const rows = ((data ?? []) as CollectorRow[]).map((r) => {
    const out = { ...r } as Record<string, unknown>;
    for (const [k, v] of Object.entries(r)) if (k !== "collector_id" && k !== "collector_name") out[k] = n(v);
    return out as CollectorRow;
  });
  return { rows };
}
