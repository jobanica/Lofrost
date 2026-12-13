import type { NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { dispatchOutgoing } from "@/lib/notifications/dispatch";

// Sends waiting store notifications (push / SMS). Called by Vercel Cron (vercel.json) right after
// the 6:00 PM balance reminders, and as a catch-up for anything a quick send missed.
// Vercel Cron sends "Authorization: Bearer $CRON_SECRET".
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const given = request.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  const ok =
    Boolean(secret) && given.length === expected.length && timingSafeEqual(Buffer.from(given), Buffer.from(expected));
  if (!ok) return new Response("Not allowed", { status: 401 });

  const totals = await dispatchOutgoing();
  return Response.json(totals, { headers: { "Cache-Control": "no-store" } });
}
