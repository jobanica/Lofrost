// Turns Postgres / PostgREST errors into sentences a store owner or admin understands.

export type DbError = { code?: string; message?: string; details?: string | null } | null | undefined;

const GENERIC = "Something went wrong. Please try again.";

/** Our own functions raise readable messages with these codes. */
const READABLE_CODES = new Set(["22023", "P0002"]);

export function friendlyDbError(error: DbError, duplicateMessage = "This already exists."): string {
  if (!error) return GENERIC;
  const message = error.message ?? "";
  if (error.code === "23505") return duplicateMessage;
  if (error.code === "42501") return "You are not allowed to do this.";
  if (error.code && READABLE_CODES.has(error.code) && message) return message;
  // Trigger-raised check errors are readable; table CHECK constraint errors are technical.
  if (error.code === "23514" && message && !message.includes("violates")) return message;
  return GENERIC;
}

/** True when an insert hit the primary key — i.e. the same form was submitted twice. */
export function isRepeatedInsert(error: DbError, table: string): boolean {
  return error?.code === "23505" && (error.message ?? "").includes(`${table}_pkey`);
}

/**
 * True when Postgres refused the action for a reason that will not change by trying again
 * (bad input, already done, not allowed, duplicate). Anything else (connection, timeout, server
 * trouble) may work on a later try — the offline queue keeps those.
 */
export function isFinalDbError(error: DbError): boolean {
  const code = error?.code ?? "";
  return READABLE_CODES.has(code) || ["23505", "42501", "23514", "23503", "22P02"].includes(code);
}
