import "server-only";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { deliverySchema, firstError } from "@/lib/validation";
import { friendlyDbError, isFinalDbError } from "@/lib/db-errors";
import { sendNotificationsSoon } from "@/lib/notifications/dispatch";

/**
 * Records a delivery (proof + payment) in one Postgres transaction. Shared by the form's Server
 * Action and the offline sync endpoint. The idempotency key makes a repeat return the first result.
 */
export async function completeDelivery(input: unknown): Promise<{ ok: true; orderId: string } | { ok: false; error: string; retry?: boolean }> {
  const parsed = deliverySchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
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
  if (error) return { ok: false, retry: !isFinalDbError(error), error: friendlyDbError(error) };
  sendNotificationsSoon(); // "payment received" for cash

  revalidatePath("/staff", "layout");
  revalidatePath("/admin/orders");
  revalidatePath("/admin/deliveries");
  return { ok: true, orderId: d.order_id };
}
