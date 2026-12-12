"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient, createStatelessClient } from "@/lib/supabase/admin";
import { normalizeMobile } from "@/lib/phone";
import { isValidPin } from "@/lib/auth/credentials";
import { authCredentials } from "@/lib/auth/pin";
import { getCurrentUser, HOME_BY_ROLE, type UserRole } from "@/lib/auth/session";

export type FormState = { error?: string; success?: string };

const MSG_WRONG = "Wrong mobile number or PIN.";
const MSG_OFFLINE = "Can't log in right now. Check your internet connection and try again.";

function lockedMessage(lockedUntil: string): string {
  const minutes = Math.max(1, Math.ceil((new Date(lockedUntil).getTime() - Date.now()) / 60000));
  return `Too many wrong PINs. Please try again in ${minutes} minute${minutes === 1 ? "" : "s"}.`;
}

type PinCheck = { ok: true } | { ok: false; error: string };

/**
 * Checks a mobile + PIN against Supabase Auth, enforcing the per-mobile lockout.
 * `signIn` decides which client performs the sign-in (cookie session or throwaway).
 */
async function checkPin(
  mobile: string,
  pin: string,
  signIn: (creds: { email: string; password: string }) => Promise<{ error: { code?: string; status?: number } | null }>,
): Promise<PinCheck> {
  const admin = createAdminClient();
  const { data: lockedUntil, error: lockError } = await admin.rpc("auth_login_locked_until", {
    p_mobile: mobile,
  });
  if (lockError) return { ok: false, error: MSG_OFFLINE };
  if (lockedUntil) return { ok: false, error: lockedMessage(lockedUntil) };

  const { error } = await signIn(authCredentials(mobile, pin));
  if (error) {
    if (error.code === "user_banned") {
      return { ok: false, error: "This account is not active. Please contact LOFROST." };
    }
    const isWrongCredentials =
      error.code === "invalid_credentials" || (!error.code && error.status === 400);
    if (!isWrongCredentials) return { ok: false, error: MSG_OFFLINE };
    const { data: nowLocked } = await admin.rpc("auth_record_login_result", {
      p_mobile: mobile,
      p_success: false,
    });
    return { ok: false, error: nowLocked ? lockedMessage(nowLocked) : MSG_WRONG };
  }

  await admin.rpc("auth_record_login_result", { p_mobile: mobile, p_success: true });
  return { ok: true };
}

export async function loginAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const mobile = normalizeMobile(formData.get("mobile"));
  const pin = formData.get("pin");
  if (!mobile) return { error: "Enter your mobile number, e.g. 0917 123 4567." };
  if (!isValidPin(pin)) return { error: "Your PIN is 6 numbers." };

  const supabase = await createClient();
  const result = await checkPin(mobile, pin, (creds) => supabase.auth.signInWithPassword(creds));
  if (!result.ok) return { error: result.error };

  const { data: claims } = await supabase.auth.getClaims();
  const { data: profile } = await supabase
    .from("profiles")
    .select("role, is_active")
    .eq("id", claims?.claims?.sub ?? "")
    .maybeSingle();
  if (!profile || !profile.is_active) {
    await supabase.auth.signOut();
    return { error: "This account is not active. Please contact LOFROST." };
  }

  redirect(HOME_BY_ROLE[profile.role as UserRole]);
}

export async function logoutAction(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

export async function changePinAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const currentPin = formData.get("current_pin");
  const newPin = formData.get("new_pin");
  const confirmPin = formData.get("confirm_pin");
  if (!isValidPin(currentPin)) return { error: "Enter your current 6-number PIN." };
  if (!isValidPin(newPin)) return { error: "Your new PIN must be 6 numbers." };
  if (newPin !== confirmPin) return { error: "The new PINs do not match." };
  if (newPin === currentPin) return { error: "Choose a PIN different from your current one." };

  // Verify the current PIN with a throwaway client so the user's own session is untouched.
  const stateless = createStatelessClient();
  const check = await checkPin(user.mobile, currentPin, (creds) => stateless.auth.signInWithPassword(creds));
  if (!check.ok) return { error: check.error === MSG_WRONG ? "Your current PIN is wrong." : check.error };
  // End only that temporary session; the user's own session (and other devices) stay logged in.
  await stateless.auth.signOut({ scope: "local" });

  const admin = createAdminClient();
  const { error } = await admin.auth.admin.updateUserById(user.id, {
    password: authCredentials(user.mobile, newPin).password,
  });
  if (error) return { error: "Could not change your PIN. Please try again." };
  return { success: "Your PIN has been changed." };
}
