"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireRole } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { normalizeMobile } from "@/lib/phone";
import { isValidPin } from "@/lib/auth/credentials";
import { authCredentials } from "@/lib/auth/pin";
import type { FormState } from "@/lib/auth/actions";

const BAN_FOREVER = "876000h"; // ~100 years

const createUserSchema = z.object({
  role: z.enum(["admin", "staff", "partner"]),
  full_name: z.string().trim().min(2, "Enter the full name."),
  mobile: z.string().transform((v, ctx) => {
    const m = normalizeMobile(v);
    if (!m) ctx.addIssue({ code: "custom", message: "Enter a valid mobile number, e.g. 0917 123 4567." });
    return m ?? "";
  }),
  pin: z.string().refine(isValidPin, "The first PIN must be 6 numbers."),
});

export async function createUserAction(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireRole("admin");
  const parsed = createUserSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the form." };
  const { role, full_name, mobile, pin } = parsed.data;

  const supabase = await createClient();
  const { data: existing } = await supabase.from("profiles").select("id").eq("mobile", mobile).maybeSingle();
  if (existing) return { error: "This mobile number already has an account." };

  const admin = createAdminClient();
  const { data: created, error: authError } = await admin.auth.admin.createUser({
    ...authCredentials(mobile, pin),
    email_confirm: true,
  });
  if (authError || !created.user) {
    return {
      error: authError?.code === "email_exists"
        ? "This mobile number already has an account."
        : "Could not create the account. Please try again.",
    };
  }

  // Profile is written with the admin's own session so the audit log records who created it.
  const { error: profileError } = await supabase.rpc("admin_create_profile", {
    p_user_id: created.user.id,
    p_role: role,
    p_full_name: full_name,
    p_mobile: mobile,
  });
  if (profileError) {
    await admin.auth.admin.deleteUser(created.user.id);
    return { error: "Could not create the account. Please try again." };
  }

  revalidatePath("/admin/users");
  return { success: `Account created for ${full_name}. Give them their mobile number and PIN.` };
}

export async function resetPinAction(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireRole("admin");
  const userId = String(formData.get("user_id") ?? "");
  const pin = formData.get("pin");
  if (!isValidPin(pin)) return { error: "The new PIN must be 6 numbers." };

  const supabase = await createClient();
  const { data: profile } = await supabase.from("profiles").select("id, mobile, full_name").eq("id", userId).maybeSingle();
  if (!profile) return { error: "User not found." };

  const admin = createAdminClient();
  const { error } = await admin.auth.admin.updateUserById(profile.id, {
    password: authCredentials(profile.mobile, pin).password,
  });
  if (error) return { error: "Could not reset the PIN. Please try again." };
  await admin.rpc("auth_clear_lockout", { p_mobile: profile.mobile });

  return { success: `PIN reset for ${profile.full_name}.` };
}

export async function setUserActiveAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const me = await requireRole("admin");
  const userId = String(formData.get("user_id") ?? "");
  const active = formData.get("active") === "true";
  if (userId === me.id && !active) return { error: "You cannot deactivate your own account." };

  const supabase = await createClient();
  const { data: profile } = await supabase.from("profiles").select("full_name").eq("id", userId).maybeSingle();
  if (!profile) return { error: "User not found." };

  const { error } = await supabase.rpc("admin_update_profile", {
    p_user_id: userId,
    p_full_name: profile.full_name,
    p_is_active: active,
  });
  if (error) return { error: "Could not update the account. Please try again." };

  // Also block/unblock at the Auth level so an old session cannot be refreshed.
  const admin = createAdminClient();
  await admin.auth.admin.updateUserById(userId, { ban_duration: active ? "none" : BAN_FOREVER });

  revalidatePath("/admin/users");
  return { success: active ? `${profile.full_name} can log in again.` : `${profile.full_name} can no longer log in.` };
}
