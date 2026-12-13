import { requireRole } from "@/lib/auth/session";
import { AppShell } from "@/components/app-shell";

export default async function PartnerLayout({ children }: LayoutProps<"/partner">) {
  const user = await requireRole("partner");
  return (
    <AppShell
      user={user}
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
