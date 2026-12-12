"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { cancelOrderSchema, firstError, formToObject, placeOrderSchema } from "@/lib/validation";
import { friendlyDbError } from "@/lib/db-errors";
import type { FormState } from "@/lib/auth/actions";

/**
 * Places an order. Only product ids and quantities are sent; Postgres looks up the prices.
 * The idempotency key makes a repeated tap (or a retry after a lost answer) return the same order.
 */
export async function placeOrderAction(input: unknown): Promise<{ error: string }> {
  const user = await requireRole("partner", "admin");
  const parsed = placeOrderSchema.safeParse(input);
  if (!parsed.success) return { error: firstError(parsed.error) };
  const o = parsed.data;
  if (user.role === "admin" && !o.partner_id) return { error: "Choose a partner." };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("place_order", {
    p_items: o.items.map((i) => ({ product_id: i.product_id, qty: i.qty })),
    p_notes: o.notes || null,
    p_partner_id: user.role === "admin" ? o.partner_id : null,
    p_idempotency_key: o.idempotency_key,
  });
  if (error) return { error: friendlyDbError(error) };

  const orderId = (data as { order_id: string }).order_id;
  if (user.role === "admin") {
    revalidatePath("/admin/orders");
    redirect(`/admin/orders/${orderId}?placed=1`);
  }
  revalidatePath("/partner", "layout");
  redirect(`/partner/orders/${orderId}?placed=1`);
}

/** Cancel while the order is still Pending (partner: own orders only — checked in Postgres). */
export async function cancelOrderAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireRole("partner", "admin");
  const parsed = cancelOrderSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const c = parsed.data;

  const supabase = await createClient();
  const { error } = await supabase.rpc("cancel_order", {
    p_order_id: c.order_id,
    p_reason: c.reason,
    p_idempotency_key: c.idempotency_key,
  });
  if (error) return { error: friendlyDbError(error) };

  revalidatePath(user.role === "admin" ? "/admin/orders" : "/partner", "layout");
  return { success: "Order cancelled." };
}
