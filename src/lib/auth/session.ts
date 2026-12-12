import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type UserRole = "admin" | "staff" | "partner";

export type CurrentUser = {
  id: string;
  role: UserRole;
  fullName: string;
  mobile: string;
};

export const HOME_BY_ROLE: Record<UserRole, string> = {
  admin: "/admin",
  staff: "/staff",
  partner: "/partner",
};

/** The logged-in user with an ACTIVE profile, or null. Cached for the duration of one request. */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const userId = claimsData?.claims?.sub;
  if (!userId) return null;

  const { data: profile } = await supabase
    .from("profiles")
    .select("id, role, full_name, mobile, is_active")
    .eq("id", userId)
    .maybeSingle();
  if (!profile || !profile.is_active) return null;

  return {
    id: profile.id,
    role: profile.role as UserRole,
    fullName: profile.full_name,
    mobile: profile.mobile,
  };
});

/** Use at the top of a protected layout/page/action. Redirects when not allowed. */
export async function requireRole(...roles: UserRole[]): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!roles.includes(user.role)) redirect(HOME_BY_ROLE[user.role]);
  return user;
}
