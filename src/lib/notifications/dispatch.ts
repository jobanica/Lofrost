import "server-only";
import { after } from "next/server";
import webpush from "web-push";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSmsProvider, smsText } from "./sms";

type Outgoing = {
  id: string;
  title: string;
  body: string;
  link: string | null;
  sms_to: string | null;
  subscriptions: { endpoint: string; p256dh: string; auth: string }[];
};

/** Web push needs VAPID keys (see .env.example). Without them only in-app + SMS work. */
function vapid() {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey) return null;
  return { publicKey, privateKey, subject: process.env.VAPID_SUBJECT || "mailto:notifications@lofrost.invalid" };
}

/**
 * Sends store notifications that are waiting (web push to each of the store's phones, and SMS
 * when switched on). Postgres hands each notification out once (claim_outgoing_notifications),
 * so running this twice at the same time never sends twice. Uses the server-only secret key:
 * it reads other people's push addresses, which no logged-in user may do.
 */
export async function dispatchOutgoing(): Promise<{ notifications: number; pushes: number; sms: number }> {
  const keys = vapid();
  const sms = getSmsProvider();
  const db = createAdminClient();
  const totals = { notifications: 0, pushes: 0, sms: 0 };

  for (let round = 0; round < 10; round++) {
    const { data, error } = await db.rpc("claim_outgoing_notifications", { p_limit: 50 });
    if (error) throw new Error(`claim_outgoing_notifications: ${error.message}`);
    const batch = (data ?? []) as Outgoing[];
    totals.notifications += batch.length;

    await Promise.all(
      batch.map(async (n) => {
        if (keys) {
          const payload = JSON.stringify({ title: n.title, body: n.body, url: n.link ?? "/", tag: n.id });
          for (const s of n.subscriptions) {
            try {
              await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, {
                vapidDetails: keys,
                TTL: 24 * 60 * 60,
                urgency: "normal",
              });
              totals.pushes++;
            } catch (e) {
              const status = (e as { statusCode?: number }).statusCode;
              // 404 / 410: the phone unsubscribed or the app was removed. Forget that address.
              if (status === 404 || status === 410) await db.rpc("remove_push_subscription", { p_endpoint: s.endpoint });
              else console.warn(`[push] ${n.id}: ${status ?? ""} ${(e as Error).message}`);
            }
          }
        }
        if (n.sms_to) {
          const text = smsText(n.title, n.body);
          const result = await sms.send(n.sms_to, text).catch((e: Error) => ({ ok: false as const, error: e.message }));
          await db.rpc("log_sms", {
            p_to: n.sms_to,
            p_body: text,
            p_provider: sms.name,
            p_ok: result.ok,
            p_error: result.ok ? null : result.error,
          });
          if (result.ok) totals.sms++;
        }
      }),
    );
    if (batch.length < 50) break;
  }
  return totals;
}

/** Call after an action that may notify a store: sends right after the response is returned. */
export function sendNotificationsSoon() {
  if (!process.env.SUPABASE_SECRET_KEY) return;
  after(async () => {
    try {
      await dispatchOutgoing();
    } catch (e) {
      console.error("[notifications] dispatch failed:", (e as Error).message);
    }
  });
}
