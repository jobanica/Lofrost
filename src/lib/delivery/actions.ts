"use server";

import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth/session";
import { completeDelivery } from "./complete";

/**
 * Rider (or admin, as a fallback) records the delivery: proof + payment. Postgres marks the order
 * Delivered, charges it on the ledger and records any payment, all in one transaction.
 */
export async function completeDeliveryAction(input: unknown): Promise<{ error: string }> {
  const user = await requireRole("staff", "admin");
  const result = await completeDelivery(input);
  if (!result.ok) return { error: result.error };
  if (user.role === "admin") redirect(`/admin/orders/${result.orderId}?delivered=1`);
  redirect(`/staff/deliveries/${result.orderId}?done=1`);
}
