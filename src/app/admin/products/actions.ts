"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { firstError, formToObject, productSchema } from "@/lib/validation";
import { friendlyDbError } from "@/lib/db-errors";
import type { FormState } from "@/lib/auth/actions";

/** Product and its cost price are saved together by admin_save_product (one transaction). */
export async function saveProductAction(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireRole("admin");
  const parsed = productSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const p = parsed.data;

  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_save_product", {
    p_id: p.id,
    p_name: p.name,
    p_category: p.category,
    p_unit: p.unit,
    p_selling_price_centavos: p.selling_price,
    p_cost_price_centavos: p.cost_price,
    p_photo_path: p.photo_path,
    p_is_active: p.is_active,
    p_low_stock_threshold: p.low_stock_threshold,
    p_tracks_batches: p.tracks_batches,
  });
  if (error) return { error: friendlyDbError(error) };

  revalidatePath("/admin/products");
  redirect("/admin/products");
}

export async function setProductActiveAction(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireRole("admin");
  const id = String(formData.get("id") ?? "");
  const active = formData.get("active") === "true";

  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_set_product_active", { p_id: id, p_is_active: active });
  if (error) return { error: friendlyDbError(error) };

  revalidatePath("/admin/products");
  return { success: active ? "Product is now shown to partners." : "Product is now hidden from partners." };
}
