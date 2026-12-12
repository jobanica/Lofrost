"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { adjustStockSchema, firstError, formToObject, stockInSchema } from "@/lib/validation";
import { friendlyDbError } from "@/lib/db-errors";
import type { FormState } from "@/lib/auth/actions";

/** Supplier delivery: header, lines and stock movements are written by one Postgres function. */
export async function recordStockInAction(input: unknown): Promise<{ error: string }> {
  await requireRole("admin");
  const parsed = stockInSchema.safeParse(input);
  if (!parsed.success) return { error: firstError(parsed.error) };
  const s = parsed.data;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("record_stock_in", {
    p_supplier_name: s.supplier_name,
    p_reference_no: s.reference_no,
    p_received_date: s.received_date,
    p_notes: s.notes,
    p_items: s.items.map((i) => ({
      product_id: i.product_id,
      qty: i.qty,
      unit_cost_centavos: i.unit_cost,
      batch_no: i.batch_no,
      expiry_date: i.expiry_date,
    })),
    p_idempotency_key: s.idempotency_key,
  });
  if (error) return { error: friendlyDbError(error) };

  revalidatePath("/admin/inventory", "layout");
  redirect(`/admin/inventory/stock-in/${(data as { stock_in_id: string }).stock_in_id}?saved=1`);
}

export async function adjustStockAction(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireRole("admin");
  const parsed = adjustStockSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const a = parsed.data;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("adjust_stock", {
    p_product_id: a.product_id,
    p_qty_change: a.qty_change,
    p_reason: a.reason,
    p_notes: a.notes,
    p_idempotency_key: a.idempotency_key,
  });
  if (error) return { error: friendlyDbError(error) };

  revalidatePath("/admin/inventory", "layout");
  return { success: `Stock updated. Now ${(data as { balance_after: number }).balance_after} on hand.` };
}
