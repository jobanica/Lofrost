import "server-only";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { collectionResultSchema, firstError } from "@/lib/validation";
import { friendlyDbError, isFinalDbError } from "@/lib/db-errors";
import { sendNotificationsSoon } from "@/lib/notifications/dispatch";

/**
 * Saves what happened at a store (payment or reason) in one Postgres transaction. Shared by the
 * form's Server Action and the offline sync endpoint (same idempotency key → same result).
 */
export async function completeCollection(input: unknown): Promise<{ ok: true; taskId: string } | { ok: false; error: string; retry?: boolean }> {
  const parsed = collectionResultSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const d = parsed.data;

  const supabase = await createClient();
  const { error } = await supabase.rpc("complete_collection_task", {
    p_task_id: d.task_id,
    p_result: d.result,
    p_payment: d.payment,
    p_reason: d.reason,
    p_promised_date: d.promised_date,
    p_notes: d.notes,
    p_captured_at: d.captured_at,
    p_idempotency_key: d.idempotency_key,
  });
  if (error) return { ok: false, retry: !isFinalDbError(error), error: friendlyDbError(error, "This GCash reference number was already used.") };
  sendNotificationsSoon(); // "payment received" for cash

  revalidatePath("/staff", "layout");
  revalidatePath("/admin/collections");
  return { ok: true, taskId: d.task_id };
}
