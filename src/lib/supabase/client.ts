"use client";
import { createBrowserClient } from "@supabase/ssr";

/** Supabase client for Client Components (acts as the logged-in user; RLS applies). */
export function createClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
  );
}
