import "server-only";
import { createClient } from "@/lib/supabase/server";
import { ADJUSTMENT_REASON, type AdjustmentReason, type MovementType, type ProductCategory } from "@/lib/labels";

export type StockLevel = {
  product_id: string;
  name: string;
  category: ProductCategory;
  unit: string;
  is_active: boolean;
  low_stock_threshold: number;
  qty_on_hand: number;
  is_low: boolean;
};

/** Stock on hand per product (sum of the movement log, from the v_stock_levels view). */
export async function getStockLevels(): Promise<{ levels: StockLevel[]; error?: string }> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("v_stock_levels").select("*").order("name");
  if (error) return { levels: [], error: "Could not load stock." };
  return { levels: (data ?? []) as StockLevel[] };
}

export type MovementRow = {
  id: number;
  product_id: string;
  movement_type: MovementType;
  qty_change: number;
  balance_after: number;
  adjustment_reason: AdjustmentReason | null;
  notes: string | null;
  created_at: string;
  products: { name: string; unit: string } | null;
  profiles: { full_name: string } | null;
  orders: { id: string; order_no: string } | null;
  stock_in_items: {
    stock_in_id: string;
    batch_no: string | null;
    stock_ins: { supplier_name: string; reference_no: string | null } | null;
  } | null;
};

const MOVEMENT_COLUMNS =
  "id, product_id, movement_type, qty_change, balance_after, adjustment_reason, notes, created_at, " +
  "products(name, unit), profiles(full_name), orders(id, order_no), " +
  "stock_in_items(stock_in_id, batch_no, stock_ins(supplier_name, reference_no))";

export async function getMovements(opts: {
  productId?: string;
  type?: MovementType;
  limit?: number;
}): Promise<{ movements: MovementRow[]; error?: string }> {
  const supabase = await createClient();
  let q = supabase
    .from("inventory_movements")
    .select(MOVEMENT_COLUMNS)
    .order("id", { ascending: false })
    .limit(opts.limit ?? 200);
  if (opts.productId) q = q.eq("product_id", opts.productId);
  if (opts.type) q = q.eq("movement_type", opts.type);
  const { data, error } = await q;
  if (error) return { movements: [], error: "Could not load the movement log." };
  return { movements: (data ?? []) as unknown as MovementRow[] };
}

/** One line of plain text saying where a movement came from. */
export function describeMovement(m: MovementRow): string {
  switch (m.movement_type) {
    case "stock_in": {
      const s = m.stock_in_items?.stock_ins;
      const parts = [`From ${s?.supplier_name ?? "supplier"}`];
      if (s?.reference_no) parts.push(s.reference_no);
      if (m.stock_in_items?.batch_no) parts.push(`batch ${m.stock_in_items.batch_no}`);
      return parts.join(" · ");
    }
    case "order_out":
      return `Order ${m.orders?.order_no ?? ""} sent out`;
    case "order_return":
      return `Order ${m.orders?.order_no ?? ""} returned`;
    case "adjustment":
      return [m.adjustment_reason ? ADJUSTMENT_REASON[m.adjustment_reason] : "Adjustment", m.notes]
        .filter(Boolean)
        .join(" — ");
  }
}

export type StockInRow = {
  id: string;
  supplier_name: string;
  reference_no: string | null;
  received_date: string;
  notes: string | null;
  created_at: string;
  profiles: { full_name: string } | null;
  stock_in_items: {
    id: string;
    product_id: string;
    qty: number;
    unit_cost_centavos: number;
    batch_no: string | null;
    expiry_date: string | null;
    products: { name: string; unit: string } | null;
  }[];
};

const STOCK_IN_COLUMNS =
  "id, supplier_name, reference_no, received_date, notes, created_at, profiles(full_name), " +
  "stock_in_items(id, product_id, qty, unit_cost_centavos, batch_no, expiry_date, products(name, unit))";

export async function listStockIns(limit = 100): Promise<StockInRow[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("stock_ins")
    .select(STOCK_IN_COLUMNS)
    .order("received_date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(limit);
  return (data ?? []) as unknown as StockInRow[];
}

export async function getStockIn(id: string): Promise<StockInRow | null> {
  const supabase = await createClient();
  const { data } = await supabase.from("stock_ins").select(STOCK_IN_COLUMNS).eq("id", id).maybeSingle();
  return (data as unknown as StockInRow | null) ?? null;
}

export function stockInTotal(s: StockInRow): number {
  return s.stock_in_items.reduce((sum, i) => sum + i.qty * i.unit_cost_centavos, 0);
}

/** Batches received for one product (newest first), for premix expiry checks. */
export async function getBatches(productId: string, limit = 10) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("stock_in_items")
    .select("id, qty, batch_no, expiry_date, stock_ins(received_date, supplier_name)")
    .eq("product_id", productId)
    .order("created_at", { ascending: false })
    .limit(limit);
  return (data ?? []) as unknown as {
    id: string;
    qty: number;
    batch_no: string | null;
    expiry_date: string | null;
    stock_ins: { received_date: string; supplier_name: string } | null;
  }[];
}
