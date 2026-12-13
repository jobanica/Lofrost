"use client";

import { createClient } from "@/lib/supabase/client";

// Photos taken while offline: kept in memory until the form is saved (then they go into the
// offline queue with the action) or until they can be uploaded.
const pending = new Map<string, { bucket: string; blob: Blob }>();

export function keepPhoto(bucket: string, path: string, blob: Blob) {
  pending.set(path, { bucket, blob });
}

export function forgetPhoto(path: string) {
  pending.delete(path);
}

/** The photos among `paths` that are not uploaded yet. */
export function pendingPhotos(paths: (string | null | undefined)[]) {
  return paths.flatMap((path) => {
    const p = path ? pending.get(path) : undefined;
    return p && path ? [{ bucket: p.bucket, path, blob: p.blob }] : [];
  });
}

/** True when the upload failed because there is no connection (not because it was refused). */
export function looksOffline(error: unknown): boolean {
  if (typeof navigator !== "undefined" && !navigator.onLine) return true;
  const msg = String((error as { message?: string })?.message ?? error ?? "");
  return error instanceof TypeError || /fetch|network|load failed|timed? ?out/i.test(msg);
}

/**
 * Uploads one photo. A photo already there (an earlier try got through but its answer was lost)
 * counts as uploaded.
 */
export async function uploadPhoto(bucket: string, path: string, blob: Blob): Promise<void> {
  const { error } = await createClient().storage.from(bucket).upload(path, blob, { contentType: "image/jpeg", upsert: false });
  if (!error) return;
  const status = String((error as { statusCode?: string | number }).statusCode ?? "");
  if (status === "409" || /exists|duplicate/i.test(error.message)) return;
  throw error;
}

/** Uploads the given waiting photos; forgets each one once it is up. */
export async function uploadPending(photos: { bucket: string; path: string; blob: Blob }[]): Promise<void> {
  for (const p of photos) {
    await uploadPhoto(p.bucket, p.path, p.blob);
    pending.delete(p.path);
  }
}
