"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import {
  adminPaymentSchema,
  firstError,
  formToObject,
  rejectGcashSchema,
  reverseEntrySchema,
  sendGcashSchema,
  verifyGcashSchema,
} from "@/lib/validation";
import { friendlyDbError } from "@/lib/db-errors";
import { sendNotificationsSoon } from "@/lib/notifications/dispatch";
import type { FormState } from "@/lib/auth/actions";

const GCASH_DUPLICATE = "This GCash reference number was already used.";

function revalidatePayments() {
  revalidatePath("/admin", "layout");
  revalidatePath("/partner", "layout");
}

/** Partner: "Pay with GCash" — waits for LOFROST to check before it lowers the balance. */
export async function sendGcashAction(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireRole("partner");
  const parsed = sendGcashSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const d = parsed.data;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("record_payment", {
    p_partner_id: null,
    p_method: "gcash",
    p_amount_centavos: d.amount_centavos,
    p_gcash_ref_no: d.gcash_ref_no,
    p_proof_photo_path: d.proof_photo_path,
    p_paid_on: null,
    p_notes: null,
    p_idempotency_key: d.idempotency_key,
  });
  if (error) return { error: friendlyDbError(error, GCASH_DUPLICATE) };

  revalidatePayments();
  redirect(`/partner/payments/${(data as { payment_id: string }).payment_id}?sent=1`);
}

/** Admin: cash or GCash received at the office. Counts at once. */
export async function recordPaymentAction(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireRole("admin");
  const parsed = adminPaymentSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const d = parsed.data;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("record_payment", {
    p_partner_id: d.partner_id,
    p_method: d.method,
    p_amount_centavos: d.amount_centavos,
    p_gcash_ref_no: d.gcash_ref_no,
    p_proof_photo_path: d.proof_photo_path,
    p_paid_on: d.paid_on,
    p_notes: d.notes,
    p_idempotency_key: d.idempotency_key,
  });
  if (error) return { error: friendlyDbError(error, GCASH_DUPLICATE) };
  sendNotificationsSoon(); // "payment received"

  revalidatePayments();
  redirect(`/admin/payments/${(data as { payment_id: string }).payment_id}?saved=1`);
}

export async function verifyGcashAction(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireRole("admin");
  const parsed = verifyGcashSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const d = parsed.data;

  const supabase = await createClient();
  const { error } = await supabase.rpc("verify_gcash_payment", {
    p_payment_id: d.payment_id,
    p_idempotency_key: d.idempotency_key,
  });
  if (error) return { error: friendlyDbError(error) };
  sendNotificationsSoon(); // "payment received"

  revalidatePayments();
  redirect(`/admin/payments/${d.payment_id}?checked=verified`);
}

export async function rejectGcashAction(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireRole("admin");
  const parsed = rejectGcashSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const d = parsed.data;

  const supabase = await createClient();
  const { error } = await supabase.rpc("reject_gcash_payment", {
    p_payment_id: d.payment_id,
    p_reason: d.reason,
    p_idempotency_key: d.idempotency_key,
  });
  if (error) return { error: friendlyDbError(error) };

  revalidatePayments();
  redirect(`/admin/payments/${d.payment_id}?checked=rejected`);
}

/** Admin: cancel a wrong ledger entry with an equal and opposite correction (Q3). */
export async function reverseEntryAction(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireRole("admin");
  const raw = formToObject(formData);
  const parsed = reverseEntrySchema.safeParse(raw);
  if (!parsed.success) return { error: firstError(parsed.error) };
  const d = parsed.data;

  const supabase = await createClient();
  const { error } = await supabase.rpc("reverse_ledger_entry", {
    p_entry_id: d.entry_id,
    p_reason: d.reason,
    p_idempotency_key: d.idempotency_key,
  });
  if (error) return { error: friendlyDbError(error) };

  revalidatePayments();
  // Back to the same statement period, which now shows the correction.
  const back = new URLSearchParams({ corrected: "1" });
  for (const key of ["period", "from", "to"]) {
    if (typeof raw[key] === "string" && raw[key]) back.set(key, raw[key] as string);
  }
  redirect(`/admin/partners/${d.partner_id}/statement?${back.toString()}`);
}
