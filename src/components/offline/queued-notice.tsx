"use client";

import Link from "next/link";
import { removeFromQueue, type QueueItem } from "@/lib/offline/queue";
import { syncQueue } from "@/lib/offline/sync";
import { useQueue } from "@/lib/offline/use-queue";

/** Shown instead of the form when this delivery / collection is saved on the phone, not yet sent. */
export function QueuedNotice({ item, backHref }: { item: QueueItem; backHref: string }) {
  if (item.status === "failed") {
    return (
      <div className="space-y-3 rounded-2xl bg-red-50 p-4 text-red-900 ring-1 ring-red-200" data-testid="queued-failed">
        <p className="text-lg font-semibold">Not saved</p>
        <p className="text-base">LOFROST could not save what you entered on this phone: {item.error}</p>
        <button
          type="button"
          onClick={() => void removeFromQueue(item.id)}
          className="min-h-12 w-full rounded-xl bg-white px-4 text-base font-semibold text-red-800 ring-1 ring-red-300"
        >
          Remove it and enter again
        </button>
      </div>
    );
  }
  return (
    <div className="space-y-3 rounded-2xl bg-amber-50 p-4 text-amber-900 ring-1 ring-amber-300" data-testid="queued-notice" role="status">
      <p className="text-lg font-semibold">Saved on this phone</p>
      <p className="text-base">There is no signal right now. It will be sent to LOFROST automatically when the phone is back online. Do not log out until it is sent.</p>
      <div className="flex gap-2">
        <button type="button" onClick={() => void syncQueue()} className="min-h-12 flex-1 rounded-xl bg-white px-4 text-base font-semibold ring-1 ring-amber-300">
          Send now
        </button>
        <Link href={backHref} className="flex min-h-12 flex-1 items-center justify-center rounded-xl bg-white px-4 text-base font-semibold ring-1 ring-amber-300">
          Back to list
        </Link>
      </div>
    </div>
  );
}

/** Small mark for list cards: saved on the phone, waiting to send (or failed). */
export function QueuedMark({ item }: { item: QueueItem | undefined }) {
  if (!item) return null;
  return item.status === "failed" ? (
    <span className="inline-block rounded-full bg-red-100 px-3 py-1 text-sm font-medium text-red-800">Not saved — open to fix</span>
  ) : (
    <span className="inline-block rounded-full bg-amber-100 px-3 py-1 text-sm font-medium text-amber-800" data-testid="queued-mark">
      Saved on phone, waiting to send
    </span>
  );
}

/** QueuedMark for one delivery / collection, for server-rendered list cards. */
export function QueuedMarkFor({ kind, targetId }: { kind: QueueItem["kind"]; targetId: string }) {
  const item = useQueue()?.find((i) => i.kind === kind && i.targetId === targetId);
  return <QueuedMark item={item} />;
}
