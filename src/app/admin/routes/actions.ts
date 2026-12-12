"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { firstError, formToObject, routeSchema } from "@/lib/validation";
import { friendlyDbError, isRepeatedInsert } from "@/lib/db-errors";
import type { FormState } from "@/lib/auth/actions";

export async function saveRouteAction(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireRole("admin");
  const parsed = routeSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const { id, ...row } = parsed.data;

  const supabase = await createClient();
  const { error } =
    formData.get("mode") === "create"
      ? await supabase.from("routes").insert({ id, ...row })
      : await supabase.from("routes").update(row).eq("id", id);
  if (error && !isRepeatedInsert(error, "routes")) {
    return { error: friendlyDbError(error, "There is already a route with that name.") };
  }

  revalidatePath("/admin/routes");
  return { success: "Route saved." };
}
