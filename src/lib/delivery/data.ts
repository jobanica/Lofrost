import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { OrderStatus } from "@/lib/labels";
export { groupStops } from "./group";

export type StopRow = {
  id: string;
  order_no: string;
  status: OrderStatus;
  total_centavos: number;
  delivery_date: string | null;
  notes: string | null;
  partner_id: string;
  rider_id: string | null;
  partners: {
    store_name: string;
    owner_name: string;
    mobile: string | null;
    address: string | null;
    barangay: string | null;
    latitude: number | null;
    longitude: number | null;
    routes: { name: string } | null;
  } | null;
  order_items: { id: string; product_name: string; unit: string; qty: number; unit_price_centavos: number; line_total_centavos: number }[];
};

const STOP_COLUMNS =
  "id, order_no, status, total_centavos, delivery_date, notes, partner_id, rider_id, " +
  "partners(store_name, owner_name, mobile, address, barangay, latitude, longitude, routes(name)), " +
  "order_items(id, product_name, unit, qty, unit_price_centavos, line_total_centavos)";

/**
 * A rider's deliveries (RLS: only orders assigned to them): everything still to deliver
 * (any date) plus what they delivered today.
 */
export async function getMyStops(today: string): Promise<{ stops: StopRow[]; error?: string }> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("orders")
    .select(STOP_COLUMNS)
    .or(`status.in.(confirmed,packed,out_for_delivery),and(status.eq.delivered,delivery_date.eq.${today})`)
    .order("delivery_date")
    .order("order_no");
  if (error) return { stops: [], error: "Could not load your deliveries." };
  return { stops: (data ?? []) as unknown as StopRow[] };
}

export async function getStop(orderId: string): Promise<StopRow | null> {
  const supabase = await createClient();
  const { data } = await supabase.from("orders").select(STOP_COLUMNS).eq("id", orderId).maybeSingle();
  return (data as unknown as StopRow | null) ?? null;
}

/** Unpaid balance per store the caller may see (derived from the ledger in Postgres). */
export async function getBalances(partnerIds: string[]): Promise<Map<string, { balance: number; pendingGcash: number }>> {
  const out = new Map<string, { balance: number; pendingGcash: number }>();
  if (partnerIds.length === 0) return out;
  const supabase = await createClient();
  const { data } = await supabase.rpc("get_partner_balances");
  for (const r of (data ?? []) as { partner_id: string; balance_centavos: number; pending_gcash_centavos: number }[]) {
    if (partnerIds.includes(r.partner_id)) {
      out.set(r.partner_id, { balance: Number(r.balance_centavos), pendingGcash: Number(r.pending_gcash_centavos) });
    }
  }
  return out;
}

export type DeliveryRow = {
  order_id: string;
  receiver_name: string;
  photo_path: string;
  latitude: number | null;
  longitude: number | null;
  gps_accuracy_m: number | null;
  captured_at: string;
  rider_id: string;
};

export type OrderPaymentRow = {
  id: string;
  receipt_no: string;
  amount_centavos: number;
  method: "cash" | "gcash";
  status: "pending_verification" | "verified" | "rejected";
  gcash_ref_no: string | null;
  paid_at: string;
};

export async function getDeliveryAndPayments(orderId: string): Promise<{ delivery: DeliveryRow | null; payments: OrderPaymentRow[] }> {
  const supabase = await createClient();
  const [{ data: delivery }, { data: payments }] = await Promise.all([
    supabase.from("deliveries").select("*").eq("order_id", orderId).maybeSingle(),
    supabase
      .from("payments")
      .select("id, receipt_no, amount_centavos, method, status, gcash_ref_no, paid_at")
      .eq("order_id", orderId)
      .order("paid_at"),
  ]);
  return { delivery: (delivery as DeliveryRow | null) ?? null, payments: (payments ?? []) as OrderPaymentRow[] };
}
