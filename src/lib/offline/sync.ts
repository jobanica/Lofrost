"use client";

import { listQueue, removeFromQueue, updateQueueItem, type QueueItem } from "./queue";
import { looksOffline, uploadPhoto } from "./photos";

let running: Promise<void> | null = null;

/**
 * Sends waiting actions in the order they were saved. Stops at the first connection problem
 * (tries again later); an action the server refuses (e.g. already done by the office) is kept
 * as "failed" with the reason so the rider can see it.
 */
export function syncQueue(): Promise<void> {
  if (!running) running = doSync().finally(() => (running = null));
  return running;
}

async function doSync() {
  if (!navigator.onLine) return;
  for (const item of await listQueue()) {
    if (item.status !== "waiting") continue;
    const outcome = await send(item);
    if (outcome === "offline") return;
    if (outcome === "sent") await removeFromQueue(item.id);
    else await updateQueueItem({ ...item, status: "failed", error: outcome.error });
  }
}

async function send(item: QueueItem): Promise<"sent" | "offline" | { error: string }> {
  try {
    for (const p of item.photos) await uploadPhoto(p.bucket, p.path, p.blob);
  } catch (e) {
    return looksOffline(e) ? "offline" : { error: "The photo could not be uploaded. Please log in again and retry." };
  }
  let res: Response;
  try {
    res = await fetch("/api/staff/sync", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: item.kind, input: item.input }),
      credentials: "same-origin",
    });
  } catch {
    return "offline";
  }
  if (res.ok) return "sent";
  if (res.status === 401) return "offline"; // logged out: wait until they log in again
  if (res.status >= 500) return "offline";
  const body = (await res.json().catch(() => null)) as { error?: string } | null;
  return { error: body?.error ?? "LOFROST could not save this." };
}
