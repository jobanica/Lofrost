// Roles and their home screens. Pure (no server imports), so client code and tests can use it.
export type UserRole = "admin" | "staff" | "partner";

export const HOME_BY_ROLE: Record<UserRole, string> = {
  admin: "/admin",
  staff: "/staff",
  partner: "/partner",
};
