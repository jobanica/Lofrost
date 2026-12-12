"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { deliverySchema, firstError } from "@/lib/validation";
import { friendlyDbError } from "@/lib/db-errors";

/**
 * Rider (or admin, as a fallback) records the delivery: proof + payment. Postgres marks the order
 * Delivered, charges it on the ledger and records any payment, all in one transaction.
 */
export async function completeDeliveryAction(input: unknown): Promise<{ error: string }> {
  const user = await requireRole("staff", "admin");
  const parsed = deliverySchema.safeParse(input);
  if (!parsed.success) return { error: firstError(parsed.error) };
  const d = parsed.data;

  const supabase = await createClient();
  const { error } = await supabase.rpc("complete_delivery", {
    p_order_id: d.order_id,
    p_receiver_name: d.receiver_name,
    p_photo_path: d.photo_path,
    p_latitude: d.latitude,
    p_longitude: d.longitude,
    p_gps_accuracy_m: d.gps_accuracy_m,
    p_captured_at: d.captured_at,
    p_payment: d.payment,
    p_idempotency_key: d.idempotency_key,
  });
  if (error) return { error: friendlyDbError(error) };

  revalidatePath("/staff", "layout");
  revalidatePath("/admin/orders");
  revalidatePath("/admin/deliveries");
  if (user.role === "admin") redirect(`/admin/orders/${d.order_id}?delivered=1`);
  redirect(`/staff/deliveries/${d.order_id}?done=1`);
}
