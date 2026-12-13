"use client";

import { newId } from "@/lib/ids";
import { useRef, useState, type ChangeEvent } from "react";
import { compressImage } from "@/lib/image";
import { createClient } from "@/lib/supabase/client";
import { forgetPhoto, keepPhoto, looksOffline } from "@/lib/offline/photos";

export type PhotoBucket = "product-photos" | "partner-photos" | "machine-photos" | "delivery-proofs" | "payment-proofs";

type Photo = { path: string; previewUrl: string | null; waiting?: boolean };

/**
 * Takes or picks a photo, compresses it on the phone, uploads it to Supabase Storage under
 * `{folder}/…`, and puts the storage path into hidden input(s) named `name` for the form.
 */
export function PhotoInput({
  label,
  name,
  bucket,
  folder,
  initial = [],
  multiple = false,
  max = 6,
  onChange,
  addLabel = "Add photo",
  allowOffline = false,
}: {
  label: string;
  name: string;
  bucket: PhotoBucket;
  folder: string;
  initial?: Photo[];
  multiple?: boolean;
  max?: number;
  /** For controlled forms: called with the storage paths whenever they change. */
  onChange?: (paths: string[]) => void;
  addLabel?: string;
  /** Rider / collector screens: with no signal, keep the photo on the phone and upload it later. */
  allowOffline?: boolean;
}) {
  const [photos, setPhotosState] = useState<Photo[]>(initial);
  const setPhotos = (update: (prev: Photo[]) => Photo[]) => {
    const next = update(photos);
    setPhotosState(next);
    onChange?.(next.map((p) => p.path));
  };
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const canAdd = multiple ? photos.length < max : true;

  async function onPick(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setBusy(true);
    setError(null);
    let blob: Blob | null = null;
    const path = `${folder}/${newId()}.jpg`;
    try {
      blob = await compressImage(file);
      if (allowOffline && !navigator.onLine) throw new TypeError("offline");
      const { error: uploadError } = await createClient()
        .storage.from(bucket)
        .upload(path, blob, { contentType: "image/jpeg", upsert: false });
      if (uploadError) throw uploadError;
      const photo = { path, previewUrl: URL.createObjectURL(blob) };
      setPhotos((prev) => (multiple ? [...prev, photo] : [photo]));
    } catch (e) {
      if (allowOffline && blob && looksOffline(e)) {
        keepPhoto(bucket, path, blob);
        const photo = { path, previewUrl: URL.createObjectURL(blob), waiting: true };
        setPhotos((prev) => (multiple ? [...prev, photo] : [photo]));
      } else {
        setError("Could not upload the photo. Check your internet and try again.");
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <span className="mb-1 block text-sm font-medium text-slate-700">{label}</span>
      {photos.map((p) => (
        <input key={p.path} type="hidden" name={name} value={p.path} />
      ))}
      {!multiple && photos.length === 0 ? <input type="hidden" name={name} value="" /> : null}
      <div className="flex flex-wrap gap-2">
        {photos.map((p) => (
          <div key={p.path} className="relative">
            {p.previewUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- local blob / signed URL preview
              <img src={p.previewUrl} alt="" className="h-24 w-24 rounded-xl object-cover ring-1 ring-slate-200" />
            ) : (
              <div className="flex h-24 w-24 items-center justify-center rounded-xl bg-slate-100 text-xs text-slate-500">
                Photo
              </div>
            )}
            <button
              type="button"
              onClick={() => {
                forgetPhoto(p.path);
                setPhotos((prev) => prev.filter((x) => x.path !== p.path));
              }}
              className="absolute -top-2 -right-2 h-8 w-8 rounded-full bg-white text-lg leading-none text-red-700 shadow ring-1 ring-slate-300"
              aria-label="Remove photo"
            >
              ×
            </button>
          </div>
        ))}
        {canAdd ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => inputRef.current?.click()}
            className="flex h-24 min-w-24 items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-white px-3 text-sm font-medium text-brand-700 disabled:opacity-60"
          >
            {busy ? "Uploading…" : photos.length && !multiple ? "Change photo" : addLabel}
          </button>
        ) : null}
      </div>
      <input ref={inputRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={onPick} />
      {photos.some((p) => p.waiting) ? (
        <p className="mt-1 text-sm text-amber-800" data-testid="photo-waiting">
          No signal: the photo is kept on this phone and sent later.
        </p>
      ) : null}
      {error ? <p className="mt-1 text-sm text-red-700">{error}</p> : null}
    </div>
  );
}
