// Where a notification may send someone. Pure, so it can be unit-tested.
import { HOME_BY_ROLE, type UserRole } from "@/lib/auth/roles";

/**
 * Only paths inside the app (no other sites: "//evil.com", "https://…", "/\\evil"), and only in
 * the person's own section. Anything else goes to their notifications list.
 */
export function safeAppPath(link: unknown, role: UserRole): string {
  const fallback = `${HOME_BY_ROLE[role]}/notifications`;
  if (typeof link !== "string" || !/^\/[A-Za-z0-9/_\-?=&.]*$/.test(link) || link.startsWith("//")) return fallback;
  const section = HOME_BY_ROLE[role];
  return link === section || link.startsWith(`${section}/`) || link.startsWith(`${section}?`) ? link : fallback;
}
