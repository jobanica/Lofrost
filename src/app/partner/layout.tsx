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
        { href: "/partner", label: "Home" },
        { href: "/partner/order", label: "Order" },
        { href: "/partner/orders", label: "My orders" },
        { href: "/partner/payments", label: "Payments" },
        { href: "/partner/statement", label: "Statement" },
        { href: "/account/pin", label: "Change PIN" },
      ]}
    >
      {children}
    </AppShell>
  );
}
