import { requireRole } from "@/lib/auth/session";
import { AppShell } from "@/components/app-shell";
import { countUnread } from "@/lib/notifications/data";

export default async function PartnerLayout({ children }: LayoutProps<"/partner">) {
  const user = await requireRole("partner");
  const unread = await countUnread();
  return (
    <AppShell
      user={user}
      alerts={{ href: "/partner/notifications", unread }}
      nav={[
        { href: "/partner", label: "Home", icon: "home" },
        { href: "/partner/order", label: "Order", icon: "cart" },
        { href: "/partner/orders", label: "My orders", icon: "list" },
        { href: "/partner/payments", label: "Payments", icon: "wallet" },
        { href: "/partner/statement", label: "Statement", icon: "file" },
        { href: "/account/pin", label: "Change PIN", icon: "key" },
      ]}
    >
      {children}
    </AppShell>
  );
}
