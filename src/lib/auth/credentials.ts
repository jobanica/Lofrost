import { createHmac } from "node:crypto";

// Pure credential helpers (no env access) so they can be unit-tested.
//
// Users log in with mobile + 6-digit PIN. Supabase Auth stores:
//   email    = hidden synthetic address derived from the mobile number
//   password = HMAC-SHA256(PIN_PEPPER, mobile + ":" + PIN)
// Because the pepper never leaves the server, nobody can brute-force a PIN by calling Supabase
// Auth directly — every attempt has to go through our login route, which enforces the lockout.

export const PIN_PATTERN = /^\d{6}$/;

export function isValidPin(pin: unknown): pin is string {
  return typeof pin === "string" && PIN_PATTERN.test(pin);
}

/** "+639171234567" -> "m639171234567@users.lofrost.invalid" */
export function syntheticEmail(mobileE164: string, domain: string): string {
  if (!/^\+639\d{9}$/.test(mobileE164)) throw new Error("Mobile must be E.164 (+639XXXXXXXXX)");
  return `m${mobileE164.slice(1)}@${domain}`;
}

export function derivePassword(mobileE164: string, pin: string, pepper: string): string {
  if (!isValidPin(pin)) throw new Error("PIN must be 6 digits");
  if (pepper.length < 16) throw new Error("PIN_PEPPER is too short");
  return createHmac("sha256", pepper).update(`${mobileE164}:${pin}`).digest("hex");
}
