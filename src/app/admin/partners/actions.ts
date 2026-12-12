"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { firstError, formToObject, partnerSchema, specialPriceSchema } from "@/lib/validation";
import { friendlyDbError, isRepeatedInsert } from "@/lib/db-errors";
import type { FormState } from "@/lib/auth/actions";

/** Creates (mode=create) or updates a partner. The form carries the id, so a double tap is harmless. */
export async function savePartnerAction(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireRole("admin");
  const parsed = partnerSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const { id, ...row } = parsed.data;

  const supabase = await createClient();
  if (formData.get("mode") === "create") {
    const { error } = await supabase.from("partners").insert({ id, ...row });
    if (error && !isRepeatedInsert(error, "partners")) {
      return { error: friendlyDbError(error, "That login is already linked to another store.") };
    }
  } else {
    const { error } = await supabase.from("partners").update(row).eq("id", id);
    if (error) return { error: friendlyDbError(error, "That login is already linked to another store.") };
  }

  revalidatePath("/admin/partners");
  redirect(`/admin/partners/${id}`);
}

export async function saveSpecialPriceAction(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireRole("admin");
  const parsed = specialPriceSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const { partner_id, product_id, price } = parsed.data;

  const supabase = await createClient();
  const { error } = await supabase
    .from("partner_prices")
    .upsert({ partner_id, product_id, price_centavos: price }, { onConflict: "partner_id,product_id" });
  if (error) return { error: friendlyDbError(error) };

  revalidatePath(`/admin/partners/${partner_id}`);
  return { success: "Special price saved." };
}

export async function removeSpecialPriceAction(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireRole("admin");
  const partnerId = String(formData.get("partner_id") ?? "");
  const productId = String(formData.get("product_id") ?? "");

  const supabase = await createClient();
  const { error } = await supabase
    .from("partner_prices")
    .delete()
    .eq("partner_id", partnerId)
    .eq("product_id", productId);
  if (error) return { error: friendlyDbError(error) };

  revalidatePath(`/admin/partners/${partnerId}`);
  return { success: "Special price removed. The normal price applies again." };
}
