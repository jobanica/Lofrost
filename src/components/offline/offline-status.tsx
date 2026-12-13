"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";
import { syncQueue } from "@/lib/offline/sync";
import { useQueue } from "@/lib/offline/use-queue";

function subscribe(onChange: () => void) {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}

/** True while the phone says it has a connection (server render: assume online). */
export function useOnline() {
  return useSyncExternalStore(subscribe, () => navigator.onLine, () => true);
}

const TRY_EVERY_MS = 30_000;

/**
 * Rider / collector bar: says when there is no signal, how many deliveries/collections are
 * saved on the phone, and sends them when the connection comes back (and every 30 s).
 */
export function OfflineStatus() {
  const online = useOnline();
  const queue = useQueue();
  const router = useRouter();
  const waiting = queue?.filter((i) => i.status === "waiting") ?? [];
  const failed = queue?.filter((i) => i.status === "failed") ?? [];
  const hasWaiting = waiting.length > 0;

  useEffect(() => {
    if (!online || !hasWaiting) return;
    const run = () =>
      void syncQueue().then(() => router.refresh(), () => undefined);
    run();
    const timer = window.setInterval(run, TRY_EVERY_MS);
    return () => window.clearInterval(timer);
  }, [online, hasWaiting, router]);

  if (online && !hasWaiting && failed.length === 0) return null;

  return (
    <div className="mb-4 space-y-2" data-testid="offline-status">
      {!online ? (
        <p role="status" className="rounded-xl bg-slate-800 px-4 py-3 text-base text-white" data-testid="offline-banner">
          No signal. You can keep working: deliveries and collections are saved on this phone.
        </p>
      ) : null}
      {hasWaiting ? (
        <div className="flex items-center justify-between gap-3 rounded-xl bg-amber-50 px-4 py-3 text-amber-900 ring-1 ring-amber-300">
          <p className="text-base" data-testid="waiting-count">
            <span className="font-bold">{waiting.length}</span> saved on this phone, waiting to send
          </p>
          <button
            type="button"
            disabled={!online}
            onClick={() => void syncQueue().then(() => router.refresh())}
            className="min-h-12 shrink-0 rounded-xl bg-white px-4 text-base font-semibold ring-1 ring-amber-300 disabled:opacity-50"
          >
            Send now
          </button>
        </div>
      ) : null}
      {failed.map((i) => (
        <Link
          key={i.id}
          href={i.kind === "delivery" ? `/staff/deliveries/${i.targetId}` : `/staff/collections/${i.targetId}`}
          className="block rounded-xl bg-red-50 px-4 py-3 text-base text-red-900 ring-1 ring-red-200"
          data-testid="failed-item"
        >
          <span className="font-semibold">Not saved: {i.label}</span> ({i.kind === "delivery" ? "delivery" : "collection"}). Tap to fix.
        </Link>
      ))}
    </div>
  );
}
