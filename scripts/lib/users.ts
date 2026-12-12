// Shared by the CLI scripts (run with tsx, outside Next.js — so no "server-only" imports here).
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { derivePassword, syntheticEmail } from "../../src/lib/auth/credentials";
import { normalizeMobile } from "../../src/lib/phone";

export type Role = "admin" | "staff" | "partner";

function env(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing ${name}. Run with --env-file=.env.local (see .env.example).`);
  return v;
}

export function serviceClient(): SupabaseClient {
  return createClient(env("NEXT_PUBLIC_SUPABASE_URL"), env("SUPABASE_SECRET_KEY"), {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

/** Creates (or finds) an Auth user + profile. Returns the user id. Idempotent by mobile. */
export async function ensureUser(
  db: SupabaseClient,
  input: { role: Role; fullName: string; mobile: string; pin: string },
): Promise<string> {
  const mobile = normalizeMobile(input.mobile);
  if (!mobile) throw new Error(`Invalid mobile: ${input.mobile}`);

  const { data: existing } = await db.from("profiles").select("id").eq("mobile", mobile).maybeSingle();
  if (existing) return existing.id as string;

  const domain = process.env.AUTH_EMAIL_DOMAIN || "users.lofrost.invalid";
  const { data, error } = await db.auth.admin.createUser({
    email: syntheticEmail(mobile, domain),
    password: derivePassword(mobile, input.pin, env("PIN_PEPPER")),
    email_confirm: true,
  });
  if (error || !data.user) throw new Error(`Auth createUser failed for ${mobile}: ${error?.message}`);

  const { error: profileError } = await db.from("profiles").insert({
    id: data.user.id,
    role: input.role,
    full_name: input.fullName,
    mobile,
  });
  if (profileError) {
    await db.auth.admin.deleteUser(data.user.id);
    throw new Error(`Profile insert failed for ${mobile}: ${profileError.message}`);
  }
  return data.user.id;
}
