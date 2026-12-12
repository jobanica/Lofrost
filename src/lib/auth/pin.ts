import "server-only";
import { serverEnv } from "@/lib/env";
import { derivePassword, syntheticEmail } from "./credentials";

/** Supabase Auth credentials for a mobile + PIN. Server only (uses PIN_PEPPER). */
export function authCredentials(mobileE164: string, pin: string) {
  return {
    email: syntheticEmail(mobileE164, serverEnv.authEmailDomain),
    password: derivePassword(mobileE164, pin, serverEnv.pinPepper),
  };
}
