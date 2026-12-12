import "server-only";
import { serverEnv } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";

/** Product photos live in a public bucket. */
export function productPhotoUrl(path: string | null): string | null {
  if (!path) return null;
  return `${serverEnv.supabaseUrl}/storage/v1/object/public/product-photos/${path
    .split("/")
    .map(encodeURIComponent)
    .join("/")}`;
}

/** Short-lived links for private photos; RLS on storage decides who may get them. */
export async function signedUrls(
  bucket: "partner-photos" | "machine-photos" | "delivery-proofs" | "payment-proofs",
  paths: string[],
): Promise<Record<string, string>> {
  if (paths.length === 0) return {};
  const supabase = await createClient();
  const { data } = await supabase.storage.from(bucket).createSignedUrls(paths, 60 * 60);
  const out: Record<string, string> = {};
  for (const item of data ?? []) {
    if (item.path && item.signedUrl) out[item.path] = item.signedUrl;
  }
  return out;
}
