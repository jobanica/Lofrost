"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { firstError, formToObject, inactiveDaysSchema } from "@/lib/validation";
import { friendlyDbError } from "@/lib/db-errors";
import type { FormState } from "@/lib/auth/actions";

/** Admin: after how many days without an order a store shows as "not ordering". */
export async function saveInactiveDaysAction(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireRole("admin");
  const parsed = inactiveDaysSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const supabase = await createClient();
  const { error } = await supabase
    .from("app_settings")
    .update({ inactive_partner_days: parsed.data.inactive_partner_days })
    .eq("id", true);
  if (error) return { error: friendlyDbError(error) };
  revalidatePath("/admin", "layout");
  return { success: `Saved. Stores with no order for ${parsed.data.inactive_partner_days} days are listed.` };
}
