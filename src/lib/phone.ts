// Philippine mobile numbers. Stored as E.164 "+639XXXXXXXXX".

/**
 * Accepts "09171234567", "9171234567", "639171234567", "+63 917 123 4567", "0917-123-4567".
 * Returns "+639171234567", or null if it is not a PH mobile number.
 */
export function normalizeMobile(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const digits = input.replace(/[\s\-().]/g, "").replace(/^\+/, "");
  if (!/^\d+$/.test(digits)) return null;
  let national: string;
  if (/^639\d{9}$/.test(digits)) national = digits.slice(2);
  else if (/^09\d{9}$/.test(digits)) national = digits.slice(1);
  else if (/^9\d{9}$/.test(digits)) national = digits;
  else return null;
  return `+63${national}`;
}

/** "+639171234567" -> "0917 123 4567" (how people here write it). */
export function formatMobile(e164: string): string {
  const m = /^\+63(9\d{2})(\d{3})(\d{4})$/.exec(e164);
  return m ? `0${m[1]} ${m[2]} ${m[3]}` : e164;
}
