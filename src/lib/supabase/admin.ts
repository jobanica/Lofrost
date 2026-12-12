import "server-only";
import { createClient } from "@supabase/supabase-js";
import { serverEnv } from "@/lib/env";

/**
 * Supabase client with the SECRET key: bypasses RLS. Server only.
 * Use it ONLY for the Auth admin API (create user, reset PIN, ban) and the PIN-lockout functions.
 * Database writes must go through the user's own client so RLS and the audit log see who did it.
 */
export function createAdminClient() {
  return createClient(serverEnv.supabaseUrl, serverEnv.supabaseSecretKey, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });
}

/** A throwaway client with no cookies, used to verify a PIN without touching the session. */
export function createStatelessClient() {
  return createClient(serverEnv.supabaseUrl, serverEnv.supabasePublishableKey, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });
}
