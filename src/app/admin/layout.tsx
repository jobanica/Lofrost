import { requireRole } from "@/lib/auth/session";
import { AppShell } from "@/components/app-shell";

export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const user = await requireRole("admin");
  return (
    <AppShell
      user={user}
      nav={[
        { href: "/admin", label: "Dashboard" },
        { href: "/admin/users", label: "Users" },
        { href: "/account/pin", label: "Change PIN" },
      ]}
    >
      {children}
    </AppShell>
  );
}
