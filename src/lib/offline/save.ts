"use client";

import { addToQueue, type QueueKind } from "./queue";
import { looksOffline, pendingPhotos, uploadPending } from "./photos";
import { syncQueue } from "./sync";

export type SaveOutcome = { done: true } | { queued: true } | { error: string };

/**
 * Saves now when there is signal; otherwise keeps the action (and its photos) on the phone to be
 * sent later. `run` is the normal Server Action call; it redirects on success.
 */
export async function saveOrQueue(opts: {
  kind: QueueKind;
  id: string; // idempotency key
  targetId: string;
  label: string;
  input: Record<string, unknown>;
  photoPaths: (string | null | undefined)[];
  run: () => Promise<{ error?: string } | undefined | void>;
  /** false = never keep it on the phone (screens that are not for riders/collectors). */
  canQueue?: boolean;
}): Promise<SaveOutcome> {
  const photos = pendingPhotos(opts.photoPaths);
  const queue = async (): Promise<SaveOutcome> => {
    if (opts.canQueue === false) return { error: "No internet. Connect and tap Save again." };
    await addToQueue({ id: opts.id, kind: opts.kind, targetId: opts.targetId, label: opts.label, input: opts.input, photos });
    void syncQueue();
    return { queued: true };
  };

  if (!navigator.onLine) return queue();
  try {
    await uploadPending(photos);
  } catch (e) {
    if (looksOffline(e)) return queue();
    return { error: "Could not upload the photo. Please try again." };
  }
  try {
    const result = await opts.run();
    if (result && result.error) return { error: result.error };
    return { done: true };
  } catch (e) {
    if (looksOffline(e)) return queue();
    return { error: "Could not reach LOFROST. Check your internet and tap Save again." };
  }
}
