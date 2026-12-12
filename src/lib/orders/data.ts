import "server-only";
import { createClient } from "@/lib/supabase/server";
import { productPhotoUrl } from "@/lib/storage";
import type { Cart, CatalogItem } from "@/lib/cart";
import type { OrderStatus } from "@/lib/labels";
import { friendlyDbError } from "@/lib/db-errors";

/** Active products with the price this partner pays (special price first), from Postgres. */
export async function getCatalog(partnerId: string | null = null): Promise<{ items: CatalogItem[]; error?: string }> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_order_catalog", { p_partner_id: partnerId });
  if (error) return { items: [], error: friendlyDbError(error) };
  const items = (data ?? []).map(
    (r: {
      product_id: string;
      name: string;
      category: string;
      unit: string;
      photo_path: string | null;
      price_centavos: number;
      regular_price_centavos: number;
      is_special_price: boolean;
    }): CatalogItem => ({
      productId: r.product_id,
      name: r.name,
      category: r.category,
      unit: r.unit,
      photoUrl: productPhotoUrl(r.photo_path),
      priceCentavos: Number(r.price_centavos),
      regularPriceCentavos: Number(r.regular_price_centavos),
      isSpecialPrice: r.is_special_price,
    }),
  );
  return { items };
}

export type MyStore = { id: string; store_name: string; status: "active" | "paused" | "pulled_out" };

/** The store linked to the logged-in partner (RLS returns only their own), or null. */
export async function getMyStore(): Promise<MyStore | null> {
  const supabase = await createClient();
  const { data } = await supabase.from("partners").select("id, store_name, status").maybeSingle();
  return (data as MyStore | null) ?? null;
}

export async function getBalance(partnerId: string): Promise<number> {
  const supabase = await createClient();
  const { data } = await supabase.rpc("get_partner_balances", { p_partner_id: partnerId });
  return Number(data?.[0]?.balance_centavos ?? 0);
}

export type OrderItemRow = {
  id: string;
  product_id: string;
  product_name: string;
  unit: string;
  qty: number;
  unit_price_centavos: number;
  line_total_centavos: number;
};

export type OrderRow = {
  id: string;
  order_no: string;
  partner_id: string;
  status: OrderStatus;
  source: "partner_app" | "admin_encoded";
  total_centavos: number;
  notes: string | null;
  created_at: string;
  confirmed_at: string | null;
  packed_at: string | null;
  out_for_delivery_at: string | null;
  delivered_at: string | null;
  cancelled_at: string | null;
  cancel_reason: string | null;
  delivery_date: string | null;
  rider_id: string | null;
  partners: { store_name: string } | null;
  order_items: OrderItemRow[];
};

const ORDER_COLUMNS =
  "id, order_no, partner_id, status, source, total_centavos, notes, created_at, confirmed_at, packed_at, " +
  "out_for_delivery_at, delivered_at, cancelled_at, cancel_reason, delivery_date, rider_id, partners(store_name), " +
  "order_items(id, product_id, product_name, unit, qty, unit_price_centavos, line_total_centavos)";

export async function getOrder(id: string): Promise<OrderRow | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("orders")
    .select(ORDER_COLUMNS)
    .eq("id", id)
    .order("product_name", { referencedTable: "order_items" })
    .maybeSingle();
  return (data as unknown as OrderRow | null) ?? null;
}

export async function listOrders(opts: {
  partnerId?: string;
  status?: OrderStatus;
  limit?: number;
}): Promise<{ orders: OrderRow[]; error?: string }> {
  const supabase = await createClient();
  let q = supabase
    .from("orders")
    .select(ORDER_COLUMNS)
    .order("created_at", { ascending: false })
    .limit(opts.limit ?? 50);
  if (opts.partnerId) q = q.eq("partner_id", opts.partnerId);
  if (opts.status) q = q.eq("status", opts.status);
  const { data, error } = await q;
  if (error) return { orders: [], error: friendlyDbError(error) };
  return { orders: (data ?? []) as unknown as OrderRow[] };
}

/**
 * "Order again": the items of the store's last order that was not cancelled, matched against
 * today's catalog. Products that are no longer sold are left out (and named).
 */
export async function getLastOrderCart(
  partnerId: string,
  catalog: CatalogItem[],
): Promise<{ orderNo: string; cart: Cart; unavailable: string[] } | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("orders")
    .select("order_no, order_items(product_id, product_name, qty)")
    .eq("partner_id", partnerId)
    .neq("status", "cancelled")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!data) return null;
  const available = new Set(catalog.map((c) => c.productId));
  const cart: Cart = {};
  const unavailable: string[] = [];
  for (const item of (data.order_items ?? []) as { product_id: string; product_name: string; qty: number }[]) {
    if (available.has(item.product_id)) cart[item.product_id] = item.qty;
    else unavailable.push(item.product_name);
  }
  return { orderNo: data.order_no as string, cart, unavailable };
}
