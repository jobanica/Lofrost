"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getCurrentUser, requireRole } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { friendlyDbError } from "@/lib/db-errors";
import type { FormState } from "@/lib/auth/actions";
import { safeAppPath } from "./paths";

/** Opens a notification: marks it read, then goes to what it is about. */
export async function openNotificationAction(formData: FormData): Promise<void> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const id = z.uuid().safeParse(formData.get("id"));
  const supabase = await createClient();
  if (id.success) {
    // RLS: only your own notification can be updated, and only read_at.
    await supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("id", id.data).is("read_at", null);
  }
  revalidatePath("/", "layout");
  redirect(safeAppPath(formData.get("link"), user.role));
}

export async function markAllReadAction(): Promise<void> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const supabase = await createClient();
  await supabase.from("notifications").update({ read_at: new Date().toISOString() }).is("read_at", null);
  revalidatePath("/", "layout");
}

const pushSchema = z.object({
  endpoint: z.url().startsWith("https://").max(1000),
  p256dh: z.string().min(1).max(200),
  auth: z.string().min(1).max(100),
  user_agent: z.string().max(300).nullish(),
});

/** Saves this phone's push address for the logged-in person. */
export async function savePushSubscriptionAction(input: unknown): Promise<{ error?: string }> {
  const user = await getCurrentUser();
  if (!user) return { error: "Please log in again." };
  const parsed = pushSchema.safeParse(input);
  if (!parsed.success) return { error: "This phone gave an invalid notification address." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("save_push_subscription", {
    p_endpoint: parsed.data.endpoint,
    p_p256dh: parsed.data.p256dh,
    p_auth: parsed.data.auth,
    p_user_agent: parsed.data.user_agent ?? null,
  });
  if (error) return { error: friendlyDbError(error) };
  return {};
}

export async function removePushSubscriptionAction(endpoint: unknown): Promise<void> {
  const user = await getCurrentUser();
  if (!user || typeof endpoint !== "string") return;
  const supabase = await createClient();
  await supabase.from("push_subscriptions").delete().eq("endpoint", endpoint);
}

/** Admin: also send store notifications by SMS (console provider in v1). */
export async function setSmsEnabledAction(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireRole("admin");
  const enabled = formData.get("sms_enabled") === "on";
  const supabase = await createClient();
  const { error } = await supabase.from("app_settings").update({ sms_enabled: enabled }).eq("id", true);
  if (error) return { error: friendlyDbError(error) };
  revalidatePath("/admin/notifications");
  return { success: enabled ? "SMS is on." : "SMS is off." };
}
