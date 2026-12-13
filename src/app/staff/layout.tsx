import { requireRole } from "@/lib/auth/session";
import { AppShell } from "@/components/app-shell";
import { OfflineStatus } from "@/components/offline/offline-status";

export default async function StaffLayout({ children }: LayoutProps<"/staff">) {
  const user = await requireRole("staff");
  return (
    <AppShell user={user} nav={[
        { href: "/staff", label: "Deliveries", icon: "truck" },
        { href: "/staff/collections", label: "Collections", icon: "coins" },
        { href: "/staff/cash", label: "Cash on hand", icon: "cash" },
        { href: "/account/pin", label: "Change PIN", icon: "key" },
      ]}>
      <OfflineStatus />
      {children}
    </AppShell>
  );
}
