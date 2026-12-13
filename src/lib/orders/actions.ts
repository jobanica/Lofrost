"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import {
  assignRiderSchema,
  cancelOrderSchema,
  firstError,
  formToObject,
  orderStepSchema,
  placeOrderSchema,
  updateOrderItemsSchema,
} from "@/lib/validation";
import { friendlyDbError } from "@/lib/db-errors";
import { sendNotificationsSoon } from "@/lib/notifications/dispatch";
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

// ---------------------------------------------------------------------------------------------
// Admin: move an order along (Phase 5). Each step is one Postgres function.
// ---------------------------------------------------------------------------------------------
const STEP_RPC = { confirm: "confirm_order", pack: "pack_order", dispatch: "dispatch_order" } as const;
const STEP_DONE = {
  confirm: "Order confirmed.",
  pack: "Order marked as packed.",
  dispatch: "Order is out for delivery. Stock has been taken out of the warehouse.",
} as const;

function revalidateOrder(orderId: string) {
  revalidatePath(`/admin/orders/${orderId}`);
  revalidatePath("/admin/orders");
  revalidatePath("/admin/deliveries");
}

export async function orderStepAction(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireRole("admin");
  const parsed = orderStepSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const { order_id, step, idempotency_key } = parsed.data;

  const supabase = await createClient();
  const { error } = await supabase.rpc(STEP_RPC[step], { p_order_id: order_id, p_idempotency_key: idempotency_key });
  if (error) return { error: friendlyDbError(error) };
  revalidateOrder(order_id);
  sendNotificationsSoon(); // the store hears "confirmed" / "on the way"
  return { success: STEP_DONE[step] };
}

export async function assignRiderAction(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireRole("admin");
  const parsed = assignRiderSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const a = parsed.data;

  const supabase = await createClient();
  const { error } = await supabase.rpc("assign_rider", {
    p_order_id: a.order_id,
    p_rider_id: a.rider_id,
    p_delivery_date: a.delivery_date,
    p_idempotency_key: a.idempotency_key,
  });
  if (error) return { error: friendlyDbError(error) };
  revalidateOrder(a.order_id);
  return { success: "Rider and delivery date saved." };
}

export async function updateOrderItemsAction(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireRole("admin");
  const parsed = updateOrderItemsSchema.safeParse(formToObject(formData, ["item_id", "qty"]));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const u = parsed.data;

  const supabase = await createClient();
  const { error } = await supabase.rpc("update_order_items", {
    p_order_id: u.order_id,
    p_items: u.items,
    p_idempotency_key: u.idempotency_key,
  });
  if (error) return { error: friendlyDbError(error) };
  revalidateOrder(u.order_id);
  return { success: "Quantities updated." };
}
