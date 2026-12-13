"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { assignCollectorSchema, firstError, formToObject, remittanceSchema } from "@/lib/validation";
import { friendlyDbError } from "@/lib/db-errors";
import { completeCollection } from "./complete";
import { todayPH } from "@/lib/dates";
import type { FormState } from "@/lib/auth/actions";

/** Collector saves what happened at a store (payment or reason). One transaction in Postgres. */
export async function completeCollectionAction(input: unknown): Promise<{ error: string }> {
  await requireRole("staff");
  const result = await completeCollection(input);
  if (!result.ok) return { error: result.error };
  redirect(`/staff/collections/${result.taskId}?done=1`);
}

/** Admin: make today's list now (the 6:00 AM job does this too; running it again is safe). */
export async function generateTodayAction(): Promise<FormState> {
  await requireRole("admin");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("generate_collection_tasks", { p_date: todayPH() });
  if (error) return { error: friendlyDbError(error) };
  revalidatePath("/admin/collections");
  const n = Number(data ?? 0);
  return { success: n === 0 ? "The list is up to date. No new stores to visit." : `${n} new ${n === 1 ? "store" : "stores"} added to today's list.` };
}

export async function assignCollectorAction(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireRole("admin");
  const parsed = assignCollectorSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const supabase = await createClient();
  const { error } = await supabase
    .from("collection_tasks")
    .update({ collector_id: parsed.data.collector_id })
    .eq("id", parsed.data.task_id)
    .eq("status", "pending");
  if (error) return { error: friendlyDbError(error) };
  revalidatePath("/admin/collections");
  return { success: "Collector assigned." };
}

/** Admin counts the cash a rider / collector hands over. */
export async function recordRemittanceAction(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireRole("admin");
  const parsed = remittanceSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const d = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("record_remittance", {
    p_staff_id: d.staff_id,
    p_expected_centavos: d.expected_centavos,
    p_remitted_centavos: d.remitted_centavos,
    p_notes: d.notes,
    p_idempotency_key: d.idempotency_key,
  });
  if (error) return { error: friendlyDbError(error) };
  revalidatePath("/admin", "layout");
  revalidatePath("/staff", "layout");
  redirect(`/admin/remittances?saved=${(data as { remittance_id: string }).remittance_id}`);
}
