"use client";

import { clearQueue, listQueue } from "./queue";

/**
 * Before logging out: drop saved pages (they hold store details) and the unsent list. If anything
 * is still unsent, ask first — logging out would lose it. Returns false if the person says no.
 */
export async function clearOfflineData(): Promise<boolean> {
  try {
    const waiting = (await listQueue()).filter((i) => i.status === "waiting").length;
    if (waiting > 0 && !window.confirm(`${waiting} saved ${waiting === 1 ? "action is" : "actions are"} not sent yet. If you log out now, ${waiting === 1 ? "it" : "they"} will be lost. Log out anyway?`)) {
      return false;
    }
    await clearQueue();
    if ("caches" in window) {
      for (const name of await caches.keys()) if (name.startsWith("lofrost-pages")) await caches.delete(name);
    }
  } catch {
    // Nothing saved on this phone (or storage not available): just log out.
  }
  return true;
}
